import type { CityTopYear, Grid, MapBundle, Meta } from './types';
import { decodeCityTopYear, decodeMapBundle, decodeShareGrid, type MapsMeta } from './binary';

const DATA_BASE = './data/';

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${DATA_BASE}${path}`);
  if (!res.ok) throw new Error(`加载数据失败：${path} (${res.status})`);
  return (await res.json()) as T;
}

async function getBuffer(path: string): Promise<ArrayBuffer> {
  const res = await fetch(`${DATA_BASE}${path}`);
  if (!res.ok) throw new Error(`加载数据失败：${path} (${res.status})`);
  return await res.arrayBuffer();
}

export const loadMeta = () => getJSON<Meta>('meta.json');

/** City total industrial output share grid (binary SGR1). */
export const loadTotal = async (): Promise<Grid> => decodeShareGrid(await getBuffer('total.bin'));

/** Per-industry HHI summary for the 28 two-digit industries: {code: [year0..year14]}. */
export const loadInd2Hhi = () => getJSON<Record<string, number[]>>('ind2_hhi.json');

export const loadMap = async (): Promise<MapBundle> => {
  const [meta, mainBuf, seaBuf, provBuf] = await Promise.all([
    getJSON<MapsMeta>('map/maps.meta.json'),
    getBuffer('map/china-cities.bin'),
    getBuffer('map/south-sea.bin'),
    getBuffer('map/provinces.bin'),
  ]);
  return decodeMapBundle(meta, mainBuf, seaBuf, provBuf);
};

/* ------------------------------------------------------------------ */
/* Lazy-loaded binary panels (cached in memory)                        */
/* ------------------------------------------------------------------ */
const ind2Cache = new Map<number, Grid>();
const ind2Pending = new Map<number, Promise<Grid>>();

export function getInd2Cached(code: number): Grid | undefined {
  return ind2Cache.get(code);
}

export function loadInd2(code: number): Promise<Grid> {
  const hit = ind2Cache.get(code);
  if (hit) return Promise.resolve(hit);
  const pending = ind2Pending.get(code);
  if (pending) return pending;
  const p = getBuffer(`ind2/${code}.bin`)
    .then((buf) => {
      const grid = decodeShareGrid(buf);
      ind2Cache.set(code, grid);
      ind2Pending.delete(code);
      return grid;
    })
    .catch((err) => {
      ind2Pending.delete(code);
      throw err;
    });
  ind2Pending.set(code, p);
  return p;
}

const ind4Cache = new Map<number, Grid>();
const ind4Pending = new Map<number, Promise<Grid>>();

export function getInd4Cached(code: number): Grid | undefined {
  return ind4Cache.get(code);
}

export function loadInd4(code: number): Promise<Grid> {
  const hit = ind4Cache.get(code);
  if (hit) return Promise.resolve(hit);
  const pending = ind4Pending.get(code);
  if (pending) return pending;
  const p = getBuffer(`ind4/${code}.bin`)
    .then((buf) => {
      const grid = decodeShareGrid(buf);
      ind4Cache.set(code, grid);
      ind4Pending.delete(code);
      return grid;
    })
    .catch((err) => {
      ind4Pending.delete(code);
      throw err;
    });
  ind4Pending.set(code, p);
  return p;
}

const cityTopCache = new Map<number, CityTopYear>();
const cityTopPending = new Map<number, Promise<CityTopYear>>();

export function loadCityTopYear(year: number): Promise<CityTopYear> {
  const hit = cityTopCache.get(year);
  if (hit) return Promise.resolve(hit);
  const pending = cityTopPending.get(year);
  if (pending) return pending;
  const p = getBuffer(`city_top/${year}.bin`)
    .then((buf) => {
      const top = decodeCityTopYear(buf);
      cityTopCache.set(year, top);
      cityTopPending.delete(year);
      return top;
    })
    .catch((err) => {
      cityTopPending.delete(year);
      throw err;
    });
  cityTopPending.set(year, p);
  return p;
}
