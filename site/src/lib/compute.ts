import type { City, Grid, Metric } from './types';
import { fmtTick } from './format';

/* ------------------------------------------------------------------ */
/* Palette (validated with dataviz validator for categorical sets)     */
/* ------------------------------------------------------------------ */
export const PALETTE = {
  paper: '#f4efe4',
  card: '#fbf8f1',
  ink: '#211d18',
  inkSoft: '#3a332b',
  muted: '#6f665a',
  rule: '#d9d0bf',
  ruleSoft: '#e8e1d4',
  noData: '#e7e2d8',
  accent: '#B5432C',
  // Categorical set validated with dataviz validator on #fbf8f1 (all-pairs pass;
  // #CC79A7 contrast 2.89:1 -> relief provided via direct labels + table views).
  categorical: ['#166FA3', '#C23B22', '#B98112', '#CC79A7'],
  zone: {
    环渤海: '#166FA3',
    长三角: '#C23B22',
    珠三角: '#B98112',
    中西部: '#CC79A7',
  } as Record<string, string>,
  // single-hue sequential ramp (light -> dark)
  seq: ['#f0d3c1', '#e3ab8f', '#d17f5e', '#b95a3a', '#933a21', '#6b2415'],
  // diverging: blue (loss) - neutral - red (gain)
  div: {
    loss3: '#1D4E6B',
    loss2: '#4F8199',
    loss1: '#9BB7C4',
    neutral: '#e6e0d5',
    gain1: '#E5B39B',
    gain2: '#CD7A5A',
    gain3: '#9E3A20',
  },
};

/* ------------------------------------------------------------------ */
/* Scales                                                              */
/* ------------------------------------------------------------------ */
export type ScaleClass = { color: string; label: string };
export type Scale =
  | { kind: 'share'; thresholds: number[]; colors: string[]; noData: string }
  | { kind: 'lq'; thresholds: number[]; colors: string[]; noData: string }
  | { kind: 'change'; t: [number, number, number]; hasChange: boolean; noData: string };

export function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function pickColors(ramp: string[], n: number): string[] {
  if (n >= ramp.length) return ramp.slice(0, n);
  if (n <= 1) return [ramp[ramp.length - 1]];
  return Array.from({ length: n }, (_, i) => ramp[Math.round((i * (ramp.length - 1)) / (n - 1))]);
}

/** Quantile breaks computed across all years of the selected share grid. */
export function buildShareScale(grid: Grid): Scale {
  const pos: number[] = [];
  for (const row of grid) {
    if (!row) continue;
    for (const v of row) if (v !== null && v > 0) pos.push(v);
  }
  pos.sort((a, b) => a - b);
  const qs = [0.2, 0.4, 0.6, 0.8, 0.93];
  const thresholds: number[] = [];
  for (const q of qs) {
    const t = quantileSorted(pos, q);
    if (!Number.isFinite(t)) continue;
    if (thresholds.length === 0 || t > thresholds[thresholds.length - 1] * 1.001) {
      thresholds.push(t);
    }
  }
  if (thresholds.length === 0) thresholds.push(1);
  const colors = pickColors(PALETTE.seq, thresholds.length + 1);
  return { kind: 'share', thresholds, colors, noData: PALETTE.noData };
}

export function buildLqScale(): Scale {
  return {
    kind: 'lq',
    thresholds: [0.5, 1, 1.5, 2.5, 4],
    colors: PALETTE.seq.slice(),
    noData: PALETTE.noData,
  };
}

export function buildChangeScale(deltas: (number | null)[]): Scale {
  const abs: number[] = [];
  for (const v of deltas) if (v !== null && Number.isFinite(v) && Math.abs(v) > 1e-9) abs.push(Math.abs(v));
  abs.sort((a, b) => a - b);
  if (abs.length === 0) {
    return { kind: 'change', t: [0, 0, 0], hasChange: false, noData: PALETTE.noData };
  }
  const q1 = quantileSorted(abs, 0.5);
  const q2 = quantileSorted(abs, 0.8);
  const q3 = quantileSorted(abs, 0.95);
  const t1 = Math.max(q1, 1e-6);
  const t2 = Math.max(q2, t1 * 1.05 + 1e-9);
  const t3 = Math.max(q3, t2 * 1.05 + 1e-9);
  return { kind: 'change', t: [t1, t2, t3], hasChange: true, noData: PALETTE.noData };
}

