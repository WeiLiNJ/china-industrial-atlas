import { useEffect, useMemo, useRef, useState } from 'react';
import EChart from './EChart';
import type { CityTopYear, Grid, Ind4, Level, Meta, Metric } from '../lib/types';
import { PALETTE } from '../lib/compute';
import { fmtChange, fmtLq, fmtShare } from '../lib/format';

export type CompareItem = { cityIdx: number; slot: number };

type Props = {
  meta: Meta;
  totalGrid: Grid | null;
  shareGrid: Grid | null;
  cityTopYear: CityTopYear | null;
  metric: Metric;
  level: Level;
  yearIdx: number;
  baseIdx: number;
  selectedCity: number | null;
  onSelectCity: (idx: number) => void;
  compare: CompareItem[];
  onAddCompare: (idx: number) => void;
  onRemoveCompare: (idx: number) => void;
  indicatorLabel: string; // e.g. 工业总产值 / 纺织业
  shareLabel: string; // e.g. 总产值占全国比重 / 纺织业占全国该行业比重
  selectedValue: number | null;
  selectedRank: number | null;
};

const TT_STYLE = {
  confine: true,
  className: 'atlas-tooltip',
  backgroundColor: PALETTE.card,
  borderColor: PALETTE.rule,
  borderWidth: 1,
  padding: 0,
  textStyle: { color: PALETTE.ink, fontSize: 12 },
  extraCssText: 'box-shadow: 0 8px 28px rgba(45,35,18,0.18); border-radius: 2px;',
};

