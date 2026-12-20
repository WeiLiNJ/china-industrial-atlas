// Dev helper: screenshot + console capture via Chrome DevTools Protocol (no extra deps).
// usage: node scripts/shot.mjs <url> <out.png> [width] [height] [--wait=ms] [--eval=js] [--full]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const pos = args.filter((a) => !a.startsWith('--'));
const url = pos[0];
const out = pos[1];
const width = Number(pos[2] ?? 1600);
const height = Number(pos[3] ?? 1200);
const wait = Number((flags.find((f) => f.startsWith('--wait=')) ?? '--wait=4000').split('=')[1]);
const evalJs = (flags.find((f) => f.startsWith('--eval=')) ?? '').slice('--eval='.length);
const full = flags.includes('--full');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = path.resolve('scripts/shots/profile-' + port);

const proc = spawn(
  chrome,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--hide-scrollbars',
    '--allow-file-access-from-files',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForJson(urlStr, tries = 50) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(urlStr);
      if (r.ok) return await r.json();
    } catch {}
    await sleep(200);
  }
  throw new Error('cannot reach ' + urlStr);
}

try {
  const list = await waitForJson(`http://127.0.0.1:${port}/json/list`);
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  let id = 0;
  const pending = new Map();
  const logs = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      logs.push('[EXCEPTION] ' + (d.exception?.description || d.text));
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      const t = msg.params.type;
      if (t === 'error' || t === 'warning') {
        logs.push(
          `[console.${t}] ` +
            msg.params.args.map((a) => a.value ?? a.description ?? JSON.stringify(a)).join(' '),
        );
      }
    } else if (msg.method === 'Log.entryAdded') {
      const e = msg.params.entry;
      if (e.level === 'error') logs.push(`[log] ${e.text} ${e.url ?? ''}`);
    }
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const mid = ++id;
      pending.set(mid, { res, rej });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url });
  await sleep(wait);
  if (evalJs) {
    try {
      const r = await send('Runtime.evaluate', { expression: evalJs, awaitPromise: true, returnByValue: true });
      if (r.result?.value !== undefined) console.log('EVAL:', r.result.value);
      if (r.exceptionDetails) console.log('EVAL ERR:', r.exceptionDetails.text);
    } catch (e) {
      console.log('EVAL ERR:', e.message);
    }
    await sleep(1800);
  }
  const shot = await send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: full,
    ...(full ? { clip: undefined } : {}),
  });
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  console.log('saved', out, 'bytes', fs.statSync(out).size);
  if (logs.length) console.log('--- page logs ---\n' + logs.slice(0, 40).join('\n'));
  else console.log('no console errors');
  ws.close();
} finally {
  proc.kill();
  await sleep(300);
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}