export function colorFor(scale: Scale, v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return scale.noData;
  if (scale.kind === 'share') {
    if (v <= 0) return scale.noData;
    const ts = scale.thresholds;
    for (let i = 0; i < ts.length; i++) if (v <= ts[i]) return scale.colors[i];
    return scale.colors[scale.colors.length - 1];
  }
  if (scale.kind === 'lq') {
    const ts = scale.thresholds;
    for (let i = 0; i < ts.length; i++) if (v <= ts[i]) return scale.colors[i];
    return scale.colors[scale.colors.length - 1];
  }
  const [t1, t2, t3] = scale.t;
  if (!scale.hasChange) return PALETTE.div.neutral;
  if (v < -t3) return PALETTE.div.loss3;
  if (v < -t2) return PALETTE.div.loss2;
  if (v < -t1) return PALETTE.div.loss1;
  if (v <= t1) return PALETTE.div.neutral;
  if (v <= t2) return PALETTE.div.gain1;
  if (v <= t3) return PALETTE.div.gain2;
  return PALETTE.div.gain3;
}

export function legendItems(scale: Scale, unitLabel = '%'): ScaleClass[] {
  const out: ScaleClass[] = [];
  const addNoData = (label: string) => out.push({ color: scale.noData, label });
  if (scale.kind === 'share') {
    const ts = scale.thresholds;
    const labels: string[] = [];
    labels.push(`≤ ${fmtTick(ts[0])}${unitLabel}`);
    for (let i = 1; i < ts.length; i++) {
      labels.push(`${fmtTick(ts[i - 1])}–${fmtTick(ts[i])}${unitLabel}`);
    }
    labels.push(`> ${fmtTick(ts[ts.length - 1])}${unitLabel}`);
    scale.colors.forEach((c, i) => out.push({ color: c, label: labels[i] }));
    addNoData('0 / 无数据');
    return out;
  }
  if (scale.kind === 'lq') {
    const labels = ['0–0.5', '0.5–1', '1–1.5', '1.5–2.5', '2.5–4', '> 4'];
    scale.colors.forEach((c, i) => out.push({ color: c, label: `LQ ${labels[i]}` }));
    addNoData('无数据');
    return out;
  }
  if (!scale.hasChange) {
    out.push({ color: PALETTE.div.neutral, label: '基本持平' });
    addNoData('无数据');
    return out;
  }
  const [t1, t2, t3] = scale.t;
  const d = PALETTE.div;
  out.push({ color: d.loss3, label: `↓ 降幅 > ${fmtTick(t3)}` });
  out.push({ color: d.loss2, label: `↓ ${fmtTick(t2)} ~ ${fmtTick(t3)}` });
  out.push({ color: d.loss1, label: `↓ ${fmtTick(t1)} ~ ${fmtTick(t2)}` });
  out.push({ color: d.neutral, label: `± ${fmtTick(t1)} 以内` });
  out.push({ color: d.gain1, label: `↑ ${fmtTick(t1)} ~ ${fmtTick(t2)}` });
  out.push({ color: d.gain2, label: `↑ ${fmtTick(t2)} ~ ${fmtTick(t3)}` });
  out.push({ color: d.gain3, label: `↑ 增幅 > ${fmtTick(t3)}` });
  addNoData('无数据');
  return out;
}

