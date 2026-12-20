import { useEffect, useMemo, useRef, useState } from 'react';
import EChart, { echarts } from './EChart';
import type { City, Grid, MapBundle, Meta, Metric } from '../lib/types';
import {
  PALETTE,
  centroidPath,
  colorFor,
  computeFlows,
  legendItems,
  type Scale,
} from '../lib/compute';
import { fmtChange, fmtLq, fmtNum, fmtShare } from '../lib/format';

const MAP_NAME = 'china-cities';
const SEA_NAME = 'south-sea';
let mapRegisteredFor: unknown = null;

type Props = {
  meta: Meta;
  mapGeo: MapBundle | null;
  shareGrid: Grid | null;
  metric: Metric;
  scale: Scale;
  yearIdx: number;
  baseIdx: number;
  values: (number | null)[] | null;
  rankOf: (number | null)[] | null;
  selectedCity: number | null;
  onSelectCity: (cityIdx: number) => void;
  showCentroid: boolean;
  showFlows: boolean;
  onToggleCentroid: () => void;
  onToggleFlows: () => void;
  figureTitle: string;
  legendTitle: string;
  notes: string[];
  loading?: boolean;
};

export default function MapView({
  meta,
  mapGeo,
  shareGrid,
  metric,
  scale,
  yearIdx,
  baseIdx,
  values,
  rankOf,
  selectedCity,
  onSelectCity,
  showCentroid,
  showFlows,
  onToggleCentroid,
  onToggleFlows,
  figureTitle,
  legendTitle,
  notes,
  loading,
}: Props) {
  // Register synchronously before child effects run (ECharts needs the maps at init).
  if (mapGeo && mapRegisteredFor !== mapGeo) {
    echarts.registerMap(MAP_NAME, mapGeo.main as any);
    echarts.registerMap(SEA_NAME, mapGeo.southSea as any);
    mapRegisteredFor = mapGeo;
  }

  /* ---------------- stage size (for positioning the South China Sea inset) ---------------- */
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ w: 1000, h: 670 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setStage((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const southSeaAspect = meta.map?.southSeaAspect ?? 0.785;
  const inset = useMemo(() => {
    const pad = stage.w < 640 ? 8 : 14;
    const h = Math.max(84, Math.min(stage.h * 0.36, 236));
    const w = h * southSeaAspect;
    const cx = stage.w - pad - w / 2;
    const cy = stage.h - pad - h / 2;
    return { pad, w, h, cx, cy, size: Math.max(w, h) };
  }, [stage.w, stage.h, southSeaAspect]);

  const cityIdxByName = useMemo(() => {
    const m = new Map<string, number>();
    meta.cities.forEach((c, i) => m.set(c.name, i));
    return m;
  }, [meta.cities]);

  const centroid = useMemo(
    () => (shareGrid ? centroidPath(shareGrid, meta.cities) : []),
    [shareGrid, meta.cities],
  );

  const flowData = useMemo(() => {
    if (!shareGrid || metric !== 'change') return { flows: [], maxMass: 0 };
    return computeFlows(shareGrid, baseIdx, yearIdx);
  }, [shareGrid, metric, baseIdx, yearIdx]);

  const year = meta.years[yearIdx];
  const baseYear = meta.years[baseIdx];
  const allNull = values ? values.every((v) => v === null) : false;

  const option = useMemo(() => {
    if (!mapGeo || !values) return {};
    const features = mapGeo.main.features as any[];
    const regions = features.map((f) => {
      const p = f.properties;
      const idx = cityIdxByName.get(p.name);
      const hasData = p.hasData && idx !== undefined;
      const v = hasData ? values[idx!] : null;
      const color = hasData ? colorFor(scale, v) : PALETTE.noData;
      const isSel = hasData && idx === selectedCity;
      return {
        name: p.name,
        itemStyle: {
          areaColor: color,
          borderColor: isSel ? PALETTE.ink : PALETTE.card,
          borderWidth: isSel ? 1.6 : 0.55,
        },
        emphasis: {
          itemStyle: {
            areaColor: color,
            borderColor: PALETTE.ink,
            borderWidth: 1.4,
          },
          label: { show: false },
        },
      };
    });

    const series: any[] = [];

    // --- province boundaries (dissolved from city polygons, projected coords) ---
    if (mapGeo.provinces?.rings?.length) {
      series.push({
        name: '省界',
        type: 'lines',
        coordinateSystem: 'geo',
        geoIndex: 0,
        silent: true,
        zlevel: 1,
        polyline: true,
        lineStyle: { color: '#5f5648', width: 1.05, opacity: 0.78 },
        data: mapGeo.provinces.rings.map((ring) => ({ coords: ring })),
      });
    }

    // --- centroid trajectory ---
    if (showCentroid && centroid.some((c) => c !== null)) {
      const pts = centroid
        .map((c, i) => (c ? { x: c.x, y: c.y, year: meta.years[i], yi: i } : null))
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (pts.length > 0) {
        series.push({
          name: '重心轨迹',
          type: 'lines',
          coordinateSystem: 'geo',
          geoIndex: 0,
          polyline: true,
          silent: true,
          zlevel: 2,
          lineStyle: { color: '#2b2620', width: 1.7, opacity: 0.9 },
          data: [{ coords: pts.map((p) => [p.x, p.y]) }],
        });
        const curC = centroid[yearIdx];
        const firstPt = pts[0];
        const farEnough =
          !!curC &&
          !!firstPt &&
          Math.abs(firstPt.x - curC.x) + Math.abs(firstPt.y - curC.y) > 80000;
        series.push({
          name: '重心轨迹',
          type: 'scatter',
          coordinateSystem: 'geo',
          geoIndex: 0,
          silent: true,
          zlevel: 2,
          symbolSize: 5,
          itemStyle: { color: '#2b2620', borderColor: PALETTE.card, borderWidth: 1 },
          data: pts.map((p, k) => ({
            value: [p.x, p.y],
            label:
              k === 0 && farEnough
                ? {
                    show: true,
                    formatter: `${p.year}`,
                    position: 'left',
                    color: PALETTE.inkSoft,
                    fontSize: 10,
                    fontFamily: 'Georgia, serif',
                    distance: 6,
                  }
                : { show: false },
          })),
        });
      }
      const cur = centroid[yearIdx];
      if (cur) {
        series.push({
          name: '重心',
          type: 'effectScatter',
          coordinateSystem: 'geo',
          geoIndex: 0,
          silent: true,
          zlevel: 2,
          symbolSize: 9,
          rippleEffect: { brushType: 'stroke', scale: 3.2, period: 4 },
          itemStyle: { color: PALETTE.ink, borderColor: PALETTE.card, borderWidth: 1 },
          data: [
            {
              value: [cur.x, cur.y],
              label: {
                show: true,
                formatter: `${year} 重心`,
                position: 'right',
                color: PALETTE.ink,
                fontSize: 11,
                fontWeight: 600,
                backgroundColor: 'rgba(251,248,241,0.82)',
                padding: [2, 4],
                borderRadius: 2,
              },
            },
          ],
        });
      }
    }

    // --- schematic flows ---
    if (metric === 'change' && showFlows && flowData.flows.length > 0) {
      const maxM = flowData.maxMass || 1;
      series.push({
        name: '转移流向',
        type: 'lines',
        coordinateSystem: 'geo',
        geoIndex: 0,
        zlevel: 3,
        symbol: ['none', 'arrow'],
        symbolSize: 7,
        effect: { show: false },
        lineStyle: { curveness: 0.22, opacity: 0.7 },
        data: flowData.flows.map((f) => {
          const a = meta.cities[f.from];
          const b = meta.cities[f.to];
          const rel = f.mass / maxM;
          return {
            coords: [
              [a.x, a.y],
              [b.x, b.y],
            ],
            lineStyle: {
              color: '#3a332b',
              width: 0.9 + rel * 4.2,
              opacity: 0.35 + rel * 0.45,
            },
            flow: { from: a.name, to: b.name, mass: f.mass },
          };
        }),
      });
    }

    const fmtVal = (v: number | null | undefined) => {
      if (metric === 'share') return fmtShare(v);
      if (metric === 'lq') return fmtLq(v);
      return fmtChange(v);
    };

    const tooltipFormatter = (p: any) => {
      if (p.seriesType === 'lines') {
        const fl = p.data?.flow;
        if (!fl) return '';
        return `<div class="tt"><div class="tt-title">${fl.from} <span class="tt-arrow">→</span> ${fl.to}</div>
          <div class="tt-row"><span>示意转移量</span><b>${fmtNum(fl.mass)} 个百分点</b></div>
          <div class="tt-note">按份额增减配对构造，仅作方向示意</div></div>`;
      }
      if (p.seriesType === 'scatter' || p.seriesType === 'effectScatter') return '';
      const nm = (p.name ?? '') as string;
      const idx = cityIdxByName.get(nm);
      if (idx === undefined) {
        const feat = features.find((f) => f.properties.name === nm);
        if (!feat) return '';
        const isNoDataRegion = feat.properties.hasData === false;
        return `<div class="tt"><div class="tt-title">${nm}</div>
          <div class="tt-note">${
            isNoDataRegion && ['台湾省', '香港特别行政区', '澳门特别行政区'].includes(nm)
              ? '未纳入样本范围'
              : '无数据（该单元不在 336 个样本城市中）'
          }</div></div>`;
      }
      const c: City = meta.cities[idx];
      const v = values[idx];
      const rank = rankOf ? rankOf[idx] : null;
      const totV = shareGrid ? shareGrid[yearIdx]?.[idx] ?? null : null;
      const extra =
        metric === 'lq'
          ? `<div class="tt-row"><span>总产值占全国</span><b>${fmtShare(totV)}</b></div>`
          : metric === 'change'
          ? `<div class="tt-row"><span>${year} 份额</span><b>${fmtShare(shareGrid?.[yearIdx]?.[idx] ?? null)}</b></div>
             <div class="tt-row"><span>${baseYear} 份额</span><b>${fmtShare(shareGrid?.[baseIdx]?.[idx] ?? null)}</b></div>`
          : `<div class="tt-row"><span>${year} 全国排名</span><b>${rank ? '第 ' + rank + ' 位' : '—'}</b></div>`;
      return `<div class="tt">
        <div class="tt-title">${c.name} <span>${c.prov} · ${c.zone}</span></div>
        <div class="tt-row tt-main"><span></span><b>${fmtVal(v)}</b></div>
        ${extra}
        <div class="tt-note">点击查看城市档案</div>
      </div>`;
    };

    return {
      animation: false,
      geo: [
        {
          map: MAP_NAME,
          roam: true,
          aspectScale: 1,
          zoom: 1.0,
          scaleLimit: { min: 0.85, max: 24 },
          itemStyle: {
            areaColor: PALETTE.noData,
            borderColor: PALETTE.card,
            borderWidth: 0.55,
          },
          regions,
          emphasis: { label: { show: false } },
          select: { disabled: true },
          tooltip: { show: true, formatter: tooltipFormatter },
        },
        {
          map: SEA_NAME,
          roam: false,
          silent: true,
          aspectScale: 1,
          layoutCenter: [inset.cx, inset.cy],
          layoutSize: inset.size,
          itemStyle: {
            areaColor: '#ebe5d8',
            borderColor: '#fbf8f1',
            borderWidth: 0.4,
          },
          regions: [
            {
              name: '南海诸岛',
              itemStyle: { areaColor: '#3a332b', borderColor: '#3a332b', borderWidth: 1.2 },
            },
            {
              name: '三沙市',
              itemStyle: { areaColor: '#6f665a', borderColor: '#6f665a', borderWidth: 0.5 },
            },
          ],
          emphasis: { disabled: true },
          select: { disabled: true },
        },
      ],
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
        formatter: tooltipFormatter,
      },
      series,
    };
  }, [
    mapGeo,
    values,
    scale,
    selectedCity,
    showCentroid,
    showFlows,
    centroid,
    flowData,
    metric,
    year,
    baseYear,
    yearIdx,
    baseIdx,
    shareGrid,
    rankOf,
    meta.cities,
    meta.years,
    cityIdxByName,
    inset,
  ]);

  const events = useMemo(
    () => ({
      click: (p: any) => {
        if ((p.componentType === 'geo' || p.seriesType === 'map') && p.name) {
          const idx = cityIdxByName.get(p.name);
          if (idx !== undefined) onSelectCity(idx);
        }
      },
    }),
    [cityIdxByName, onSelectCity],
  );

  const legend = useMemo(() => legendItems(scale), [scale]);

  return (
    <div className="map-card">
      <div className="map-head">
        <div>
          <div className="kicker">MAP · 地级市层面</div>
          <h2 className="map-title">{year} 年中国产业空间格局</h2>
        </div>
        <div className="map-toggles">
          <button
            type="button"
            className={`toggle ${showCentroid ? 'on' : ''}`}
            onClick={onToggleCentroid}
            aria-pressed={showCentroid}
          >
            <span className="toggle-dot" /> 产业重心轨迹
          </button>
          <button
            type="button"
            className={`toggle ${showFlows && metric === 'change' ? 'on' : ''}`}
            onClick={onToggleFlows}
            aria-pressed={showFlows}
            disabled={metric !== 'change'}
            title={metric === 'change' ? '显示份额增减配对箭头' : '切换到「份额变化」指标后可用'}
          >
            <span className="toggle-dot" /> 转移流向
          </button>
        </div>
      </div>

      <div className="map-stage" ref={stageRef}>
        <div className="map-year-badge" aria-hidden="true">
          <div className="map-year-value">{year}</div>
          <div className="map-year-label">
            {metric === 'change' ? `对比基期 ${baseYear}` : '年份'}
          </div>
        </div>

        {loading ? (
          <div className="map-loading">
            <div className="spinner" />
            正在载入数据…
          </div>
        ) : null}
        {!loading && !mapGeo ? <div className="map-loading">正在载入地图…</div> : null}
        {!loading && mapGeo && values && allNull ? (
          <div className="map-empty-note">
            {year} 年该行业全国产值为 0（原数据未报告），本年份额无数据
          </div>
        ) : null}

        {mapGeo && values ? (
          <EChart option={option} height="100%" className="map-chart" onEvents={events} ariaLabel={figureTitle} />
        ) : null}

        {mapGeo ? (
          <div
            className="south-sea-frame"
            aria-hidden="true"
            style={{
              width: inset.w,
              height: inset.h,
              right: inset.pad,
              bottom: inset.pad,
            }}
          >
            <span>南海诸岛</span>
          </div>
        ) : null}

        <div className="map-hint">滚轮缩放 · 拖拽平移 · 点击城市查看档案</div>
      </div>

      <div className="map-legend" aria-label="图例">
        <div className="legend-title">{legendTitle}</div>
        <ul className="legend-list">
          {legend.map((it) => (
            <li key={it.label}>
              <span className="swatch" style={{ background: it.color }} />
              <span>{it.label}</span>
            </li>
          ))}
        </ul>
        {metric === 'change' ? (
          <div className="legend-note">红色 = 份额上升，蓝色 = 份额下降</div>
        ) : null}
      </div>

      <div className="figure-caption">
        <span className="fig-label">图 1</span>
        <span>{figureTitle}</span>
      </div>
      {notes.length > 0 ? (
        <div className="map-notes">
          {notes.map((n, i) => (
            <span key={i}>{n}</span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
