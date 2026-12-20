import { useEffect, useMemo, useRef, useState } from 'react';
import EChart, { echarts } from './EChart';
import type { MapBundle, Meta } from '../lib/types';
import { NET_NC, NET_NI, industryLabel, type NetworkMeta } from '../lib/network';
import { PALETTE } from '../lib/compute';

const MAP_NAME = 'china-cities';
const SEA_NAME = 'south-sea';

const BLUE_ZERO = '#eef1f5';
const BLUE_BINS = ['#d3e2f2', '#a8c8e6', '#77a4d3', '#4a7fb8', '#27598f'];
const TEAL_BINS = ['#cfeade', '#a3d7c1', '#6fbba0', '#3f9378', '#1e6a55'];
const C_NO_DATA = '#e7e2d8';

type Props = {
  mapGeo: MapBundle | null;
  atlasMeta: Meta;
  netMeta: NetworkMeta;
  oldYearIdx: number;
  cxCity: Float32Array | null;
  metric: 'count' | 'cx';
  onMetric: (m: 'count' | 'cx') => void;
  oldCityIdx: number;
  onPickOldCity: (oldIdx: number) => void;
};

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const p = (sorted.length - 1) * q;
  const lo = Math.floor(p);
  const hi = Math.ceil(p);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo);
}

function pickColors(ramp: string[], n: number): string[] {
  if (n >= ramp.length) return ramp.slice(0, n);
  if (n <= 1) return [ramp[ramp.length - 1]];
  return Array.from({ length: n }, (_, i) => ramp[Math.round((i * (ramp.length - 1)) / (n - 1))]);
}

function fmtCx(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v >= 10 ? v.toFixed(1) : v.toFixed(2);
}

type Layer = {
  fill: string[]; // per old city index
  legend: { color: string; label: string }[];
  caption: string;
};

function buildLayer(
  netMeta: NetworkMeta,
  yi: number,
  metric: 'count' | 'cx',
  cxCity: Float32Array | null,
): Layer {
  const year = netMeta.years[yi];
  if (metric === 'cx' && cxCity) {
    const vals: number[] = [];
    for (let ci = 0; ci < NET_NC; ci++) vals.push(cxCity[yi * NET_NC + ci] * netMeta.cxCityScale);
    const sorted = vals.slice().sort((a, b) => a - b);
    const ts: number[] = [];
    [0.2, 0.4, 0.6, 0.8].forEach((q) => {
      const v = quantileSorted(sorted, q);
      if (!ts.length || v > ts[ts.length - 1]) ts.push(v);
    });
    const colors = pickColors(TEAL_BINS, ts.length + 1);
    const fill = vals.map((v) => {
      let k = 0;
      while (k < ts.length && v > ts[k]) k++;
      return colors[Math.min(k, colors.length - 1)];
    });
    const legend: { color: string; label: string }[] = [];
    let lo: number | null = null;
    ts.forEach((t, k) => {
      legend.push({
        color: colors[k],
        label: lo === null ? `≤ ${fmtCx(t)}` : `${fmtCx(lo)}–${fmtCx(t)}`,
      });
      lo = t;
    });
    legend.push({ color: colors[colors.length - 1], label: `> ${fmtCx(lo)}` });
    legend.push({ color: C_NO_DATA, label: '无数据' });
    return { fill, legend, caption: `${year} 年各城市经济复杂度 fzc（×1000，五分位分级）` };
  }
  // dominant industry count
  const counts = netMeta.domCnt[yi];
  const vals = counts.filter((v) => v > 0).slice().sort((a, b) => a - b);
  const ts: number[] = [];
  [0.2, 0.4, 0.6, 0.8].forEach((q) => {
    const v = quantileSorted(vals, q);
    if (!ts.length || v > ts[ts.length - 1]) ts.push(v);
  });
  // keep integer thresholds distinct (labels are integer counts)
  const uniq: number[] = [];
  for (const t of ts) {
    const r = Math.round(t);
    if (!uniq.length || r > uniq[uniq.length - 1]) uniq.push(r);
  }
  const colors = pickColors(BLUE_BINS, uniq.length + 1);
  const fill = counts.map((v) => {
    if (!v) return BLUE_ZERO;
    let k = 0;
    while (k < uniq.length && v > uniq[k]) k++;
    return colors[Math.min(k, colors.length - 1)];
  });
  const legend: { color: string; label: string }[] = [{ color: BLUE_ZERO, label: '0' }];
  let lo = 1;
  uniq.forEach((hi, k) => {
    legend.push({ color: colors[k], label: lo === hi ? `${lo}` : `${lo}–${hi}` });
    lo = hi + 1;
  });
  legend.push({ color: colors[colors.length - 1], label: `${lo}+` });
  legend.push({ color: C_NO_DATA, label: '无数据' });
  return {
    fill,
    legend,
    caption: `${year} 年各城市主导产业数量（RCA ≥ 1 的四位码产业个数）`,
  };
}

