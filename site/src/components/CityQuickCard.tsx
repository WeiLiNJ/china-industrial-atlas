import { useMemo } from 'react';
import type { City, CityTopYear, Grid, Ind4, Level, Meta, Metric } from '../lib/types';
import { fmtChange, fmtLq, fmtShare } from '../lib/format';
import Sparkline from './Sparkline';

type Props = {
  meta: Meta;
  cityIdx: number | null;
  totalGrid: Grid | null;
  cityTopYear: CityTopYear | null;
  values: (number | null)[] | null;
  rankOf: (number | null)[] | null;
  metric: Metric;
  level: Level;
  yearIdx: number;
  baseYear: number;
  shareLabel: string | null;
};

export default function CityQuickCard({
  meta,
  cityIdx,
  totalGrid,
  cityTopYear,
  values,
  rankOf,
  metric,
  level,
  yearIdx,
  baseYear,
  shareLabel,
}: Props) {
  const ind4Map = useMemo(() => {
    const m = new Map<number, Ind4>();
    meta.inds4.forEach((d) => m.set(d.code, d));
    return m;
  }, [meta.inds4]);

  if (cityIdx === null) {
    return (
      <section className="panel city-quick empty" aria-label="城市速览">
        <div className="kicker">CITY PROFILE</div>
        <h3 className="panel-title">城市速览</h3>
        <p className="empty-hint">点击地图或排行中的任一城市，查看其份额走势与主导行业。</p>
      </section>
    );
  }

  const city: City = meta.cities[cityIdx];
  const totalShare = totalGrid ? totalGrid[yearIdx]?.[cityIdx] ?? null : null;
  const v = values ? values[cityIdx] : null;
  const rank = rankOf ? rankOf[cityIdx] : null;
  const top = cityTopYear ? cityTopYear[cityIdx] ?? [] : [];
  const spark = totalGrid ? totalGrid.map((row) => row[cityIdx]) : [];

  const metricValue =
    metric === 'share' ? fmtShare(v) : metric === 'lq' ? `LQ ${fmtLq(v)}` : fmtChange(v, false);
  const metricName =
    metric === 'share' ? shareLabel ?? '份额' : metric === 'lq' ? '区位商 LQ' : '份额变化';
  const rankText = rank ? (metric === 'change' ? `变动幅度第 ${rank} 位` : `第 ${rank} 位`) : '—';
  const rankSub =
    metric === 'change' ? `${baseYear} → ${meta.years[yearIdx]}` : `${meta.years[yearIdx]} 年`;
  const totalShareIsMetric = level === 'total' && metric === 'share';

  return (
    <section className="panel city-quick" aria-label="城市速览">
      <div className="quick-head">
        <div>
          <div className="kicker">CITY PROFILE · 城市速览</div>
          <h3 className="quick-city">{city.name}</h3>
          <div className="quick-meta">
            <span>{city.prov}</span>
            <span className="dot-sep">·</span>
            <span>{city.zone}</span>
          </div>
        </div>
        <a className="quick-link" href="#city-section">
          城市档案 ↓
        </a>
      </div>

      <div className="quick-stats">
        <div className="quick-stat">
          <div className="qs-label">{metricName}</div>
          <div className="qs-value">{metricValue}</div>
          <div className="qs-sub">{rankSub}</div>
        </div>
        {totalShareIsMetric ? (
          <div className="quick-stat">
            <div className="qs-label">全国排名</div>
            <div className="qs-value">{rank ? `第 ${rank} 位` : '—'}</div>
            <div className="qs-sub">{rankText !== '—' ? `${meta.cities.length} 个城市` : rankSub}</div>
          </div>
        ) : (
          <div className="quick-stat">
            <div className="qs-label">总产值占比</div>
            <div className="qs-value">{fmtShare(totalShare)}</div>
            <div className="qs-sub">{rank ? rankText : `${meta.years[yearIdx]} 年`}</div>
          </div>
        )}
      </div>

      <div className="quick-spark">
        <div className="quick-spark-head">
          <span>总产值占比走势</span>
          <span className="muted">
            {meta.years[0]}–{meta.years[meta.years.length - 1]}
          </span>
        </div>
        <Sparkline values={spark} height={46} highlightIdx={yearIdx} />
      </div>

      <div className="quick-top">
        <div className="quick-top-head">
          <span>主导行业</span>
          <span className="muted">占本市工业总产值</span>
        </div>
        {top.length === 0 ? (
          <div className="empty-hint small">该年无产值记录</div>
        ) : (
          <ul className="top-list">
            {top.slice(0, 4).map(([h, s], i) => {
              const d = ind4Map.get(h);
              return (
                <li key={h}>
                  <span className="top-name" title={d?.name ?? String(h)}>
                    {d?.name ?? h}
                  </span>
                  <span className="top-bar-track">
                    <span
                      className="top-bar"
                      style={{ width: `${Math.max((s / (top[0]?.[1] || 1)) * 100, 3)}%` }}
                    />
                  </span>
                  <span className="top-val">{s.toFixed(1)}%</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