/* ------------------------------------------------------------------ */
/* Metric values                                                       */
/* ------------------------------------------------------------------ */
export function metricValues(
  shareGrid: Grid,
  totalGrid: Grid,
  metric: Metric,
  yearIdx: number,
  baseIdx: number,
): (number | null)[] {
  const cur = shareGrid[yearIdx] ?? [];
  if (metric === 'share') return cur.map((v) => v);
  if (metric === 'lq') {
    const tot = totalGrid[yearIdx] ?? [];
    return cur.map((v, i) => {
      const t = tot[i];
      if (v === null || t === null || t === undefined || t <= 0) return null;
      return v / t;
    });
  }
  const base = shareGrid[baseIdx] ?? [];
  return cur.map((v, i) => {
    const b = base[i];
    if (v === null || b === null || b === undefined) return null;
    return Math.round((v - b) * 10000) / 10000;
  });
}

export type Ranked = { cityIdx: number; value: number; rank: number };

export function rankValues(values: (number | null)[]): { list: Ranked[]; rankOf: (number | null)[] } {
  const items: { cityIdx: number; value: number }[] = [];
  values.forEach((v, i) => {
    if (v !== null && Number.isFinite(v)) items.push({ cityIdx: i, value: v });
  });
  items.sort((a, b) => b.value - a.value);
  const list: Ranked[] = items.map((it, i) => ({ ...it, rank: i + 1 }));
  const rankOf: (number | null)[] = new Array(values.length).fill(null);
  for (const it of list) rankOf[it.cityIdx] = it.rank;
  return { list, rankOf };
}

/* ------------------------------------------------------------------ */
/* Centroid trajectory                                                 */
/* ------------------------------------------------------------------ */
export type Centroid = {
  x: number;
  y: number;
  lon: number;
  lat: number;
  total: number;
};

export function centroidPath(shareGrid: Grid, cities: City[]): (Centroid | null)[] {
  return shareGrid.map((row) => {
    if (!row) return null;
    let sw = 0;
    let sx = 0;
    let sy = 0;
    let slon = 0;
    let slat = 0;
    for (let i = 0; i < cities.length; i++) {
      const w = row[i];
      if (w === null || !Number.isFinite(w) || w <= 0) continue;
      sw += w;
      sx += w * cities[i].x;
      sy += w * cities[i].y;
      slon += w * cities[i].lon;
      slat += w * cities[i].lat;
    }
    if (sw <= 0) return null;
    return { x: sx / sw, y: sy / sw, lon: slon / sw, lat: slat / sw, total: sw };
  });
}

/* ------------------------------------------------------------------ */
/* City-to-city flow matching (schematic)                              */
/* ------------------------------------------------------------------ */
export type Flow = { from: number; to: number; mass: number };

export function computeFlows(
  shareGrid: Grid,
  baseIdx: number,
  yearIdx: number,
  maxFlows = 14,
): { flows: Flow[]; maxMass: number } {
  const cur = shareGrid[yearIdx] ?? [];
  const base = shareGrid[baseIdx] ?? [];
  const losers: { i: number; mass: number }[] = [];
  const gainers: { i: number; mass: number }[] = [];
  for (let i = 0; i < cur.length; i++) {
    const a = cur[i];
    const b = base[i];
    if (a === null || b === null) continue;
    const d = a - b;
    if (d < -1e-9) losers.push({ i, mass: -d });
    else if (d > 1e-9) gainers.push({ i, mass: d });
  }
  losers.sort((a, b) => b.mass - a.mass);
  gainers.sort((a, b) => b.mass - a.mass);
  const L = losers.slice(0, 12).map((x) => ({ ...x }));
  const G = gainers.slice(0, 12).map((x) => ({ ...x }));
  const flows: Flow[] = [];
  let li = 0;
  let gi = 0;
  let maxMass = 0;
  while (li < L.length && gi < G.length && flows.length < maxFlows) {
    const m = Math.min(L[li].mass, G[gi].mass);
    if (m > 1e-9) {
      flows.push({ from: L[li].i, to: G[gi].i, mass: m });
      maxMass = Math.max(maxMass, m);
    }
    L[li].mass -= m;
    G[gi].mass -= m;
    if (L[li].mass <= 1e-9) li++;
    if (G[gi].mass <= 1e-9) gi++;
  }
  flows.sort((a, b) => b.mass - a.mass);
  return { flows, maxMass };
}