export default function NetworkMap({
  mapGeo,
  atlasMeta,
  netMeta,
  oldYearIdx,
  cxCity,
  metric,
  onMetric,
  oldCityIdx,
  onPickOldCity,
}: Props) {
  if (mapGeo) {
    if (!echarts.getMap(MAP_NAME)) echarts.registerMap(MAP_NAME, mapGeo.main as any);
    if (!echarts.getMap(SEA_NAME)) echarts.registerMap(SEA_NAME, mapGeo.southSea as any);
  }

  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState({ w: 580, h: 540 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) setStage((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const southSeaAspect = atlasMeta.map?.southSeaAspect ?? 0.785;
  const inset = useMemo(() => {
    const pad = stage.w < 640 ? 8 : 12;
    const h = Math.max(76, Math.min(stage.h * 0.34, 170));
    const w = h * southSeaAspect;
    return { pad, w, h, cx: stage.w - pad - w / 2, cy: stage.h - pad - h / 2, size: Math.max(w, h) };
  }, [stage.w, stage.h, southSeaAspect]);

  const labels = useMemo(
    () => netMeta.industries.map((_, i) => industryLabel(netMeta, i)),
    [netMeta],
  );
  const oldIdxByName = useMemo(() => {
    const m = new Map<string, number>();
    netMeta.cities.forEach((c, i) => m.set(c[1], i));
    return m;
  }, [netMeta]);
  const codeToIndIdx = useMemo(() => {
    const m = new Map<string, number>();
    netMeta.industries.forEach((r, i) => m.set(r[0], i));
    return m;
  }, [netMeta]);

  const layer = useMemo(
    () => buildLayer(netMeta, oldYearIdx, metric, cxCity),
    [netMeta, oldYearIdx, metric, cxCity],
  );

  const option = useMemo(() => {
    if (!mapGeo) return {};
    const features = mapGeo.main.features as any[];
    const regions = features.map((f) => {
      const nm = f.properties.name as string;
      const oi = oldIdxByName.get(nm);
      const has = oi !== undefined && f.properties.hasData;
      const color = has ? layer.fill[oi!] : C_NO_DATA;
      const isSel = has && oi === oldCityIdx;
      return {
        name: nm,
        itemStyle: {
          areaColor: color,
          borderColor: isSel ? PALETTE.ink : PALETTE.card,
          borderWidth: isSel ? 1.6 : 0.55,
        },
        emphasis: {
          itemStyle: { areaColor: color, borderColor: PALETTE.ink, borderWidth: 1.4 },
          label: { show: false },
        },
      };
    });

    const series: any[] = [];
    if (mapGeo.provinces?.rings?.length) {
      series.push({
        name: '省界',
        type: 'lines',
        coordinateSystem: 'geo',
        geoIndex: 0,
        silent: true,
        zlevel: 1,
        polyline: true,
        lineStyle: { color: '#5f5648', width: 1.0, opacity: 0.72 },
        data: mapGeo.provinces.rings.map((ring) => ({ coords: ring })),
      });
    }

    const tooltipFormatter = (p: any) => {
      const nm = (p.name ?? '') as string;
      const oi = oldIdxByName.get(nm);
      if (oi === undefined) {
        return `<div class="tt"><div class="tt-title">${nm}</div><div class="tt-note">无数据（未纳入 336 个样本城市）</div></div>`;
      }
      const c = netMeta.cities[oi];
      const n = netMeta.domCnt[oldYearIdx][oi];
      const topCode = netMeta.topCode[oldYearIdx][oi];
      const ti = topCode ? codeToIndIdx.get(topCode) : undefined;
      const topLabel = ti !== undefined ? labels[ti] : topCode || '—';
      const cxv = cxCity ? cxCity[oldYearIdx * NET_NC + oi] * netMeta.cxCityScale : null;
      return `<div class="tt">
        <div class="tt-title">${c[1]} <span>${c[2]} · ${c[3]}</span></div>
        <div class="tt-row tt-main"><span>主导产业</span><b>${n} 个</b></div>
        <div class="tt-row"><span>最强产业</span><b>${topLabel}</b></div>
        <div class="tt-row"><span>经济复杂度 ×10³</span><b>${fmtCx(cxv)}</b></div>
        <div class="tt-note">点击查看该城市的产业关联网络</div>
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
          itemStyle: { areaColor: C_NO_DATA, borderColor: PALETTE.card, borderWidth: 0.55 },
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
          itemStyle: { areaColor: '#ebe5d8', borderColor: '#fbf8f1', borderWidth: 0.4 },
          regions: [
            { name: '南海诸岛', itemStyle: { areaColor: '#3a332b', borderColor: '#3a332b', borderWidth: 1.1 } },
            { name: '三沙市', itemStyle: { areaColor: '#6f665a', borderColor: '#6f665a', borderWidth: 0.5 } },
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
    oldIdxByName,
    oldCityIdx,
    layer,
    inset,
    netMeta,
    oldYearIdx,
    cxCity,
    labels,
    codeToIndIdx,
  ]);

  const events = useMemo(
    () => ({
      click: (p: any) => {
        if (p.componentType === 'geo' && p.name) {
          const oi = oldIdxByName.get(p.name);
          if (oi !== undefined) onPickOldCity(oi);
        }
      },
    }),
    [oldIdxByName, onPickOldCity],
  );

  /* city search (names identical to the atlas) */
  const [search, setSearch] = useState('');
  const cityByName = useMemo(() => {
    const m = new Map<string, number>();
    netMeta.cities.forEach((c, i) => m.set(c[1], i));
    return m;
  }, [netMeta]);

  const onSearchChange = (val: string) => {
    setSearch(val);
    const q = val.trim();
    if (!q) return;
    let oi = cityByName.get(q);
    if (oi === undefined) {
      const hit = netMeta.cities.findIndex((c) => c[1].includes(q));
      if (hit >= 0) oi = hit;
    }
    if (oi !== undefined) {
      onPickOldCity(oi);
      setSearch('');
    }
  };

  return (
    <section className="panel netmap-panel" aria-label="城市主导产业分布">
      <div className="panel-head">
        <div>
          <div className="kicker">DOMINANT INDUSTRIES · 城市主导产业</div>
          <h3 className="panel-title">城市主导产业分布</h3>
        </div>
        <div className="view-toggle" role="group" aria-label="着色指标">
          <button
            type="button"
            className={metric === 'count' ? 'active' : ''}
            onClick={() => onMetric('count')}
          >
            主导产业数
          </button>
          <button
            type="button"
            className={metric === 'cx' ? 'active' : ''}
            onClick={() => onMetric('cx')}
          >
            经济复杂度
          </button>
        </div>
      </div>
      <p className="panel-desc">
        以 RCA ≥ 1 的四位码制造业数量衡量城市主导产业，或以城市经济复杂度 f<sub>zc</sub>（×1000）着色；年份与上方控制条联动，点击城市即可在右侧查看其产业关联网络。
      </p>

      <div className="netmap-tools">
        <input
          list="net-city-list"
          type="search"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="搜索城市（如：上海、苏州）…"
          aria-label="搜索城市"
        />
        <datalist id="net-city-list">
          {netMeta.cities.map((c) => (
            <option key={c[0]} value={c[1]} />
          ))}
        </datalist>
        <span className="muted small">滚轮缩放 · 拖拽平移 · 点击城市联动</span>
      </div>

      <div className="netmap-stage" ref={stageRef}>
        {mapGeo ? (
          <EChart
            option={option}
            height="100%"
            className="map-chart"
            onEvents={events}
            ariaLabel={layer.caption}
          />
        ) : (
          <div className="map-loading">正在载入地图…</div>
        )}
        {mapGeo ? (
          <div
            className="south-sea-frame"
            aria-hidden="true"
            style={{ width: inset.w, height: inset.h, right: inset.pad, bottom: inset.pad }}
          >
            <span>南海诸岛</span>
          </div>
        ) : null}
      </div>

      <div className="map-legend" aria-label="图例">
        <div className="legend-title">
          {metric === 'cx' ? '经济复杂度 fzc ×1000' : '主导产业数'}
        </div>
        <ul className="legend-list">
          {layer.legend.map((it) => (
            <li key={it.label}>
              <span className="swatch" style={{ background: it.color }} />
              <span>{it.label}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="figure-caption">
        <span className="fig-label">图 5</span>
        <span>{layer.caption}</span>
      </div>
    </section>
  );
}
