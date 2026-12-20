import { useMemo, useState } from 'react';
import EChart from './EChart';
import { PALETTE, type ProvChange } from '../lib/compute';
import { fmtChange, fmtNum, fmtShare } from '../lib/format';

type Props = {
  changes: ProvChange[];
  baseYear: number;
  year: number;
  indicatorLabel: string;
};

export default function ProvinceShift({ changes, baseYear, year, indicatorLabel }: Props) {
  const [view, setView] = useState<'chart' | 'table'>('chart');

  const rows = useMemo(() => {
    const gains = changes.filter((d) => d.delta > 0).sort((a, b) => b.delta - a.delta).slice(0, 8);
    const losses = changes.filter((d) => d.delta < 0).sort((a, b) => a.delta - b.delta).slice(0, 8);
    return [...gains, ...losses];
  }, [changes]);

  const option = useMemo(() => {
    if (rows.length === 0) return {};
    const ordered = rows.slice().reverse(); // ECharts category axis draws first item at bottom
    const maxAbs = Math.max(...rows.map((d) => Math.abs(d.delta)), 1e-9);
    const lim = maxAbs * 1.35;
    const niceLim = lim < 0.01 ? 0.01 : Number(lim.toPrecision(2));
    return {
      animationDuration: 350,
      grid: { left: 74, right: 44, top: 8, bottom: 26 },
      tooltip: {
        trigger: 'item',
        confine: true,
        className: 'atlas-tooltip',
        backgroundColor: PALETTE.card,
        borderColor: PALETTE.rule,
        borderWidth: 1,
        padding: 0,
        textStyle: { color: PALETTE.ink, fontSize: 12 },
        extraCssText: 'box-shadow: 0 8px 28px rgba(45,35,18,0.18); border-radius: 2px;',
        formatter: (p: any) => {
          const d = rows[p.dataIndex];
          if (!d) return '';
          return `<div class="tt"><div class="tt-title">${d.prov} <span>${indicatorLabel}</span></div>
            <div class="tt-row"><span>${baseYear} 年份额</span><b>${fmtShare(d.base)}</b></div>
            <div class="tt-row"><span>${year} 年份额</span><b>${fmtShare(d.cur)}</b></div>
            <div class="tt-row tt-main"><span>份额变化</span><b>${fmtChange(d.delta)}</b></div></div>`;
        },
      },
      xAxis: {
        type: 'value',
        min: -niceLim,
        max: niceLim,
        axisLabel: { color: PALETTE.muted, fontSize: 10, formatter: (v: number) => `${v > 0 ? '+' : ''}${fmtNum(v)}` },
        splitLine: { lineStyle: { color: PALETTE.ruleSoft } },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'category',
        data: ordered.map((d) => d.prov),
        axisLine: { lineStyle: { color: PALETTE.rule } },
        axisTick: { show: false },
        axisLabel: { color: PALETTE.inkSoft, fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          barWidth: 12,
          data: ordered.map((d) => ({
            value: d.delta,
            itemStyle: {
              color: d.delta >= 0 ? PALETTE.div.gain2 : PALETTE.div.loss2,
              borderRadius: d.delta >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4],
            },
            label: {
              position: d.delta >= 0 ? 'right' : 'left',
              formatter: () => fmtChange(d.delta, false),
              color: PALETTE.inkSoft,
              fontSize: 10,
              fontFamily: 'Georgia, "Times New Roman", serif',
            },
          })),
          label: { show: true },
          emphasis: { itemStyle: { opacity: 0.85 } },
        },
      ],
    };
  }, [rows, baseYear, year, indicatorLabel]);

  return (
    <section className="panel chart-panel" aria-label="省份份额变化">
      <div className="panel-head">
        <div>
          <div className="kicker">PROVINCIAL SHIFT · 省份</div>
          <h3 className="panel-title">省份份额变化</h3>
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
        {baseYear} 年 → {year} 年各省份份额变化（百分点），显示增幅最大的 8 个省份与降幅最大的 8 个省份。
      </p>

      {rows.length === 0 ? (
        <div className="empty-state">该指标在所选两个年份之间没有份额变化。</div>
      ) : view === 'chart' ? (
        <>
          <div className="inline-legend">
            <span><i className="swatch" style={{ background: PALETTE.div.gain2 }} />份额上升</span>
            <span><i className="swatch" style={{ background: PALETTE.div.loss2 }} />份额下降</span>
          </div>
          <EChart option={option} height={Math.max(280, rows.length * 26 + 44)} ariaLabel="省份份额变化条形图" />
        </>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>省份</th>
                <th>{baseYear} 年</th>
                <th>{year} 年</th>
                <th>变化（百分点）</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.prov}>
                  <td>{d.prov}</td>
                  <td>{fmtShare(d.base)}</td>
                  <td>{fmtShare(d.cur)}</td>
                  <td className={d.delta >= 0 ? 'up' : 'down'}>{fmtChange(d.delta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
