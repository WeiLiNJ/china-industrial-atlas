import { useEffect, useMemo, useRef, useState } from 'react';
import {
  NET_NI,
  makeDominant,
  makeRcaReader,
  type NetPairs,
  type NetworkMeta,
} from '../lib/network';

type Props = {
  netMeta: NetworkMeta;
  pairs: NetPairs;
  labels: string[];
  oldCityIdx: number;
  yearIdx: number;
  mask: Uint8Array;
  rcaBytes: Uint8Array | null;
  phiBytes: Uint16Array | null;
  layoutRaw: Float32Array | null;
  cxProd: Float32Array | null;
  edgeYear: number;
  phiT: number;
  onPhiT: (v: number) => void;
  yearPhi: boolean;
  onYearPhi: (v: boolean) => void;
  cxProdOn: boolean;
  onCxProd: (v: boolean) => void;
  newOnly: boolean;
  onNewOnly: (v: boolean) => void;
  allLabels: boolean;
  onAllLabels: (v: boolean) => void;
};

const NI = NET_NI;
const C_DOM = '#B5432C';
const C_MUTE = '#C3CAD5';
const C_NEW = '#166FA3';

export default function NetworkGraph({
  netMeta,
  pairs,
  labels,
  oldCityIdx,
  yearIdx,
  mask,
  rcaBytes,
  phiBytes,
  layoutRaw,
  cxProd,
  edgeYear,
  phiT,
  onPhiT,
  yearPhi,
  onYearPhi,
  cxProdOn,
  onCxProd,
  newOnly,
  onNewOnly,
  allLabels,
  onAllLabels,
}: Props) {
  const NY = netMeta.years.length;
  const PN = pairs.n;
  const PHI_MAX = netMeta.phi.max;

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ cw: 640, ch: 560 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      const cw = Math.max(200, r.width);
      const ch = Math.max(200, r.height);
      setDims((prev) => (prev.cw === cw && prev.ch === ch ? prev : { cw, ch }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = 1000;
  const H = dims.cw > 0 && dims.ch > 0 ? 1000 / (dims.cw / dims.ch) : 1000;

  const domAt = useMemo(() => makeDominant(mask), [mask]);
  const rcaOf = useMemo(
    () => (rcaBytes ? makeRcaReader(rcaBytes, netMeta) : null),
    [rcaBytes, netMeta],
  );

  const cxProdTop = useMemo(() => {
    const out: number[] = [];
    if (!cxProd) return Array.from({ length: NY }, () => 1);
    for (let y = 0; y < NY; y++) {
      const arr = Array.from(cxProd.subarray(y * NI, (y + 1) * NI)).sort((a, b) => a - b);
      out.push(arr[Math.floor(0.98 * (NI - 1))] || 1);
    }
    return out;
  }, [cxProd, NY]);

  /* ------------------------------------------------------------ edges */
  const edges = useMemo(() => {
    const empty = {
      EI: new Int32Array(0),
      EJ: new Int32Array(0),
      EW: new Float32Array(0),
      adj: Array.from({ length: NI }, () => [] as number[]),
    };
    if (!phiBytes || phiBytes.length < PN) return empty;
    const qThr = Math.round((phiT / PHI_MAX) * 65535);
    const ii: number[] = [];
    const jj: number[] = [];
    const ww: number[] = [];
    let lo = 1;
    let hi = 0;
    for (let p = 0; p < PN; p++) {
      const q = phiBytes[p];
      if (q < qThr) continue;
      const v = (q / 65535) * PHI_MAX;
      ii.push(pairs.pi[p]);
      jj.push(pairs.pj[p]);
      ww.push(v);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const span = Math.max(1e-6, hi - lo);
    for (let e = 0; e < ww.length; e++) ww[e] = (ww[e] - lo) / span;
    const adj: number[][] = Array.from({ length: NI }, () => []);
    for (let e = 0; e < ii.length; e++) {
      adj[ii[e]].push(jj[e]);
      adj[jj[e]].push(ii[e]);
    }
    return {
      EI: Int32Array.from(ii),
      EJ: Int32Array.from(jj),
      EW: Float32Array.from(ww),
      adj,
    };
  }, [phiBytes, pairs, phiT, PHI_MAX, PN]);

  /* ------------------------------------------------------ mutable refs */
  const X = useRef(new Float32Array(NI));
  const Y = useRef(new Float32Array(NI));
  const nview = useRef({ k: 1, x: 0, y: 0 });
  const hoverRef = useRef(-1);
  const focusRef = useRef<Set<number> | null>(null);
  const dragRef = useRef<{
    mode: 0 | 1 | 2;
    node: number;
    last: [number, number] | null;
    moved: boolean;
  }>({ mode: 0, node: -1, last: null, moved: false });
  const drawRef = useRef<() => void>(() => {});
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});

  const dataReady = oldCityIdx >= 0 && !!rcaBytes && !!cxProd && !!phiBytes && !!layoutRaw;

  /* ---------------------------------------------------------- helpers */
  const toScreen = (x: number, y: number): [number, number] => {
    const nv = nview.current;
    return [x * nv.k + nv.x, y * nv.k + nv.y];
  };
  const fromScreen = (sx: number, sy: number): [number, number] => {
    const nv = nview.current;
    return [(sx - nv.x) / nv.k, (sy - nv.y) / nv.k];
  };
  const fitView = (cw: number, ch: number, wv: number, hv: number) => {
    const k = Math.min(cw / wv, ch / hv) * 0.97;
    nview.current = { k, x: (cw - wv * k) / 2, y: (ch - hv * k) / 2 };
  };

  function radiusOf(i: number): number {
    if (oldCityIdx < 0) return 2.4;
    if (cxProdOn && cxProd) {
      const top = cxProdTop[yearIdx] || 1;
      let t = cxProd[yearIdx * NI + i] / top;
      if (t > 1) t = 1;
      return 1.8 + 6.6 * Math.sqrt(t);
    }
    if (!domAt(yearIdx, oldCityIdx, i)) return 2.4;
    if (!rcaOf) return 2.4;
    const v = rcaOf(oldCityIdx, i);
    return 4.2 + 2.4 * Math.min(1, Math.log1p(v) / Math.log(21));
  }

  function isNewEntrant(i: number): boolean {
    return (
      oldCityIdx >= 0 &&
      yearIdx + 4 < NY &&
      !domAt(yearIdx, oldCityIdx, i) &&
      domAt(yearIdx + 4, oldCityIdx, i)
    );
  }

  function pick(sx: number, sy: number): number {
    let best = -1;
    let bd = 1e9;
    const x = X.current;
    const y = Y.current;
    for (let i = 0; i < NI; i++) {
      const s = toScreen(x[i], y[i]);
      const dx = s[0] - sx;
      const dy = s[1] - sy;
      const d = dx * dx + dy * dy;
      const rr = radiusOf(i) + 6;
      if (d < rr * rr && d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  function showNodeTip(i: number) {
    const tip = tipRef.current;
    if (!tip || !rcaOf) return;
    const x = X.current;
    const y = Y.current;
    const s = toScreen(x[i], y[i]);
    const d = domAt(yearIdx, oldCityIdx, i);
    const v = rcaOf(oldCityIdx, i);
    let html =
      `<b>${labels[i]}</b> <span class="k">${netMeta.industries[i][0]}</span><br>` +
      `<span class="k">RCA</span> ${v ? v.toFixed(2) : '&lt;0.01'} ` +
      `<span class="k">· ${d ? '主导产业' : '非主导'}</span>` +
      `<br><span class="k">φ≥${phiT.toFixed(2)} 的关联产业：</span>${edges.adj[i]?.length ?? 0} 个`;
    if (cxProd) {
      const cxv = cxProd[yearIdx * NI + i];
      html += `<br><span class="k">技术复杂度 fzp</span> ${(cxv * 1000).toFixed(2)} <span class="k">×10⁻³</span>`;
    }
    if (newOnly && isNewEntrant(i)) {
      html += `<br><span style="color:#166FA3">t→t+4 新进入产业</span>`;
    }
    tip.innerHTML = html;
    tip.style.left = `${Math.max(70, Math.min(dims.cw - 70, s[0]))}px`;
    tip.style.top = `${s[1]}px`;
    tip.classList.add('show');
  }

  function computeLabelTop(): number[] {
    if (!rcaOf || oldCityIdx < 0) return [];
    const arr: [number, number][] = [];
    for (let i = 0; i < NI; i++) {
      if (domAt(yearIdx, oldCityIdx, i)) arr.push([i, rcaOf(oldCityIdx, i)]);
    }
    arr.sort((a, b) => b[1] - a[1]);
    return arr.slice(0, 12).map((r) => r[0]);
  }

  /* ------------------------------------------------------------ drawing */
  function draw() {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { cw, ch } = dims;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
      canvas.style.width = `${cw}px`;
      canvas.style.height = `${ch}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const tip = tipRef.current;

    if (!dataReady || !rcaOf) {
      if (tip) tip.classList.remove('show');
      return;
    }
    const x = X.current;
    const y = Y.current;
    const focus = focusRef.current;
    const hover = hoverRef.current;

    // edges: 5 weight buckets
    const B = 5;
    ctx.lineCap = 'round';
    for (let b = 0; b < B; b++) {
      const lo = b / B;
      const hi = (b + 1) / B;
      ctx.beginPath();
      let any = false;
      for (let e = 0; e < edges.EW.length; e++) {
        const w = edges.EW[e];
        if (w < lo || (b < B - 1 && w >= hi)) continue;
        if (focus && !focus.has(edges.EI[e]) && !focus.has(edges.EJ[e])) continue;
        const a = toScreen(x[edges.EI[e]], y[edges.EI[e]]);
        const c2 = toScreen(x[edges.EJ[e]], y[edges.EJ[e]]);
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(c2[0], c2[1]);
        any = true;
      }
      if (!any) continue;
      const alpha = focus ? 0.05 + 0.45 * hi : 0.09 + 0.34 * hi;
      ctx.strokeStyle = `rgba(120,140,165,${alpha.toFixed(3)})`;
      ctx.lineWidth = 0.35 + 1.35 * hi;
      ctx.stroke();
    }

    // nodes: non-dominant first, dominant second
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < NI; i++) {
        const d = domAt(yearIdx, oldCityIdx, i);
        if ((pass === 0) === !!d) continue;
        const s = toScreen(x[i], y[i]);
        const r = radiusOf(i);
        const dim = focus && !focus.has(i);
        ctx.beginPath();
        ctx.arc(s[0], s[1], r, 0, 6.2832);
        ctx.fillStyle = d
          ? dim
            ? 'rgba(181,67,44,.25)'
            : C_DOM
          : dim
          ? 'rgba(195,202,213,.30)'
          : C_MUTE;
        ctx.fill();
        if (newOnly && isNewEntrant(i)) {
          ctx.beginPath();
          ctx.arc(s[0], s[1], r + 2.8, 0, 6.2832);
          ctx.strokeStyle = dim ? 'rgba(22,111,163,.30)' : C_NEW;
          ctx.lineWidth = 1.7;
          ctx.stroke();
        }
        if (i === hover) {
          ctx.beginPath();
          ctx.arc(s[0], s[1], r + 3.4, 0, 6.2832);
          ctx.strokeStyle = '#211d18';
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }
      }
    }

    // labels: greedy collision avoidance
    ctx.font = "500 10.5px 'PingFang SC','Microsoft YaHei',sans-serif";
    ctx.textBaseline = 'middle';
    const labelTop = computeLabelTop();
    const labelSet = new Set(labelTop);
    const cands: number[] = [];
    for (let i = 0; i < NI; i++) {
      if (!domAt(yearIdx, oldCityIdx, i)) continue;
      if (!allLabels && !labelSet.has(i) && i !== hover) continue;
      cands.push(i);
    }
    cands.sort((a, b) => rcaOf(oldCityIdx, b) - rcaOf(oldCityIdx, a));
    const boxes: number[][] = [];
    const hitBox = (b: number[]) =>
      boxes.some((o) => !(b[2] < o[0] - 1 || b[0] > o[2] + 1 || b[3] < o[1] - 1 || b[1] > o[3] + 1));
    for (let c = 0; c < cands.length; c++) {
      const i = cands[c];
      const s = toScreen(x[i], y[i]);
      const txt = labels[i];
      const wdt = ctx.measureText(txt).width;
      const hh = 11;
      const r = radiusOf(i) + 4.5;
      const opts: [number, number, CanvasTextAlign][] = [
        [s[0] + r, s[1], 'left'],
        [s[0] - r, s[1], 'right'],
        [s[0] + r, s[1] - 8, 'left'],
        [s[0] + r, s[1] + 8, 'left'],
        [s[0], s[1] - r - 7, 'center'],
        [s[0], s[1] + r + 7, 'center'],
        [s[0] - r, s[1] - 8, 'right'],
        [s[0] - r, s[1] + 8, 'right'],
      ];
      let done = false;
      for (let o = 0; o < opts.length; o++) {
        const [tx, ty, al] = opts[o];
        const x0 = al === 'left' ? tx : al === 'right' ? tx - wdt : tx - wdt / 2;
        const box = [x0, ty - hh / 2, x0 + wdt, ty + hh / 2];
        if (box[0] < 2 || box[2] > cw - 2) continue;
        if (hitBox(box)) continue;
        boxes.push(box);
        ctx.textAlign = al;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(251,248,241,.94)';
        ctx.strokeText(txt, tx, ty);
        ctx.fillStyle = i === hover ? '#211d18' : '#3a332b';
        ctx.fillText(txt, tx, ty);
        done = true;
        break;
      }
      if (!done && i === hover) {
        ctx.textAlign = s[0] > cw / 2 ? 'right' : 'left';
        const tx = s[0] > cw / 2 ? s[0] - r : s[0] + r;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(251,248,241,.94)';
        ctx.strokeText(txt, tx, s[1]);
        ctx.fillStyle = '#211d18';
        ctx.fillText(txt, tx, s[1]);
      }
    }
    ctx.textAlign = 'left';

    if (hover >= 0) showNodeTip(hover);
    else if (tip) tip.classList.remove('show');
  }

  /* ---------------------------------------------------------- effects */
  drawRef.current = draw;
  useEffect(() => {
    drawRef.current();
  });

  /* reset layout when layout data / canvas size / city changes */
  useEffect(() => {
    hoverRef.current = -1;
    focusRef.current = null;
    if (!layoutRaw || oldCityIdx < 0) {
      drawRef.current();
      return;
    }
    const rawX = new Float32Array(NI);
    const rawY = new Float32Array(NI);
    for (let i = 0; i < NI; i++) {
      rawX[i] = layoutRaw[2 * i];
      rawY[i] = layoutRaw[2 * i + 1];
    }
    let minx = Infinity;
    let maxx = -Infinity;
    let miny = Infinity;
    let maxy = -Infinity;
    for (let i = 0; i < NI; i++) {
      if (rawX[i] < minx) minx = rawX[i];
      if (rawX[i] > maxx) maxx = rawX[i];
      if (rawY[i] < miny) miny = rawY[i];
      if (rawY[i] > maxy) maxy = rawY[i];
    }
    const pad = 34;
    let sx = (W - 2 * pad) / (maxx - minx || 1);
    let sy = (H - 2 * pad) / (maxy - miny || 1);
    const ratio = sx / sy;
    if (ratio > 1.75) sx = sy * 1.75;
    else if (ratio < 1 / 1.75) sy = sx * 1.75;
    const cx = (W - (maxx - minx) * sx) / 2;
    const cy = (H - (maxy - miny) * sy) / 2;
    for (let i = 0; i < NI; i++) {
      X.current[i] = (rawX[i] - minx) * sx + cx;
      Y.current[i] = (rawY[i] - miny) * sy + cy;
    }
    fitView(dims.cw, dims.ch, W, H);
    drawRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutRaw, dims.cw, dims.ch, oldCityIdx]);

  /* window mouseup / wheel (non-passive) */
  useEffect(() => {
    const up = () => {
      if (dragRef.current.mode) {
        dragRef.current.mode = 0;
        canvasRef.current?.classList.remove('grabbing');
      }
    };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);

  wheelRef.current = (e: WheelEvent) => {
    if (oldCityIdx < 0 || !canvasRef.current) return;
    e.preventDefault();
    const r = canvasRef.current.getBoundingClientRect();
    const sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    const w = fromScreen(sx, sy);
    nview.current.k = Math.max(0.3, Math.min(8, nview.current.k * Math.exp(-e.deltaY * 0.0015)));
    nview.current.x = sx - w[0] * nview.current.k;
    nview.current.y = sy - w[1] * nview.current.k;
    drawRef.current();
  };
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const fn = (e: WheelEvent) => wheelRef.current(e);
    c.addEventListener('wheel', fn, { passive: false });
    return () => c.removeEventListener('wheel', fn);
  }, []);

  /* ---------------------------------------------------- pointer events */
  const posOf = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (oldCityIdx < 0) return;
    const [sx, sy] = posOf(e);
    const hit = pick(sx, sy);
    dragRef.current = {
      mode: e.button === 0 && hit >= 0 ? 1 : 2,
      node: hit,
      last: [sx, sy],
      moved: false,
    };
    canvasRef.current?.classList.add('grabbing');
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (oldCityIdx < 0) return;
    const [sx, sy] = posOf(e);
    const dr = dragRef.current;
    if (dr.mode === 1 && dr.node >= 0) {
      const w = fromScreen(sx, sy);
      X.current[dr.node] = Math.max(6, Math.min(W - 6, w[0]));
      Y.current[dr.node] = Math.max(6, Math.min(H - 6, w[1]));
      drawRef.current();
      return;
    }
    if (dr.mode === 2 && dr.last) {
      if (Math.abs(sx - dr.last[0]) + Math.abs(sy - dr.last[1]) > 1.5) dr.moved = true;
      nview.current.x += sx - dr.last[0];
      nview.current.y += sy - dr.last[1];
      dr.last = [sx, sy];
      drawRef.current();
      return;
    }
    const hit = pick(sx, sy);
    if (hit !== hoverRef.current) {
      hoverRef.current = hit;
      canvasRef.current?.classList.toggle('pointing', hit >= 0);
      focusRef.current = hit >= 0 ? new Set([hit, ...(edges.adj[hit] || [])]) : null;
      drawRef.current();
    } else if (hit >= 0) {
      showNodeTip(hit);
    }
  };

  const onMouseLeave = () => {
    hoverRef.current = -1;
    focusRef.current = null;
    tipRef.current?.classList.remove('show');
    drawRef.current();
  };

  /* ------------------------------------------------------------ render */
  const cityName = oldCityIdx >= 0 ? netMeta.cities[oldCityIdx][1] : '未选择城市';
  const nEdges = edges.EI.length;
  const nPairsAll = (NI * (NI - 1)) / 2;
  const density = (100 * nEdges) / nPairsAll;
  const avgDeg = (2 * nEdges) / NI;
  const newAvail = yearIdx + 4 < NY;

  return (
    <section className="panel net-panel" aria-label="产业关联网络">
      <div className="panel-head">
        <div>
          <div className="kicker">RELATEDNESS NETWORK · 产业关联网络</div>
          <h3 className="panel-title">{cityName} · 产业关联网络</h3>
        </div>
        <div className="net-city-tag">
          {netMeta.years[yearIdx]} 年{' '}
          <span>· {yearPhi ? '连线随年份' : `结构基准 ${edgeYear} 年`}</span>
        </div>
      </div>
      <p className="panel-desc">
        每个点为四位码制造业；连线表示产业关联度 φ 达到门槛（
        {yearPhi
          ? `当前连线采用所选年份（${edgeYear} 年）的 φ 矩阵与对应布局。`
          : `默认取 ${edgeYear} 年 φ 矩阵，可勾选「连线随年份」改用所选年份。`}
        ）点越近、线越粗表示两类产业越倾向于共同出现。
      </p>

      <div className="net-controls">
        <label className="net-ctl">
          <span className="net-ctl-lbl">φ ≥</span>
          <input
            type="range"
            min={5}
            max={60}
            step={1}
            value={Math.round(phiT * 100)}
            onChange={(e) => onPhiT(Number(e.target.value) / 100)}
            aria-label="关联度门槛 φ"
          />
          <b>{phiT.toFixed(2)}</b>
        </label>
        <label className="chk" title="默认连线固定为 2000 年的关联度矩阵；勾选后改用所选年份的矩阵">
          <input type="checkbox" checked={yearPhi} onChange={(e) => onYearPhi(e.target.checked)} />
          连线随年份
        </label>
        <label className="chk" title="点面积与所选年份的产业技术复杂度 fzp 成正比">
          <input type="checkbox" checked={cxProdOn} onChange={(e) => onCxProd(e.target.checked)} />
          技术复杂度
        </label>
        <label
          className={`chk ${newAvail ? '' : 'off'}`}
          title={
            newAvail
              ? `标出 t 年 RCA<1 而 ${netMeta.years[yearIdx + 4]} 年 RCA≥1 的产业（T = 4）`
              : `T = 4 的新产业识别需要 t+4 年数据，数据止于 ${netMeta.years[NY - 1]} 年`
          }
        >
          <input
            type="checkbox"
            disabled={!newAvail}
            checked={newOnly && newAvail}
            onChange={(e) => onNewOnly(e.target.checked)}
          />
          高亮新进入产业
        </label>
        <label className="chk">
          <input
            type="checkbox"
            checked={allLabels}
            onChange={(e) => onAllLabels(e.target.checked)}
          />
          全部标签
        </label>
      </div>

      <div className="net-canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="net-canvas"
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseLeave={onMouseLeave}
        />
        {!dataReady ? (
          <div className="net-loading">
            <div className="spinner" />
            正在载入该年度的产业网络数据…
          </div>
        ) : null}
        <div className="net-tip" ref={tipRef} />
      </div>

      <div className="net-legend">
        <span>
          <i className="dot dom" />
          RCA ≥ 1 主导产业
        </span>
        <span>
          <i className="dot" />
          RCA &lt; 1
        </span>
        <span>
          <i className="dot new" />
          新进入（t→t+4）
        </span>
        <span className="sep" />
        <span className="net-stats">
          连线 {nEdges.toLocaleString()} 条 · 平均度 {avgDeg.toFixed(1)}
          {cxProdOn ? ` · 点面积 ∝ ${netMeta.years[yearIdx]} 年技术复杂度` : ''}
        </span>
      </div>

      {dataReady && nEdges === 0 ? (
        <div className="net-warn">当前 φ 门槛过高，没有任何产业对达到门槛。</div>
      ) : dataReady && density > 25 ? (
        <div className="net-warn">
          当前门槛 φ ≥ {phiT.toFixed(2)} 保留了 <b>{nEdges.toLocaleString()}</b> 条连线（占全部产业对的{' '}
          {density.toFixed(1)}%），网络已接近全连通，建议提高到 0.30 以上。
        </div>
      ) : null}
    </section>
  );
}
