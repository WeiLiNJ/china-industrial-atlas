import { useMemo, useState } from 'react';
import EChart from './EChart';
import { PALETTE } from '../lib/compute';
import { fmtNum, fmtShare } from '../lib/format';

type Props = {
  years: number[];
  zones: string[];
  series: { zone: string; values: (number | null)[] }[];
  yearIdx: number;
  indicatorLabel: string;
  height?: number;
};

export default function ZoneTrend({ years, zones, series, yearIdx, indicatorLabel, height = 320 }: Props) {
  const [view, setView] = useState<'chart' | 'table'>('chart');

  const option = useMemo(() => {
    return {
      animationDuration: 350,
      grid: { left: 46, right: 16, top: 14, bottom: 30 },
      tooltip: {
        trigger: 'axis',
        confine: true,
        className: 'atlas-tooltip',
        backgroundColor: PALETTE.card,
        borderColor: PALETTE.rule,
        borderWidth: 1,
        padding: 0,
        textStyle: { color: PALETTE.ink, fontSize: 12 },
        extraCssText: 'box-shadow: 0 8px 28px rgba(45,35,18,0.18); border-radius: 2px;',
        axisPointer: { type: 'line', lineStyle: { color: '#b9ad99', width: 1 } },
        formatter: (params: any[]) => {
          if (!Array.isArray(params) || params.length === 0) return '';
          const yi = params[0].dataIndex;
          const rows = zones
            .map((z, i) => ({ z, v: series[i]?.values[yi] }))
            .filter((d) => d.v !== null && d.v !== undefined)
            .sort((a, b) => (b.v as number) - (a.v as number));
          return `<div class="tt"><div class="tt-title">${years[yi]} 年 <span>${indicatorLabel}</span></div>${rows
            .map(
              (d) =>
                `<div class="tt-row"><span><i class="tt-swatch" style="background:${
                  PALETTE.zone[d.z]
                }"></i>${d.z}</span><b>${fmtShare(d.v as number)}</b></div>`,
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
        max: 100,
        interval: 25,
        axisLabel: { formatter: '{value}%', color: PALETTE.muted, fontSize: 11 },
        splitLine: { lineStyle: { color: PALETTE.ruleSoft } },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: zones.map((z, i) => ({
        name: z,
        type: 'line',
        stack: 'zones',
        data: series[i]?.values ?? [],
        showSymbol: false,
        symbol: 'circle',
        symbolSize: 6,
        connectNulls: false,
        lineStyle: { color: PALETTE.card, width: 1.6 },
        itemStyle: { color: PALETTE.zone[z] },
        areaStyle: { color: PALETTE.zone[z], opacity: 1 },
        emphasis: { focus: 'series', itemStyle: { borderColor: PALETTE.ink, borderWidth: 1 } },
      })),
    };
  }, [years, zones, series, indicatorLabel]);

  const latest = useMemo(() => {
    return zones.map((z, i) => ({ zone: z, value: series[i]?.values[yearIdx] ?? null }));
  }, [zones, series, yearIdx]);

  return (
    <section className="panel chart-panel" aria-label="区域份额演变">
      <div className="panel-head">
        <div>
          <div className="kicker">REGIONAL SHIFT · 四大经济区</div>
          <h3 className="panel-title">区域份额演变</h3>
        </div>
        <div className="view-toggle" role="group" aria-label="视图切换">
          <button type="button" className={view === 'chart' ? 'active' : ''} onClick={() => setView('chart')}>
            图表
          </button>
          <button type="button" className={view === 'table' ? 'active' : ''} onClick={() => setView('table')}>
            表格
          </button>
        </div>
      </div>
      <p className="panel-desc">
        全国份额在四大经济区之间的分配（每个年份合计 100%）。{indicatorLabel}。
      </p>

      {view === 'chart' ? (
        <>
          <div className="zone-legend">
            {latest.map((d) => (
              <div className="zone-legend-item" key={d.zone}>
                <span className="swatch" style={{ background: PALETTE.zone[d.zone] }} />
                <span className="zl-name">{d.zone}</span>
                <span className="zl-val">{fmtShare(d.value)}</span>
              </div>
            ))}
          </div>
          <EChart option={option} height={height} ariaLabel="四大经济区份额堆叠面积图" />
        </>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>年份</th>
                {zones.map((z) => (
                  <th key={z}>{z}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {years.map((y, yi) => (
                <tr key={y} className={yi === yearIdx ? 'current' : ''}>
                  <td>{y}</td>
                  {zones.map((z, zi) => (
                    <td key={z}>{fmtShare(series[zi]?.values[yi] ?? null)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
