import type { CityTop, Grid, MapBundle, Meta } from './types';

const DATA_BASE = './data/';

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${DATA_BASE}${path}`);
  if (!res.ok) throw new Error(`加载数据失败：${path} (${res.status})`);
  return (await res.json()) as T;
}

export const loadMeta = () => getJSON<Meta>('meta.json');
export const loadTotal = () => getJSON<{ shares: Grid }>('total.json').then((d) => d.shares);
export const loadInd2 = () =>
  getJSON<{ shares: Record<string, Grid> }>('ind2.json').then((d) => d.shares);
export const loadCityTop = () =>
  getJSON<{ top: CityTop }>('city_top.json').then((d) => d.top);
export const loadMap = async (): Promise<MapBundle> => {
  const [main, southSea, provinces] = await Promise.all([
    getJSON<MapBundle['main']>('map/china-cities.json'),
    getJSON<MapBundle['southSea']>('map/south-sea.json'),
    getJSON<MapBundle['provinces']>('map/provinces.json'),
  ]);
  return { main, southSea, provinces };
};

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
  const p = getJSON<{ code: number; shares: Grid }>(`ind4/${code}.json`)
    .then((d) => {
      ind4Cache.set(code, d.shares);
      ind4Pending.delete(code);
      return d.shares;
    })
    .catch((err) => {
      ind4Pending.delete(code);
      throw err;
    });
  ind4Pending.set(code, p);
  return p;
}
