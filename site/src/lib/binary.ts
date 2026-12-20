import type { CityTopYear, Grid, MapBundle, MapFeature, MapGeo } from './types';

/* ------------------------------------------------------------------ */
/* Low-level reader                                                    */
/* ------------------------------------------------------------------ */
class Reader {
  bytes: Uint8Array;
  dv: DataView;
  len: number;
  off = 0;

  constructor(buf: ArrayBuffer) {
    this.bytes = new Uint8Array(buf);
    this.dv = new DataView(buf);
    this.len = this.bytes.length;
  }

  expectMagic(magic: string) {
    for (let i = 0; i < magic.length; i++) {
      if (this.bytes[i] !== magic.charCodeAt(i)) {
        throw new Error(`二进制数据格式错误（期望 ${magic}）`);
      }
    }
    this.off = magic.length;
  }

  varint(): number {
    let result = 0;
    let shift = 0;
    const b = this.bytes;
    for (;;) {
      const byte = b[this.off++];
      result += (byte & 0x7f) * 2 ** shift;
      if (!(byte & 0x80)) break;
      shift += 7;
      if (shift > 35) throw new Error('二进制数据损坏（varint 过长）');
    }
    return result;
  }

  int32(): number {
    const v = this.dv.getInt32(this.off, true);
    this.off += 4;
    return v;
  }

  uint8(): number {
    return this.bytes[this.off++];
  }
}

function unzigzag(z: number): number {
  return z % 2 === 1 ? -(z + 1) / 2 : z / 2;
}

/* ------------------------------------------------------------------ */
/* Share grids — SGR1                                                  */
/* ------------------------------------------------------------------ */
/**
 * SGR1 layout (all little-endian varints unless noted):
 *   "SGR1" | ny:varint | nc:varint
 *   per year: count:varint | count * (deltaCityIndex:varint, q:varint)
 * Value decoding: share(%) = (q / 65535)^2 * 100  (sqrt scaling; q in 1..65535)
 */
export function decodeShareGrid(buf: ArrayBuffer): Grid {
  const r = new Reader(buf);
  r.expectMagic('SGR1');
  const ny = r.varint();
  const nc = r.varint();
  const grid: Grid = [];
  for (let y = 0; y < ny; y++) {
    const row: (number | null)[] = new Array(nc).fill(0);
    const count = r.varint();
    let prev = 0;
    for (let k = 0; k < count; k++) {
      const d = r.varint();
      const idx = k === 0 ? d : prev + d;
      prev = idx;
      const q = r.varint();
      const t = q / 65535;
      const v = Math.round(t * t * 100 * 10000) / 10000;
      if (idx >= 0 && idx < nc) row[idx] = v;
    }
    grid.push(row);
  }
  return grid;
}

/* ------------------------------------------------------------------ */
/* City top-6 industries per year — CTG1                               */
/* ------------------------------------------------------------------ */
/**
 * CTG1 layout:
 *   "CTG1" | nc:varint
 *   per city: count:uint8 | count * (hylb:varint, q:varint)
 */
export function decodeCityTopYear(buf: ArrayBuffer): CityTopYear {
  const r = new Reader(buf);
  r.expectMagic('CTG1');
  const nc = r.varint();
  const out: CityTopYear = [];
  for (let i = 0; i < nc; i++) {
    const cnt = r.uint8();
    const entries: [number, number][] = [];
    for (let k = 0; k < cnt; k++) {
      const h = r.varint();
      const q = r.varint();
      const t = q / 65535;
      const share = Math.round(t * t * 100 * 100) / 100;
      entries.push([h, share]);
    }
    out.push(entries);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Map geometry — delta-varint rings                                   */
/* ------------------------------------------------------------------ */
export type MapsMeta = {
  q: number;
  main: { features: MetaFeature[] };
  southSea: { features: MetaFeature[] };
  provinces: Record<string, never>;
};

export type MetaFeature = {
  name: string;
  hasData: boolean;
  t: 'P' | 'M';
  polys: number[];
};

function decodeRings(buf: ArrayBuffer, q: number): number[][][] {
  const r = new Reader(buf);
  const rings: number[][][] = [];
  while (r.off < r.len) {
    const n = r.varint();
    const ring: number[][] = new Array(n);
    let px = r.int32();
    let py = r.int32();
    ring[0] = [px * q, py * q];
    for (let i = 1; i < n; i++) {
      px += unzigzag(r.varint());
      py += unzigzag(r.varint());
      ring[i] = [px * q, py * q];
    }
    rings.push(ring);
  }
  return rings;
}

function buildFeatures(metas: MetaFeature[], allRings: number[][][]): MapGeo {
  let ri = 0;
  const features: MapFeature[] = metas.map((mf) => {
    const polys: number[][][][] = [];
    for (const cnt of mf.polys) {
      const poly: number[][][] = [];
      for (let k = 0; k < cnt; k++) poly.push(allRings[ri++]);
      polys.push(poly);
    }
    let geometry: any;
    if (mf.t === 'P') {
      geometry = { type: 'Polygon', coordinates: polys[0] ?? [] };
    } else {
      geometry = { type: 'MultiPolygon', coordinates: polys };
    }
    return {
      type: 'Feature',
      properties: { name: mf.name, hasData: mf.hasData },
      geometry,
    };
  });
  return { type: 'FeatureCollection', features };
}

export function decodeMapBundle(
  meta: MapsMeta,
  mainBuf: ArrayBuffer,
  seaBuf: ArrayBuffer,
  provBuf: ArrayBuffer,
): MapBundle {
  const q = meta.q;
  const main = buildFeatures(meta.main.features, decodeRings(mainBuf, q));
  const southSea = buildFeatures(meta.southSea.features, decodeRings(seaBuf, q));
  const provinces = { rings: decodeRings(provBuf, q) };
  return { main, southSea, provinces };
}
