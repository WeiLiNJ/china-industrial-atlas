import { useMemo } from 'react';
import type { City, Metric } from '../lib/types';
import { rankValues } from '../lib/compute';
import { fmtChange, fmtLq, fmtShare } from '../lib/format';

type Props = {
  cities: City[];
  values: (number | null)[] | null;
  metric: Metric;
  year: number;
  baseYear: number;
  selectedCity: number | null;
  onSelectCity: (idx: number) => void;
};

export default function RankingPanel({
  cities,
  values,
  metric,
  year,
  baseYear,
  selectedCity,
  onSelectCity,
}: Props) {
  type Row = { idx: number; v: number; maxAbs: number; rank?: number };
  const rows = useMemo<Row[]>(() => {
    if (!values) return [];
    if (metric === 'change') {
      const items: { idx: number; v: number }[] = [];
      values.forEach((v, i) => {
        if (v !== null && Number.isFinite(v)) items.push({ idx: i, v });
      });
      items.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
      const top = items.slice(0, 12);
      const maxAbs = Math.max(...top.map((d) => Math.abs(d.v)), 1e-9);
      return top.map((d) => ({ ...d, maxAbs }));
    }
    const { list } = rankValues(values);
    const top = list.slice(0, 12);
    const maxV = Math.max(...top.map((d) => d.value), 1e-9);
    return top.map((d) => ({ idx: d.cityIdx, v: d.value, rank: d.rank, maxAbs: maxV }));
  }, [values, metric]);

  const metricLabel =
    metric === 'share' ? '份额水平' : metric === 'lq' ? '区位商 LQ' : '份额变化';
  const allZero = !!values && values.length > 0 && values.every((v) => v === 0);
  const zeroMessage =
    metric === 'change'
      ? '所选两期之间各城市份额均无变化'
      : metric === 'lq'
      ? `${year} 年各城市区位商均为 0`
      : `${year} 年该行业各城市份额均为 0%`;
  const sub =
    metric === 'change'
      ? `${baseYear} → ${year} · 变动幅度前 12`
      : `${year} 年 · ${metricLabel}前 12`;

  return (
    <section className="panel rank-panel" aria-label="城市排行">
      <div className="panel-head">
        <div>
          <div className="kicker">RANKING</div>
          <h3 className="panel-title">城市排行</h3>
        </div>
        <div className="panel-sub">{sub}</div>
      </div>

      {!values ? (
        <div className="loading-inline">载入中…</div>
      ) : allZero ? (
        <div className="loading-inline">{zeroMessage}</div>
      ) : rows.length === 0 ? (
        <div className="loading-inline">该年份无数据</div>
      ) : (
        <ol className="rank-list">
          {rows.map((r) => {
            const c = cities[r.idx];
            const active = selectedCity === r.idx;
            if (metric === 'change') {
              const pct = (Math.abs(r.v) / r.maxAbs) * 50;
              const up = r.v >= 0;
              return (
                <li key={r.idx}>
                  <button
                    type="button"
                    className={`rank-row change ${active ? 'active' : ''}`}
                    onClick={() => onSelectCity(r.idx)}
                    title={`${c.name}（${c.prov}） ${fmtChange(r.v)}`}
                  >
                    <span className="rank-name">
                      {c.name}
                      <small>{c.prov}</small>
                    </span>
                    <span className="rank-div-track">
                      <span className="rank-div-zero" />
                      <span
                        className={`rank-div-bar ${up ? 'up' : 'down'}`}
                        style={{
                          width: `${Math.max(pct, 0.6)}%`,
                          ...(up ? { left: '50%' } : { right: '50%' }),
                        }}
                      />
                    </span>
                    <span className={`rank-val change ${up ? 'up' : 'down'}`}>
                      {fmtChange(r.v, false)}
                    </span>
                  </button>
                </li>
              );
            }
            const pct = Math.max((r.v / r.maxAbs) * 100, 1);
            return (
              <li key={r.idx}>
                <button
                  type="button"
                  className={`rank-row ${active ? 'active' : ''}`}
                  onClick={() => onSelectCity(r.idx)}
                  title={`${c.name}（${c.prov}） ${metric === 'lq' ? 'LQ ' + fmtLq(r.v) : fmtShare(r.v)}`}
                >
                  <span className="rank-no">{r.rank}</span>
                  <span className="rank-name">
                    {c.name}
                    <small>{c.prov}</small>
                  </span>
                  <span className="rank-bar-track">
                    <span className="rank-bar" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="rank-val">
                    {metric === 'lq' ? fmtLq(r.v) : fmtShare(r.v)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
      <div className="panel-foot">点击任一城市，在地图与城市档案中联动查看</div>
    </section>
  );
}