export default function CitySection({
  meta,
  totalGrid,
  shareGrid,
  cityTopYear,
  metric,
  level,
  yearIdx,
  baseIdx,
  selectedCity,
  onSelectCity,
  compare,
  onAddCompare,
  onRemoveCompare,
  indicatorLabel,
  shareLabel,
  selectedValue,
  selectedRank,
}: Props) {
  const [detailView, setDetailView] = useState<'chart' | 'table'>('chart');
  const [compareView, setCompareView] = useState<'chart' | 'table'>('chart');
  const [query, setQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const years = meta.years;
  const year = years[yearIdx];

  const ind4Map = useMemo(() => {
    const m = new Map<number, Ind4>();
    meta.inds4.forEach((d) => m.set(d.code, d));
    return m;
  }, [meta.inds4]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [pickerOpen]);

  const city = selectedCity !== null ? meta.cities[selectedCity] : null;

  /* ---------------- City detail ---------------- */
  const totalSeries = useMemo(
    () => (selectedCity !== null && totalGrid ? totalGrid.map((row) => row[selectedCity]) : []),
    [selectedCity, totalGrid],
  );
  const indSeries = useMemo(
    () => (selectedCity !== null && shareGrid ? shareGrid.map((row) => row[selectedCity]) : null),
    [selectedCity, shareGrid],
  );

  const showIndSeries = level !== 'total' && metric !== 'lq' && indSeries !== null;
  const lqMode = level !== 'total' && metric === 'lq';
  const totalShareIsMetric = level === 'total' && metric === 'share';
  const lqSeries = useMemo(
    () =>
      indSeries
        ? indSeries.map((v, i) => {
            const t = totalSeries[i];
            return v !== null && t !== null && t !== undefined && t > 0 ? v / t : null;
          })
        : null,
    [indSeries, totalSeries],
  );

  const detailOption = useMemo(() => {
    const hasInd = level !== 'total' && metric !== 'lq' && indSeries !== null;
    const isLq = level !== 'total' && metric === 'lq' && lqSeries !== null;
    const series: any[] = [];
    if (isLq) {
      series.push({
        name: '区位商 LQ',
        type: 'line',
        data: lqSeries,
        showSymbol: true,
        symbol: 'circle',
        symbolSize: 5,
        connectNulls: false,
        lineStyle: { width: 2, color: PALETTE.categorical[1] },
        itemStyle: { color: PALETTE.categorical[1], borderColor: PALETTE.card, borderWidth: 1 },
        emphasis: { focus: 'series' },
      });
    } else {
      series.push({
        name: '总产值占全国比重',
        type: 'line',
        data: totalSeries,
        showSymbol: true,
        symbol: 'circle',
        symbolSize: 5,
        connectNulls: false,
        lineStyle: { width: 2, color: PALETTE.categorical[0] },
        itemStyle: { color: PALETTE.categorical[0], borderColor: PALETTE.card, borderWidth: 1 },
        emphasis: { focus: 'series' },
      });
      if (hasInd) {
        series.push({
          name: shareLabel,
          type: 'line',
          data: indSeries,
          showSymbol: true,
          symbol: 'circle',
          symbolSize: 5,
          connectNulls: false,
          lineStyle: { width: 2, color: PALETTE.categorical[1] },
          itemStyle: { color: PALETTE.categorical[1], borderColor: PALETTE.card, borderWidth: 1 },
          emphasis: { focus: 'series' },
        });
      }
    }
    return {
      animationDuration: 300,
      grid: { left: 48, right: 18, top: 14, bottom: 28 },
      tooltip: {
        ...TT_STYLE,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: '#b9ad99', width: 1 } },
        formatter: (params: any[]) => {
          if (!Array.isArray(params) || params.length === 0) return '';
          const yi = params[0].dataIndex;
          return `<div class="tt"><div class="tt-title">${city?.name ?? ''} · ${years[yi]} 年</div>${params
            .map(
              (p) =>
                `<div class="tt-row"><span><i class="tt-swatch" style="background:${p.color}"></i>${p.seriesName}</span><b>${
                  isLq ? fmtLq(p.value) : fmtShare(p.value)
                }</b></div>`,
            )
            .join('')}</div>`;
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: years,
        axisLine: { lineStyle: { color: PALETTE.rule } },
        axisTick: { show: false },
        axisLabel: { color: PALETTE.muted, fontSize: 11, interval: 1 },
      },
      yAxis: {
        type: 'value',
        min: 0,
        axisLabel: {
          formatter: (v: number) => (isLq ? String(v) : `${v}%`),
          color: PALETTE.muted,
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: PALETTE.ruleSoft } },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series,
    };
  }, [totalSeries, indSeries, lqSeries, metric, level, shareLabel, years, city]);

  const topIndustries = useMemo(() => {
    if (selectedCity === null || !cityTopYear) return [];
    return cityTopYear[selectedCity] ?? [];
  }, [selectedCity, cityTopYear]);

  /* ---------------- Comparison ---------------- */
  const compareCities = useMemo(() => {
    return compare
      .slice()
      .sort((a, b) => a.slot - b.slot)
      .map((c) => ({ ...c, city: meta.cities[c.cityIdx] }));
  }, [compare, meta.cities]);

  const compareMetric: 'share' | 'lq' = metric === 'lq' ? 'lq' : 'share';

  const compareSeriesData = useMemo(() => {
    const out: { slot: number; name: string; cityIdx: number; values: (number | null)[] }[] = [];
    for (const c of compareCities) {
      const vals: (number | null)[] = [];
      for (let yi = 0; yi < years.length; yi++) {
        const sv = shareGrid?.[yi]?.[c.cityIdx] ?? null;
        const tv = totalGrid?.[yi]?.[c.cityIdx] ?? null;
        if (compareMetric === 'lq') {
          vals.push(sv !== null && tv !== null && tv > 0 ? sv / tv : null);
        } else {
          vals.push(sv);
        }
      }
      out.push({ slot: c.slot, name: c.city.name, cityIdx: c.cityIdx, values: vals });
    }
    return out;
  }, [compareCities, compareMetric, shareGrid, totalGrid, years.length]);

  const compareOption = useMemo(() => {
    const isLq = compareMetric === 'lq';
    return {
      animationDuration: 300,
      grid: { left: 48, right: 24, top: 14, bottom: 28 },
      tooltip: {
        ...TT_STYLE,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: '#b9ad99', width: 1 } },
        formatter: (params: any[]) => {
          if (!Array.isArray(params) || params.length === 0) return '';
          const yi = params[0].dataIndex;
          const rows = params
            .slice()
            .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
          return `<div class="tt"><div class="tt-title">${years[yi]} 年 <span>${
            isLq ? '区位商 LQ' : '占全国比重'
          }</span></div>${rows
            .map(
              (p) =>
                `<div class="tt-row"><span><i class="tt-swatch" style="background:${p.color}"></i>${
                  p.seriesName
                }</span><b>${isLq ? fmtLq(p.value) : fmtShare(p.value)}</b></div>`,
            )
            .join('')}</div>`;
        },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: years,
        axisLine: { lineStyle: { color: PALETTE.rule } },
        axisTick: { show: false },
        axisLabel: { color: PALETTE.muted, fontSize: 11, interval: 1 },
      },
      yAxis: {
        type: 'value',
        min: 0,
        axisLabel: {
          formatter: (v: number) => (isLq ? String(v) : `${v}%`),
          color: PALETTE.muted,
          fontSize: 11,
        },
        splitLine: { lineStyle: { color: PALETTE.ruleSoft } },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: compareSeriesData.map((s) => ({
        name: s.name,
        type: 'line',
        data: s.values,
        showSymbol: false,
        symbol: 'circle',
        symbolSize: 6,
        connectNulls: false,
        lineStyle: { width: 2, color: PALETTE.categorical[s.slot] },
        itemStyle: { color: PALETTE.categorical[s.slot], borderColor: PALETTE.card, borderWidth: 1 },
        emphasis: { focus: 'series' },
      })),
    };
  }, [compareSeriesData, compareMetric, years]);

  const candidates = useMemo(() => {
    const used = new Set(compare.map((c) => c.cityIdx));
    const q = query.trim().toLowerCase();
    return meta.cities
      .map((c, i) => ({ city: c, idx: i }))
      .filter(
        (x) =>
          !used.has(x.idx) &&
          (!q || x.city.name.toLowerCase().includes(q) || x.city.prov.toLowerCase().includes(q) || String(x.city.id).includes(q)),
      )
      .slice(0, 40);
  }, [meta.cities, compare, query]);

  const compareDisabled = compare.length >= 4;

  return (
    <div className="city-grid">
      {/* ------------ Detail ------------ */}
      <section className="panel city-detail-panel" aria-label="城市档案">
        <div className="panel-head">
          <div>
            <div className="kicker">CITY FILE · 城市档案</div>
            {city ? (
              <>
                <h3 className="city-file-name">{city.name}</h3>
                <div className="quick-meta">
                  <span>{city.prov}</span>
                  <span className="dot-sep">·</span>
                  <span>{city.zone}</span>
                  <span className="dot-sep">·</span>
                  <span>城市代码 {city.id}</span>
                </div>
              </>
            ) : (
              <h3 className="panel-title">未选择城市</h3>
            )}
          </div>
          {city ? (
            <button
              type="button"
              className="btn-outline"
              disabled={compareDisabled || compare.some((c) => c.cityIdx === selectedCity)}
              onClick={() => selectedCity !== null && onAddCompare(selectedCity)}
            >
              {compare.some((c) => c.cityIdx === selectedCity)
                ? '已在对比中'
                : compareDisabled
                ? '对比已满（4 城）'
                : '加入对比 +'}
            </button>
          ) : null}
        </div>

        {city ? (
          <>
            <div className="stat-tiles three">
              <div className="stat-tile">
                <div className="st-label">{metric === 'change' ? '份额变化' : metric === 'lq' ? '区位商 LQ' : shareLabel}</div>
                <div className="st-value">
                  {metric === 'change'
                    ? fmtChange(selectedValue)
                    : metric === 'lq'
                    ? fmtLq(selectedValue)
                    : fmtShare(selectedValue)}
                </div>
                <div className="st-sub">
                  {metric === 'change' ? `${years[baseIdx]} → ${year}` : `${year} 年`}
                </div>
              </div>
              {totalShareIsMetric ? (
                <div className="stat-tile">
                  <div className="st-label">全国排名</div>
                  <div className="st-value">{selectedRank ? `第 ${selectedRank} 位` : '—'}</div>
                  <div className="st-sub">{year} 年 · {meta.cities.length} 个城市</div>
                </div>
              ) : (
                <div className="stat-tile">
                  <div className="st-label">总产值占全国比重</div>
                  <div className="st-value">
                    {fmtShare(selectedCity !== null ? totalGrid?.[yearIdx]?.[selectedCity] ?? null : null)}
                  </div>
                  <div className="st-sub">
                    {selectedRank
                      ? metric === 'change'
                        ? `变动幅度全国第 ${selectedRank} 位`
                        : `当前指标全国第 ${selectedRank} 位`
                      : `${year} 年`}
                  </div>
                </div>
              )}
              <div className="stat-tile">
                <div className="st-label">主导行业</div>
                <div className="st-value small-value">
                  {topIndustries[0] ? ind4Map.get(topIndustries[0][0])?.name ?? '—' : '—'}
                </div>
                <div className="st-sub">
                  {topIndustries[0] ? `占本市 ${topIndustries[0][1].toFixed(1)}%` : '无记录'}
                </div>
              </div>
            </div>

            <div className="subchart-head detail-subhead">
              <span>{lqMode ? '区位商演变' : '份额演变'} · 1998–2012</span>
              <div className="view-toggle small" role="group" aria-label="视图切换">
                <button
                  type="button"
                  className={detailView === 'chart' ? 'active' : ''}
                  onClick={() => setDetailView('chart')}
                >
                  图表
                </button>
                <button
                  type="button"
                  className={detailView === 'table' ? 'active' : ''}
                  onClick={() => setDetailView('table')}
                >
                  表格
                </button>
              </div>
            </div>
            {detailView === 'chart' ? (
              <>
                <div className="inline-legend">
                  {lqMode ? (
                    <span>
                      <i className="swatch" style={{ background: PALETTE.categorical[1] }} />
                      区位商 LQ（{`「${indicatorLabel}」`}）
                    </span>
                  ) : (
                    <span>
                      <i className="swatch" style={{ background: PALETTE.categorical[0] }} />
                      总产值占全国比重
                    </span>
                  )}
                  {showIndSeries ? (
                    <span>
                      <i className="swatch" style={{ background: PALETTE.categorical[1] }} />
                      {shareLabel}
                    </span>
                  ) : null}
                </div>
                <EChart
                  option={detailOption}
                  height={260}
                  ariaLabel={lqMode ? '城市区位商演变折线图' : '城市份额演变折线图'}
                />
              </>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>年份</th>
                      {lqMode ? (
                        <th>区位商 LQ</th>
                      ) : (
                        <>
                          <th>总产值占比</th>
                          {showIndSeries ? <th>{shareLabel}</th> : null}
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {years.map((y, yi) => (
                      <tr key={y} className={yi === yearIdx ? 'current' : ''}>
                        <td>{y}</td>
                        {lqMode ? (
                          <td>{fmtLq(lqSeries?.[yi] ?? null)}</td>
                        ) : (
                          <>
                            <td>{fmtShare(totalSeries[yi] ?? null)}</td>
                            {showIndSeries ? <td>{fmtShare(indSeries?.[yi] ?? null)}</td> : null}
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="subchart-head detail-subhead">
              <span>主导行业构成 · {year}</span>
              <span className="muted small">占本市工业总产值比重</span>
            </div>
            {topIndustries.length === 0 ? (
              <div className="empty-state small">该年无产值记录</div>
            ) : (
              <ul className="top-list big">
                {topIndustries.map(([h, s], i) => (
                  <li key={h}>
                    <span className="top-rank">{i + 1}</span>
                    <span className="top-name" title={ind4Map.get(h)?.name ?? String(h)}>
                      {ind4Map.get(h)?.name ?? h}
                     </span>
                    <span className="top-bar-track">
                      <span
                        className="top-bar"
                        style={{ width: `${Math.max((s / (topIndustries[0]?.[1] || 1)) * 100, 3)}%` }}
                      />
                    </span>
                    <span className="top-val">{s.toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div className="empty-state">
            点击地图或城市排行中的任一城市，查看其历年份额变化与主导行业构成。
          </div>
        )}
      </section>

      {/* ------------ Compare ------------ */}
      <section className="panel compare-panel" aria-label="多城市对比">
        <div className="panel-head">
          <div>
            <div className="kicker">COMPARISON · 多城市对比</div>
            <h3 className="panel-title">多城市份额对比</h3>
          </div>
          <div className="view-toggle" role="group" aria-label="视图切换">
            <button type="button" className={compareView === 'chart' ? 'active' : ''} onClick={() => setCompareView('chart')}>
              图表
            </button>
            <button type="button" className={compareView === 'table' ? 'active' : ''} onClick={() => setCompareView('table')}>
              表格
            </button>
          </div>
        </div>
        <p className="panel-desc">
          {metric === 'lq'
            ? `比较所选城市在「${indicatorLabel}」上的区位商 LQ 历年走势。`
            : `比较所选城市的${shareLabel}历年走势（最多 4 个城市）。${
                metric === 'change' ? '当前为「份额变化」指标，折线显示份额水平；变化幅度见地图与排行。' : ''
              }`}
        </p>

        <div className="compare-controls">
          <div className="chips">
            {compareCities.map((c) => {
              const cs = compareSeriesData.find((s) => s.cityIdx === c.cityIdx);
              const cv = cs?.values[yearIdx] ?? null;
              return (
                <span className="city-chip" key={c.cityIdx}>
                  <i className="chip-dot" style={{ background: PALETTE.categorical[c.slot] }} />
                  <span>{c.city.name}</span>
                  <span className="chip-val">
                    {compareMetric === 'lq' ? fmtLq(cv) : fmtShare(cv)}
                  </span>
                  <button
                    type="button"
                    aria-label={`移除 ${c.city.name}`}
                    onClick={() => onRemoveCompare(c.cityIdx)}
                  >
                    ×
                  </button>
                </span>
              );
            })}
            {compareCities.length === 0 ? <span className="muted small">尚未选择城市</span> : null}
          </div>
          <div className="city-picker" ref={pickerRef}>
            <button
              type="button"
              className="btn-outline"
              disabled={compareDisabled}
              onClick={() => setPickerOpen((v) => !v)}
              aria-expanded={pickerOpen}
            >
              {compareDisabled ? '已达 4 城上限' : '添加城市 +'}
            </button>
            {pickerOpen && !compareDisabled ? (
              <div className="picker-pop city-pop">
                <div className="picker-search">
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索城市名称 / 省份 / 代码…"
                    aria-label="搜索城市"
                  />
                  <span className="picker-count">{candidates.length}</span>
                </div>
                <ul className="picker-list" role="listbox">
                  {candidates.map((x) => (
                    <li key={x.idx}>
                      <button
                        type="button"
                        role="option"
                        aria-selected="false"
                        className="picker-item"
                        onClick={() => {
                          onAddCompare(x.idx);
                          setQuery('');
                          setPickerOpen(false);
                        }}
                      >
                        <span className="picker-item-name">{x.city.name}</span>
                        <span className="picker-item-parent">{x.city.prov}</span>
                      </button>
                    </li>
                  ))}
                  {candidates.length === 0 ? <li className="picker-empty">没有匹配的城市</li> : null}
                </ul>
              </div>
            ) : null}
          </div>
        </div>

        {compareSeriesData.length === 0 ? (
          <div className="empty-state">添加城市后，可在此叠加对比其历年份额或区位商走势。</div>
        ) : compareView === 'chart' ? (
          <EChart option={compareOption} height={330} ariaLabel="多城市对比折线图" />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>年份</th>
                  {compareSeriesData.map((s) => (
                    <th key={s.cityIdx}>{s.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {years.map((y, yi) => (
                  <tr key={y} className={yi === yearIdx ? 'current' : ''}>
                    <td>{y}</td>
                    {compareSeriesData.map((s) => (
                      <td key={s.cityIdx}>
                        {compareMetric === 'lq' ? fmtLq(s.values[yi]) : fmtShare(s.values[yi])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
