/**
 * Data access for Section 05 — city dominant industries & relatedness network.
 * Assets live under public/data/network/ and are loaded lazily (only when the
 * section approaches the viewport) to keep the first-screen payload small.
 */
export const NET_NI = 416; // four-digit industries (incl. 12 aggregate codes)
export const NET_NC = 336; // prefecture-level cities (aligned with the atlas)

export type NetIndustry = [string, string, string, string, string, string];
export type NetCity = [number, string, string, string, number, string];

export type NetworkMeta = {
  years: number[];
  industries: NetIndustry[];
  cities: NetCity[];
  domCnt: number[][];
  topCode: string[][];
  qMax: number;
  phi: { floor: number; max: number; n: number };
  edgeStats: number[][];
  missingNames: string[];
  cxCityScale: number;
};

export type NetPairs = { pi: Uint16Array; pj: Uint16Array; n: number };

const BASE = './data/network/';

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`加载数据失败：network/${path} (${res.status})`);
  return (await res.json()) as T;
}

async function getBuffer(path: string): Promise<ArrayBuffer> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`加载数据失败：network/${path} (${res.status})`);
  return await res.arrayBuffer();
}

export function loadNetworkMeta(): Promise<NetworkMeta> {
  return getJSON<NetworkMeta>('meta.json');
}

export function loadNetworkMask(): Promise<Uint8Array> {
  return getBuffer('mask.bin').then((b) => new Uint8Array(b));
}

export function loadNetworkCx(): Promise<{ city: Float32Array; prod: Float32Array }> {
  return Promise.all([getBuffer('cx_city.bin'), getBuffer('cx_prod.bin')]).then(([c, p]) => ({
    city: new Float32Array(c),
    prod: new Float32Array(p),
  }));
}

const rcaCache = new Map<number, Promise<Uint8Array>>();
export function loadNetworkRca(year: number): Promise<Uint8Array> {
  let p = rcaCache.get(year);
  if (!p) {
    p = getBuffer(`rca/${year}.bin`).then((b) => new Uint8Array(b));
    rcaCache.set(year, p);
  }
  return p;
}

const phiCache = new Map<number, Promise<Uint16Array>>();
export function loadNetworkPhi(year: number): Promise<Uint16Array> {
  let p = phiCache.get(year);
  if (!p) {
    p = getBuffer(`phi/${year}.bin`).then((b) => new Uint16Array(b));
    phiCache.set(year, p);
  }
  return p;
}

const layoutCache = new Map<number, Promise<Float32Array>>();
export function loadNetworkLayout(year: number): Promise<Float32Array> {
  let p = layoutCache.get(year);
  if (!p) {
    p = getBuffer(`layout/${year}.bin`).then((b) => new Float32Array(b));
    layoutCache.set(year, p);
  }
  return p;
}

let pairsPromise: Promise<NetPairs> | null = null;

/** NPR1: magic | n:varint | (i, j) delta-varint pairs. */
export function loadNetworkPairs(): Promise<NetPairs> {
  if (pairsPromise) return pairsPromise;
  pairsPromise = getBuffer('pairs.bin').then((buf) => {
    const bytes = new Uint8Array(buf);
    const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (magic !== 'NPR1') throw new Error('network/pairs.bin 格式错误');
    let off = 4;
    const varint = () => {
      let result = 0;
      let shift = 0;
      for (;;) {
        const b = bytes[off++];
        result += (b & 0x7f) * 2 ** shift;
        if (!(b & 0x80)) break;
        shift += 7;
      }
      return result;
    };
    const n = varint();
    const pi = new Uint16Array(n);
    const pj = new Uint16Array(n);
    let ci = 0;
    let cj = 0;
    for (let k = 0; k < n; k++) {
      if (k === 0) {
        ci = varint();
        cj = varint();
      } else {
        const di = varint();
        if (di === 0) {
          cj += varint();
        } else {
          ci += di;
          cj = varint();
        }
      }
      pi[k] = ci;
      pj[k] = cj;
    }
    return { pi, pj, n };
  });
  return pairsPromise;
}

/** Display label for an industry (fallback to broad group + code for 12 aggregate codes). */
export function industryLabel(meta: NetworkMeta, i: number): string {
  const r = meta.industries[i];
  if (!r) return '';
  if (r[1]) return r[1];
  const grp = r[5] || r[3] || '';
  return `${grp || '未分类'}（${r[0]}）`;
}

export function makeDominant(mask: Uint8Array) {
  return (yi: number, ci: number, i: number): boolean => {
    const bit = (yi * NET_NC + ci) * NET_NI + i;
    return ((mask[bit >> 3] >> (7 - (bit & 7))) & 1) === 1;
  };
}

/** Decode quantised RCA for a single-year byte array (city-major 336 x 416). */
export function makeRcaReader(rcaBytes: Uint8Array, meta: NetworkMeta) {
  const logq = Math.log1p(meta.qMax * 100);
  return (ci: number, i: number): number => {
    const q = rcaBytes[ci * NET_NI + i];
    return q === 0 ? 0 : (Math.exp(((q - 1) / 254) * logq) - 1) / 100;
  };
}
