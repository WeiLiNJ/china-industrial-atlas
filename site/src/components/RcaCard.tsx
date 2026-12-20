import { useMemo, useState } from 'react';
import {
  NET_NC,
  NET_NI,
  makeDominant,
  makeRcaReader,
  type NetworkMeta,
} from '../lib/network';

type Props = {
  netMeta: NetworkMeta;
  yearIdx: number;
  oldCityIdx: number;
  mask: Uint8Array;
  rcaBytes: Uint8Array | null;
  cxCity: Float32Array | null;
  labels: string[];
};

function fmtCx(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v >= 10 ? v.toFixed(1) : v.toFixed(2);
}

export default function RcaCard({ netMeta, yearIdx, oldCityIdx, mask, rcaBytes, cxCity, labels }: Props) {
  const [expanded, setExpanded] = useState(false);
  const NY = netMeta.years.length;
  const domAt = useMemo(() => makeDominant(mask), [mask]);
  const rcaOf = useMemo(
    () => (rcaBytes ? makeRcaReader(rcaBytes, netMeta) : null),
    [rcaBytes, netMeta],
  );

  const info = useMemo(() => {
    if (oldCityIdx < 0) return null;
    const city = netMeta.cities[oldCityIdx];
    const n = netMeta.domCnt[yearIdx][oldCityIdx];
    let newCnt: number | null = null;
    if (yearIdx + 4 < NY) {
      newCnt = 0;
      for (let i = 0; i < NET_NI; i++) {
        if (!domAt(yearIdx, oldCityIdx, i) && domAt(yearIdx + 4, oldCityIdx, i)) newCnt++;
      }
    }
    const list: { i: number; rca: number }[] = [];
    if (rcaOf) {
      for (let i = 0; i < NET_NI; i++) {
        if (domAt(yearIdx, oldCityIdx, i)) list.push({ i, rca: rcaOf(oldCityIdx, i) });
      }
      list.sort((a, b) => b.rca - a.rca);
    }
    return { city, n, newCnt, list };
  }, [oldCityIdx, netMeta, yearIdx, NY, domAt, rcaOf]);

  if (!info) {
    return (
      <section className="panel rca-panel" aria-label="城市主导产业">
        <div className="kicker">CITY DOMINANT INDUSTRIES · 主导产业</div>
        <div className="empty-state">未找到该城市的主导产业数据。</div>
      </section>
    );
  }

  const { city, n, newCnt, list } = info;
  const cxVal = cxCity ? cxCity[yearIdx * NET_NC + oldCityIdx] * netMeta.cxCityScale : null;
  return (
    <section className="panel rca-panel" aria-label="城市主导产业">
      <div className="panel-head">
        <div>
          <div className="kicker">CITY DOMINANT INDUSTRIES · 主导产业</div>
          <h3 className="panel-title">
            {city[1]} <small className="rca-sub">{city[2]} · {city[3]}</small>
          </h3>
        </div>
        {n > 0 ? (
          <button
            type="button"
            className="view-toggle single"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
          >
            {expanded ? '收起 RCA 排行' : `展开 RCA 排行（Top ${Math.min(20, n)}）`}
          </button>
        ) : null}
      </div>

      {n === 0 ? (
        <div className="empty-state small">
          该年该城市没有 RCA ≥ 1 的主导产业（此类城市多为数据缺失，建议单独核查）。
        </div>
      ) : (
        <div className="stat-tiles three rca-tiles">
          <div className="stat-tile">
            <div className="st-label">主导产业数</div>
            <div className="st-value">{n}</div>
            <div className="st-sub">占全部 416 个四位码产业的 {((100 * n) / NET_NI).toFixed(0)}%</div>
          </div>
          <div className="stat-tile">
            <div className="st-label">t→t+4 新进入</div>
            <div className="st-value">{newCnt === null ? '—' : newCnt}</div>
            <div className="st-sub">
              {newCnt === null
                ? `数据止于 ${netMeta.years[NY - 1]} 年，无法计算`
                : `${netMeta.years[yearIdx]} → ${netMeta.years[yearIdx + 4]} 年新获得 RCA ≥ 1`}
            </div>
          </div>
          <div className="stat-tile">
            <div className="st-label">经济复杂度 fzc</div>
            <div className="st-value">{fmtCx(cxVal)}</div>
            <div className="st-sub">×1000 · {netMeta.years[yearIdx]} 年</div>
          </div>
        </div>
      )}

      {expanded && !rcaBytes ? (
        <div className="empty-state small">正在载入 RCA 数据…</div>
      ) : expanded && list.length > 0 ? (
        <div className="table-wrap rca-table-wrap">
          <table className="data-table compact">
            <thead>
              <tr>
                <th>#</th>
                <th>四位码产业</th>
                <th>代码</th>
                <th>RCA</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, 20).map((r, idx) => (
                <tr key={r.i}>
                  <td>{idx + 1}</td>
                  <td className="rca-name">{labels[r.i]}</td>
                  <td>{netMeta.industries[r.i][0]}</td>
                  <td>{r.rca > 999 ? '>999' : r.rca.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
