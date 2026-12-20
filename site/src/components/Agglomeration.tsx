import { useMemo, useState } from 'react';
import EChart from './EChart';
import type { Grid, Ind2, Ind4, Level, Meta } from '../lib/types';
import { PALETTE, agglomerationSeries, hhiOfRow } from '../lib/compute';
import { fmtNum, fmtShare } from '../lib/format';

type Props = {
  meta: Meta;
  years: number[];
  shareGrid: Grid | null;
  yearIdx: number;
  level: Level;
  ind2Code: number;
  hylb: number;
  ind2All: Record<string, Grid> | null;
  onPickInd2: (code: number) => void;
  indicatorLabel: string;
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

export default function Agglomeration({
  meta,
  years,
  shareGrid,
  yearIdx,
  level,
  ind2Code,
  hylb,
  ind2All,
  onPickInd2,
  indicatorLabel,
}: Props) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [rankView, setRankView] = useState<'chart' | 'table'>('chart');

  const series = useMemo(() => (shareGrid ? agglomerationSeries(shareGrid) : []), [shareGrid]);
  const cur = series[yearIdx];

  const crOption = useMemo(() => {
    const make = (key: 'cr4' | 'cr8', name: string, color: string) => ({
      name,
      type: 'line',
      data: series.map((r) => r[key]),
      showSymbol: true,
      symbol: 'circle',
      symbolSize: 5,
      connectNulls: false,
      lineStyle: { width: 2, color },
      itemStyle: { color, borderColor: PALETTE.card, borderWidth: 1 },
      emphasis: { focus: 'series' },
    });
    return {
      animationDuration: 300,
      grid: { left: 44, right: 20, top: 12, bottom: 28 },
      tooltip: {
        ...TT_STYLE,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: '#b9ad99', width: 1 } },
        formatter: (params: any[]) => {
          const yi = params[0]?.dataIndex;
          const r = series[yi];
          if (!r) return '';
          return `<div class="tt"><div class="tt-title">${years[yi]} 年 <span>${indicatorLabel}</span></div>
            <div class="tt-row"><span><i class="tt-swatch" style="background:${PALETTE.categorical[0]}"></i>CR4（前 4 位城市）</span><b>${fmtShare(r.cr4)}</b></div>
            <div class="tt-row"><span><i class="tt-swatch" style="background:${PALETTE.categorical[2]}"></i>CR8（前 8 位城市）</span><b>${fmtShare(r.cr8)}</b></div>
            <div class="tt-row"><span>HHI</span><b>${r.hhi === null ? '—' : fmtNum(r.hhi)}</b></div></div>`;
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
      series: [make('cr4', 'CR4', PALETTE.categorical[0]), make('cr8', 'CR8', PALETTE.categorical[2])],
    };
  }, [series, years, indicatorLabel]);

  const hhiOption = useMemo(() => {
    return {
      animationDuration: 300,
      grid: { left: 54, right: 22, top: 12, bottom: 28 },
      tooltip: {
        ...TT_STYLE,
        trigger: 'axis',
        axisPointer: { type: 'line', lineStyle: { color: '#b9ad99', width: 1 } },
        formatter: (params: any[]) => {
          const yi = params[0]?.dataIndex;
          const r = series[yi];
          if (!r) return '';
          return `<div class="tt"><div class="tt-title">${years[yi]} 年 <span>${indicatorLabel}</span></div>
            <div class="tt-row tt-main"><span>HHI 集中度指数</span><b>${r.hhi === null ? '—' : fmtNum(r.hhi)}</b></div>
            <div class="tt-note">0–10000，越大表示越集中于少数城市</div></div>`;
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
        axisLabel: { color: PALETTE.muted, fontSize: 11 },
        splitLine: { lineStyle: { color: PALETTE.ruleSoft } },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          name: 'HHI',
          type: 'line',
          data: series.map((r) => r.hhi),
          showSymbol: true,
          symbol: 'circle',
          symbolSize: 5,
          connectNulls: false,
          lineStyle: { width: 2, color: PALETTE.categorical[0] },
          itemStyle: { color: PALETTE.categorical[0], borderColor: PALETTE.card, borderWidth: 1 },
          areaStyle: { color: PALETTE.categorical[0], opacity: 0.06 },
        },
      ],
    };
  }, [series, years, indicatorLabel]);

  // 2-digit industry HHI ranking for current year
  const parentInd = useMemo(() => {
    if (level === 'ind4') {
      const d = meta.inds4.find((x) => x.code === hylb);
      return d ? d.ind : null;
    }
    if (level === 'ind2') return ind2Code;
    return null;
  }, [level, hylb, ind2Code, meta.inds4]);

  const hhiRanking = useMemo(() => {
    if (!ind2All) return [];
    const items = meta.inds2
      .map((d: Ind2) => ({
        code: d.code,
        name: d.name,
        hhi: hhiOfRow(ind2All[String(d.code)]?.[yearIdx]),
      }))
      .filter((d) => d.hhi !== null) as { code: number; name: string; hhi: number }[];
    items.sort((a, b) => b.hhi - a.hhi);
    return items;
  }, [ind2All, meta.inds2, yearIdx]);

  const rankOption = useMemo(() => {
    if (hhiRanking.length === 0) return {};
    const ordered = hhiRanking.slice().reverse();
    const maxH = Math.max(...hhiRanking.map((d) => d.hhi), 1);
    const topCodes = new Set(hhiRanking.slice(0, 3).map((d) => d.code));
    return {
      animationDuration: 300,
      grid: { left: 160, right: 56, top: 6, bottom: 24 },
      tooltip: {
        ...TT_STYLE,
        trigger: 'item',
        formatter: (p: any) => {
          const d = hhiRanking[p.dataIndex];
          if (!d) return '';
          return `<div class="tt"><div class="tt-title">${d.name} <span>${years[yearIdx]} 年</span></div>
            <div class="tt-row tt-main"><span>HHI</span><b>${fmtNum(d.hhi)}</b></div>
            <div class="tt-note">点击切换至该二位数行业</div></div>`;
        },
      },
      xAxis: {
        type: 'value',
        min: 0,
        max: maxH * 1.08,
        axisLabel: { color: PALETTE.muted, fontSize: 10 },
        splitLine: { lineStyle: { color: PALETTE.ruleSoft } },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'category',
        data: ordered.map((d) => d.name),
        axisLine: { lineStyle: { color: PALETTE.rule } },
        axisTick: { show: false },
        axisLabel: {
          color: PALETTE.inkSoft,
          fontSize: 11,
          width: 148,
          overflow: 'truncate',
        },
      },
      series: [
        {
          type: 'bar',
          barWidth: 12,
          cursor: 'pointer',
          data: ordered.map((d) => {
            const sel = d.code === parentInd;
            return {
              value: d.hhi,
              itemStyle: {
                color: sel ? PALETTE.categorical[0] : '#cdbfa9',
                borderRadius: [0, 4, 4, 0],
              },
              label: {
                show: sel || topCodes.has(d.code),
                position: 'right',
                formatter: () => fmtNum(d.hhi),
                color: PALETTE.inkSoft,
                fontSize: 10,
                fontFamily: 'Georgia, "Times New Roman", serif',
              },
            };
          }),
        },
      ],
    };
  }, [hhiRanking, parentInd, years, yearIdx]);

  const rankEvents = useMemo(
    () => ({
      click: (p: any) => {
        if (p.componentType === 'series' && typeof p.dataIndex === 'number') {
          const d = hhiRanking[p.dataIndex];
          if (d) onPickInd2(d.code);
        }
      },
    }),
    [hhiRanking, onPickInd2],
  );

  return (
    <div className="agg-wrap">
      <section className="panel agglom-panel" aria-label="产业集聚度">
        <div className="panel-head">
          <div>
            <div className="kicker">AGGLOMERATION · 产业集聚</div>
            <h3 className="panel-title">集聚度指标</h3>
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
          衡量 {indicatorLabel} 在全国城市间的集中程度：CR4 / CR8 为份额最高的 4 / 8 个城市所占比重之和；
          HHI（赫芬达尔指数）为各城市份额（%）的平方和，取值 0–10000，越大越集中。
        </p>

        <div className="stat-tiles">
          <div className="stat-tile">
            <div className="st-label">CR4 · 前 4 位城市</div>
            <div className="st-value">{fmtShare(cur?.cr4 ?? null)}</div>
            <div className="st-sub">{years[yearIdx]} 年</div>
          </div>
          <div className="stat-tile">
            <div className="st-label">CR8 · 前 8 位城市</div>
            <div className="st-value">{fmtShare(cur?.cr8 ?? null)}</div>
            <div className="st-sub">{years[yearIdx]} 年</div>
          </div>
          <div className="stat-tile">
            <div className="st-label">HHI 集中度指数</div>
            <div className="st-value">{cur?.hhi === null || cur?.hhi === undefined ? '—' : fmtNum(cur.hhi)}</div>
            <div className="st-sub">{years[yearIdx]} 年</div>
          </div>
        </div>

        {view === 'chart' ? (
          <div className="agg-grid">
            <div className="subchart">
              <div className="subchart-head">
                <span>CR4 / CR8</span>
                <span className="inline-legend small">
                  <span><i className="swatch" style={{ background: PALETTE.categorical[0] }} />CR4</span>
                  <span><i className="swatch" style={{ background: PALETTE.categorical[2] }} />CR8</span>
                </span>
              </div>
              <EChart option={crOption} height={260} ariaLabel="CR4 与 CR8 历年变化折线图" />
            </div>
            <div className="subchart">
              <div className="subchart-head">
                <span>HHI 指数</span>
                <span className="muted small">0–10000</span>
              </div>
              <EChart option={hhiOption} height={260} ariaLabel="HHI 历年变化折线图" />
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>年份</th>
                  <th>CR4</th>
                  <th>CR8</th>
                  <th>HHI</th>
                </tr>
              </thead>
              <tbody>
                {series.map((r, yi) => (
                  <tr key={years[yi]} className={yi === yearIdx ? 'current' : ''}>
                    <td>{years[yi]}</td>
                    <td>{fmtShare(r.cr4)}</td>
                    <td>{fmtShare(r.cr8)}</td>
                    <td>{r.hhi === null ? '—' : fmtNum(r.hhi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel agg-rank-panel" aria-label="二位数行业集中度">
        <div className="panel-head">
          <div>
            <div className="kicker">CONCENTRATION BY INDUSTRY</div>
            <h3 className="panel-title">二位数行业集中度排行</h3>
          </div>
          <div className="view-toggle" role="group" aria-label="视图切换">
            <button type="button" className={rankView === 'chart' ? 'active' : ''} onClick={() => setRankView('chart')}>
              图表
            </button>
            <button type="button" className={rankView === 'table' ? 'active' : ''} onClick={() => setRankView('table')}>
              表格
            </button>
          </div>
        </div>
        <p className="panel-desc">
          {years[yearIdx]} 年 28 个二位数行业的 HHI 集中度排序。柱形可点击，直接切换至对应行业；当前所选行业以深色标出。
        </p>
        {rankView === 'chart' ? (
          hhiRanking.length === 0 ? (
            <div className="empty-state">暂无数据</div>
          ) : (
            <EChart
              option={rankOption}
              height={600}
              className="clickable-chart"
              onEvents={rankEvents}
              ariaLabel="二位数行业 HHI 集中度排行条形图"
            />
          )
        ) : (
          <div className="table-wrap tall">
            <table className="data-table">
              <thead>
                <tr>
                  <th>排名</th>
                  <th>二位数行业</th>
                  <th>HHI（{years[yearIdx]}）</th>
                </tr>
              </thead>
              <tbody>
                {hhiRanking.map((d, i) => (
                  <tr key={d.code} className={d.code === parentInd ? 'current' : ''}>
                    <td>{i + 1}</td>
                    <td>
                      <button type="button" className="link-btn" onClick={() => onPickInd2(d.code)}>
                        {d.code}　{d.name}
                      </button>
                    </td>
                    <td>{fmtNum(d.hhi)}</td>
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