/* ------------------------------------------------------------------ */
/* Zone / province aggregation                                         */
/* ------------------------------------------------------------------ */
export function zoneSeries(
  shareGrid: Grid,
  cities: City[],
  zones: string[],
): { zone: string; values: (number | null)[] }[] {
  const out = zones.map((z) => ({ zone: z, values: [] as (number | null)[] }));
  for (let y = 0; y < shareGrid.length; y++) {
    const row = shareGrid[y] ?? [];
    const sums = new Array(zones.length).fill(null as number | null);
    for (let zi = 0; zi < zones.length; zi++) {
      let s = 0;
      let any = false;
      for (let i = 0; i < cities.length; i++) {
        if (cities[i].zone !== zones[zi]) continue;
        const v = row[i];
        if (v === null) continue;
        any = true;
        s += v;
      }
      sums[zi] = any ? s : null;
    }
    zones.forEach((_, zi) => out[zi].values.push(sums[zi]));
  }
  return out;
}

export type ProvChange = {
  prov: string;
  base: number;
  cur: number;
  delta: number;
};

export function provinceChanges(
  shareGrid: Grid,
  cities: City[],
  baseIdx: number,
  yearIdx: number,
): ProvChange[] {
  const provs = Array.from(new Set(cities.map((c) => c.prov)));
  const agg = (row: (number | null)[]) => {
    const m = new Map<string, number>();
    let any = false;
    for (let i = 0; i < cities.length; i++) {
      const v = row[i];
      if (v === null) continue;
      any = true;
      m.set(cities[i].prov, (m.get(cities[i].prov) ?? 0) + v);
    }
    return any ? m : null;
  };
  const b = agg(shareGrid[baseIdx] ?? []);
  const c = agg(shareGrid[yearIdx] ?? []);
  if (!b || !c) return [];
  const out: ProvChange[] = [];
  for (const p of provs) {
    const bv = b.get(p) ?? 0;
    const cv = c.get(p) ?? 0;
    const d = Math.round((cv - bv) * 10000) / 10000;
    if (Math.abs(d) < 1e-9) continue;
    out.push({ prov: p, base: bv, cur: cv, delta: d });
  }
  out.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return out;
}

/* ------------------------------------------------------------------ */
/* Agglomeration: CR4, CR8, HHI                                        */
/* ------------------------------------------------------------------ */
export type AggloRow = { yearIdx: number; cr4: number | null; cr8: number | null; hhi: number | null };

export function agglomerationSeries(shareGrid: Grid): AggloRow[] {
  return shareGrid.map((row, yi) => {
    let present = 0;
    const vals: number[] = [];
    for (const v of row ?? []) {
      if (v === null || !Number.isFinite(v)) continue;
      present++;
      if (v > 0) vals.push(v);
    }
    if (present === 0) return { yearIdx: yi, cr4: null, cr8: null, hhi: null };
    vals.sort((a, b) => b - a);
    const sum = (arr: number[]) => arr.reduce((s, x) => s + x, 0);
    const cr4 = sum(vals.slice(0, 4));
    const cr8 = sum(vals.slice(0, 8));
    let hhi = 0;
    for (const v of vals) hhi += v * v; // share in percent -> HHI 0..10000
    return {
      yearIdx: yi,
      cr4: Math.round(cr4 * 100) / 100,
      cr8: Math.round(cr8 * 100) / 100,
      hhi: Math.round(hhi),
    };
  });
}

export function hhiOfRow(row: (number | null)[] | undefined): number | null {
  if (!row) return null;
  let h = 0;
  let any = false;
  for (const v of row) {
    if (v === null || !Number.isFinite(v)) continue;
    any = true;
    if (v > 0) h += v * v;
  }
  return any ? Math.round(h) : null;
}
