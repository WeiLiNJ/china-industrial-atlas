export function fmtNum(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(2);
  if (a >= 0.1) return v.toFixed(2);
  if (a >= 0.01) return v.toFixed(3);
  if (a >= 0.001) return v.toFixed(4);
  return v.toPrecision(2);
}

export function fmtShare(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${fmtNum(v)}%`;
}

export function fmtChange(v: number | null | undefined, withUnit = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : '';
  const s = `${sign}${fmtNum(v)}`;
  return withUnit ? `${s} 个百分点` : s;
}

export function fmtLq(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  return v.toFixed(2);
}

export function fmtTick(v: number): string {
  const a = Math.abs(v);
  if (a >= 10) return v.toFixed(1).replace(/\.0$/, '');
  if (a >= 1) return v.toFixed(a % 1 === 0 ? 0 : 2).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  if (a >= 0.1) return v.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  if (a >= 0.01) return v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  if (a >= 0.001) return v.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return v.toPrecision(1);
}

/** Index (0-based) to a rank string. */
export function rankLabel(rank: number): string {
  return `第 ${rank} 位`;
}

const DIRS = ['东', '东南', '南', '西南', '西', '西北', '北', '东北'];

/**
 * Compass direction & great-circle distance from point A to point B.
 * Bearing measured clockwise from north.
 */
export function moveInfo(lon0: number, lat0: number, lon1: number, lat1: number) {
  const toRad = Math.PI / 180;
  const R = 6371;
  const dLon = (lon1 - lon0) * toRad;
  const dLat = (lat1 - lat0) * toRad;
  const la0 = lat0 * toRad;
  const la1 = lat1 * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(la0) * Math.cos(la1) * Math.sin(dLon / 2) ** 2;
  const dist = 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  const y = Math.sin(dLon) * Math.cos(la1);
  const x = Math.cos(la0) * Math.sin(la1) - Math.sin(la0) * Math.cos(la1) * Math.cos(dLon);
  let brng = (Math.atan2(y, x) * 180) / Math.PI;
  brng = (brng + 360) % 360;
  const idx = Math.round(brng / 45) % 8;
  return { dir: DIRS[idx], dist, bearing: brng };
}
