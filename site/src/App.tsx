import { useCallback, useEffect, useMemo, useState } from 'react';
import ControlBar from './components/ControlBar';
import MapView from './components/MapView';
import RankingPanel from './components/RankingPanel';
import CityQuickCard from './components/CityQuickCard';
import ZoneTrend from './components/ZoneTrend';
import ProvinceShift from './components/ProvinceShift';
import Agglomeration from './components/Agglomeration';
import CitySection, { type CompareItem } from './components/CitySection';
import NetworkSection from './components/NetworkSection';
import { loadCityTopYear, loadInd2, loadInd2Hhi, loadInd4, loadMap, loadMeta, loadTotal } from './lib/data';
import type { CityTopYear, Grid, Level, MapBundle, Meta, Metric } from './lib/types';
import {
  buildChangeScale,
  buildLqScale,
  buildShareScale,
  centroidPath,
  metricValues,
  provinceChanges,
  rankValues,
  zoneSeries,
} from './lib/compute';
import { fmtNum, moveInfo } from './lib/format';

type SectionHeadProps = { no: string; kicker: string; title: string; desc: string };

function SectionHead({ no, kicker, title, desc }: SectionHeadProps) {
  return (
    <div className="section-head">
      <div className="section-no">{no}</div>
      <div className="section-head-main">
        <div className="kicker">{kicker}</div>
        <h2 className="section-title">{title}</h2>
      </div>
      <p className="section-desc">{desc}</p>
    </div>
  );
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [mapGeo, setMapGeo] = useState<MapBundle | null>(null);
  const [totalGrid, setTotalGrid] = useState<Grid | null>(null);
  const [ind2Grid, setInd2Grid] = useState<{ code: number; grid: Grid } | null>(null);
  const [ind2Hhi, setInd2Hhi] = useState<Record<string, number[]> | null>(null);
  const [ind4Grid, setInd4Grid] = useState<{ code: number; grid: Grid } | null>(null);
  const [cityTopYears, setCityTopYears] = useState<Record<number, CityTopYear>>({});
  const [error, setError] = useState<string | null>(null);

  const [level, setLevel] = useState<Level>('total');
  const [ind2Code, setInd2Code] = useState<number>(17);
  const [hylb, setHylb] = useState<number>(1711);
  const [metric, setMetric] = useState<Metric>('share');
  const [yearIdx, setYearIdx] = useState<number>(14);
  const [baseIdx, setBaseIdx] = useState<number>(0);
  const [playing, setPlaying] = useState(false);
  const [selectedCity, setSelectedCity] = useState<number | null>(null);
  const [compare, setCompare] = useState<CompareItem[]>([]);
  const [showCentroid, setShowCentroid] = useState(true);
  const [showFlows, setShowFlows] = useState(true);

  /* ---------------- initial load (first-screen payload only) ---------------- */
  useEffect(() => {
    let alive = true;
    let timer = 0;
    Promise.all([loadMeta(), loadTotal(), loadMap(), loadInd2Hhi()])
      .then(([m, t, g, hhi]) => {
        if (!alive) return;
        setMeta(m);
        setTotalGrid(t);
        setMapGeo(g);
        setInd2Hhi(hhi);
        setYearIdx(m.years.length - 1);
        setBaseIdx(0);
        // validate default industry selection
        if (!m.inds2.some((d) => d.code === 17)) {
          setInd2Code(m.inds2[0]?.code ?? 13);
        }
        if (!m.inds4.some((d) => d.code === 1711)) {
          const first = m.inds4.find((d) => d.ind === (m.inds2.some((x) => x.code === 17) ? 17 : m.inds2[0]?.code));
          if (first) setHylb(first.code);
        }
        const idxOf = (name: string) => m.cities.findIndex((c) => c.name === name);
        const sh = idxOf('上海市');
        setSelectedCity(sh >= 0 ? sh : 0);
        const defaults = ['上海市', '苏州市', '深圳市', '重庆市'];
        const cmp: CompareItem[] = [];
        defaults.forEach((nm) => {
          const idx = idxOf(nm);
          if (idx >= 0) cmp.push({ cityIdx: idx, slot: cmp.length });
        });
        setCompare(cmp);

        // Warm lazy caches in the background after first paint (never blocks the first screen).
        timer = window.setTimeout(() => {
          if (!alive) return;
          m.years.forEach((y) => {
            loadCityTopYear(y).catch(() => undefined);
          });
          const ind2Default = m.inds2.some((d) => d.code === 17) ? 17 : m.inds2[0]?.code;
          if (ind2Default != null) loadInd2(ind2Default).catch(() => undefined);
          const ind4Default = m.inds4.some((d) => d.code === 1711) ? 1711 : m.inds4[0]?.code;
          if (ind4Default != null) loadInd4(ind4Default).catch(() => undefined);
        }, 2500);
      })
      .catch((e) => setError(String(e)));

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  /* ---------------- lazy load 2-digit industry (binary, on demand) ---------------- */
  useEffect(() => {
    if (!meta || level !== 'ind2') return;
    if (ind2Grid?.code === ind2Code) return;
    let alive = true;
    loadInd2(ind2Code)
      .then((g) => {
        if (alive) setInd2Grid({ code: ind2Code, grid: g });
      })
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [meta, level, ind2Code, ind2Grid?.code]);

  /* ---------------- lazy load 4-digit industry (binary, on demand) ---------------- */
  useEffect(() => {
    if (!meta || level !== 'ind4') return;
    if (ind4Grid?.code === hylb) return;
    let alive = true;
    loadInd4(hylb)
      .then((g) => {
        if (alive) setInd4Grid({ code: hylb, grid: g });
      })
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [meta, level, hylb, ind4Grid?.code]);

  /* ---------------- lazy load city top-6 industries for the selected year ---------------- */
  useEffect(() => {
    if (!meta) return;
    const y = meta.years[yearIdx];
    if (cityTopYears[y]) return;
    let alive = true;
    loadCityTopYear(y)
      .then((d) => {
        if (alive) setCityTopYears((prev) => (prev[y] ? prev : { ...prev, [y]: d }));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [meta, yearIdx, cityTopYears]);

  /* ---------------- play ---------------- */
  useEffect(() => {
    if (!playing || !meta) return;
    const id = window.setInterval(() => {
      setYearIdx((prev) => (prev + 1) % meta.years.length);
    }, 1100);
    return () => window.clearInterval(id);
  }, [playing, meta]);

  const handleYear = useCallback((i: number) => {
    setYearIdx(i);
    setPlaying(false);
  }, []);

  const togglePlay = useCallback(() => {
    if (!meta) return;
    setPlaying((p) => {
      if (!p) {
        if (yearIdx >= meta.years.length - 1) setYearIdx(0);
        return true;
      }
      return false;
    });
  }, [meta, yearIdx]);

  /* ---------------- selection handlers ---------------- */
  const handleLevel = useCallback(
    (l: Level) => {
      setLevel(l);
      if (l === 'total' && metric === 'lq') setMetric('share');
      if (l === 'ind4' && meta) {
        const cur = meta.inds4.find((d) => d.code === hylb);
        if (!cur || cur.ind !== ind2Code) {
          const first = meta.inds4.find((d) => d.ind === ind2Code) ?? meta.inds4[0];
          if (first) setHylb(first.code);
        }
      }
    },
    [metric, meta, hylb, ind2Code],
  );

  const handleInd2 = useCallback(
    (code: number) => {
      setInd2Code(code);
      if (level === 'ind4' && meta) {
        const first = meta.inds4.find((d) => d.ind === code) ?? meta.inds4[0];
        if (first) setHylb(first.code);
      }
    },
    [level, meta],
  );

  const handleHylb = useCallback(
    (code: number) => {
      setHylb(code);
      if (meta) {
        const d = meta.inds4.find((x) => x.code === code);
        if (d) setInd2Code(d.ind);
      }
    },
    [meta],
  );

  const handleMetric = useCallback(
    (m: Metric) => {
      if (m === 'lq' && level === 'total') return;
      setMetric(m);
    },
    [level],
  );

  const pickInd2FromAgg = useCallback((code: number) => {
    setInd2Code(code);
    setLevel('ind2');
  }, []);

  const addCompare = useCallback(
    (cityIdx: number) => {
      setCompare((prev) => {
        if (prev.length >= 4 || prev.some((c) => c.cityIdx === cityIdx)) return prev;
        const used = new Set(prev.map((c) => c.slot));
        let slot = 0;
        while (used.has(slot)) slot++;
        return [...prev, { cityIdx, slot }];
      });
    },
    [],
  );

  const removeCompare = useCallback((cityIdx: number) => {
    setCompare((prev) => prev.filter((c) => c.cityIdx !== cityIdx));
  }, []);

  /* ---------------- derived data ---------------- */
  const ind2Ready = ind2Grid && ind2Grid.code === ind2Code ? ind2Grid.grid : null;
  const ind4Ready = ind4Grid && ind4Grid.code === hylb ? ind4Grid.grid : null;
  const shareGrid: Grid | null =
    level === 'total' ? totalGrid : level === 'ind2' ? ind2Ready : ind4Ready;
  const loadingShare = shareGrid === null;
  const cityTopYear: CityTopYear | null = meta ? cityTopYears[meta.years[yearIdx]] ?? null : null;

  const ind2Obj = meta?.inds2.find((d) => d.code === ind2Code) ?? null;
  const ind4Obj = meta?.inds4.find((d) => d.code === hylb) ?? null;

  const shortLabel =
    level === 'total' ? '工业总产值' : level === 'ind2' ? ind2Obj?.name ?? '二位数行业' : ind4Obj?.name ?? '四位数行业';
  const indicatorLabel =
    level === 'total'
      ? '工业总产值'
      : level === 'ind2'
      ? `「${ind2Obj?.name ?? ''}」（二位数行业）`
      : `「${ind4Obj?.name ?? ''}」（四位数行业）`;
  const shareLabel =
    level === 'total' ? '总产值占全国比重' : level === 'ind2' ? `「${ind2Obj?.name ?? ''}」占全国该行业比重` : `「${ind4Obj?.name ?? ''}」占全国该行业比重`;

  const values = useMemo(() => {
    if (!shareGrid || !totalGrid) return null;
    return metricValues(shareGrid, totalGrid, metric, yearIdx, baseIdx);
  }, [shareGrid, totalGrid, metric, yearIdx, baseIdx]);

  const scale = useMemo(() => {
    if (!shareGrid || !values) return null;
    if (metric === 'share') return buildShareScale(shareGrid);
    if (metric === 'lq') return buildLqScale();
    return buildChangeScale(values);
  }, [shareGrid, values, metric]);

  const rankInfo = useMemo(() => {
    if (!values) return { list: [], rankOf: [] as (number | null)[] };
    return rankValues(values);
  }, [values]);

  const displayRankOf = useMemo(() => {
    if (!values) return [] as (number | null)[];
    if (metric === 'change') {
      const absVals = values.map((v) => (v === null ? null : Math.abs(v)));
      return rankValues(absVals).rankOf;
    }
    return rankInfo.rankOf;
  }, [values, metric, rankInfo]);

  const year = meta?.years[yearIdx] ?? 0;
  const baseYear = meta?.years[baseIdx] ?? 0;

  const figureTitle = useMemo(() => {
    if (metric === 'share') return `${year} 年各城市${indicatorLabel}占全国比重（%）`;
    if (metric === 'lq') return `${year} 年各城市在${indicatorLabel}上的区位商 LQ`;
    return `${baseYear}—${year} 年各城市${indicatorLabel}份额变化（百分点）`;
  }, [metric, year, baseYear, indicatorLabel]);

  const legendTitle = metric === 'share' ? '占全国比重（%）' : metric === 'lq' ? '区位商 LQ' : '份额变化（百分点）';

  const mapNotes = useMemo(() => {
    const arr: string[] = [];
    if (level === 'ind4' && hylb === 2230) {
      arr.push('原表未提供该四位数行业中文名称，依分类代码补为「纸制品业」。');
    }
    if (metric === 'share' && values && values.every((v) => v === 0)) {
      arr.push('当年该行业全国产值为 0，各城市份额均记为 0%（产值 0 表示实际产值为零）。');
    }
    if (metric === 'change' && baseIdx === yearIdx) arr.push('对比基期与当前年份相同，份额变化均为 0。');
    return arr;
  }, [level, hylb, values, metric, baseIdx, yearIdx]);

  const zonesSeries = useMemo(() => {
    if (!shareGrid || !meta) return [];
    return zoneSeries(shareGrid, meta.cities, meta.zones);
  }, [shareGrid, meta]);

  const provChanges = useMemo(() => {
    if (!shareGrid || !meta) return [];
    return provinceChanges(shareGrid, meta.cities, baseIdx, yearIdx);
  }, [shareGrid, meta, baseIdx, yearIdx]);

  const shiftRowCount =
    Math.min(8, provChanges.filter((d) => d.delta > 0).length) +
    Math.min(8, provChanges.filter((d) => d.delta < 0).length);
  const shiftChartHeight = Math.max(280, shiftRowCount * 26 + 44);

  const centroidStrip = useMemo(() => {
    if (!shareGrid || !meta) return null;
    const path = centroidPath(shareGrid, meta.cities);
    const a = path[baseIdx];
    const b = path[yearIdx];
    if (!a || !b) return null;
    const mv = moveInfo(a.lon, a.lat, b.lon, b.lat);
    return { a, b, dir: mv.dir, dist: mv.dist };
  }, [shareGrid, meta, baseIdx, yearIdx]);

  /* ---------------- render ---------------- */
  if (error) {
    return (
      <div className="app-error">
        <h1>数据加载失败</h1>
        <p>{error}</p>
        <p>请确认已执行 <code>python scripts/prepare_data.py</code> 生成 <code>site/public/data</code>，并通过 HTTP 服务访问本页面。</p>
      </div>
    );
  }

  if (!meta) {
    return (
      <div className="app-loading">
        <div className="spinner" />
        <div>正在载入中国产业大地图…</div>
      </div>
    );
  }

  return (
    <div className="app" id="top">
      <header className="masthead">
        <div className="mast-top">
          <span className="mast-kicker">CHINA INDUSTRIAL ATLAS · 1998—2012</span>
          <nav className="mast-nav" aria-label="页面导航">
            <a href="#map-section">01 空间格局</a>
            <a href="#transfer-section">02 转移趋势</a>
            <a href="#agglom-section">03 产业集聚</a>
            <a href="#city-section">04 城市观察</a>
            <a href="#network-section">05 产业网络</a>
            <a href="#data-notes">数据说明</a>
          </nav>
        </div>
        <div className="mast-main">
          <div className="mast-title-wrap">
            <h1 className="mast-title">中国产业大地图</h1>
            <p className="mast-subtitle">城市工业产值份额与产业空间转移 · 1998—2012</p>
          </div>
          <p className="mast-lede">
            以地级市为单元，观察中国工业地理的十五年变迁：从各城市工业总产值占全国的比重，到二位数、四位数行业的份额格局；从份额的此消彼长，到产业重心的迁移轨迹与集聚程度的演变。
          </p>
        </div>
        <div className="mast-stats">
          <div>
            <b>336</b>
            <span>地级城市单元</span>
          </div>
          <div>
            <b>28</b>
            <span>二位数行业</span>
          </div>
          <div>
            <b>414</b>
            <span>四位数行业</span>
          </div>
          <div>
            <b>15</b>
            <span>年份（1998–2012）</span>
          </div>
        </div>
      </header>

      <ControlBar
        meta={meta}
        level={level}
        onLevel={handleLevel}
        ind2Code={ind2Code}
        hylb={hylb}
        onInd2={handleInd2}
        onHylb={handleHylb}
        metric={metric}
        onMetric={handleMetric}
        yearIdx={yearIdx}
        onYear={handleYear}
        baseIdx={baseIdx}
        onBase={setBaseIdx}
        playing={playing}
        onTogglePlay={togglePlay}
      />

      <main className="page-main">
        {/* ---------------- 01 MAP ---------------- */}
        <section id="map-section" className="section">
          <SectionHead
            no="01"
            kicker="SPATIAL OVERVIEW · 空间格局"
            title="谁在中国制造"
            desc="地图以地级市为单元展示所选指标（WGS84 基准，Albers 等面积圆锥投影）；深色细线为省级界线，右下角附图为南海诸岛及九段线。份额模式下颜色越深表示占全国比重越高；区位商大于 1 表示该城市在此行业相对全国更为专业化；份额变化模式下，红色表示份额上升、蓝色表示份额下降。拖动年份滑块或按播放键，观察格局演变。"
          />
          <div className="hero-grid">
            <MapView
              meta={meta}
              mapGeo={mapGeo}
              shareGrid={shareGrid}
              metric={metric}
              scale={scale ?? buildLqScale()}
              yearIdx={yearIdx}
              baseIdx={baseIdx}
              values={values}
              rankOf={metric === 'change' ? null : rankInfo.rankOf}
              selectedCity={selectedCity}
              onSelectCity={setSelectedCity}
              showCentroid={showCentroid}
              showFlows={showFlows}
              onToggleCentroid={() => setShowCentroid((v) => !v)}
              onToggleFlows={() => setShowFlows((v) => !v)}
              figureTitle={figureTitle}
              legendTitle={legendTitle}
              notes={mapNotes}
              loading={loadingShare}
            />
            <aside className="side-col">
              <RankingPanel
                cities={meta.cities}
                values={values}
                metric={metric}
                year={year}
                baseYear={baseYear}
                selectedCity={selectedCity}
                onSelectCity={setSelectedCity}
              />
              <CityQuickCard
                meta={meta}
                cityIdx={selectedCity}
                totalGrid={totalGrid}
                cityTopYear={cityTopYear}
                values={values}
                rankOf={displayRankOf}
                metric={metric}
                level={level}
                yearIdx={yearIdx}
                baseYear={baseYear}
                shareLabel={shareLabel}
              />
            </aside>
          </div>
        </section>

        {/* ---------------- 02 TRANSFER ---------------- */}
        <section id="transfer-section" className="section">
          <SectionHead
            no="02"
            kicker="SPATIAL TRANSFER · 空间转移"
            title="产业份额的此消彼长"
            desc="从区域、省份与城市三个层面观察份额的再分配，并以产业重心轨迹刻画产业空间分布中心的移动。对比基期可在上方控制条中调整（默认 1998 年），切换行业与层级后，本节所有图表同步更新。"
          />
          {centroidStrip ? (
            <div className="centroid-strip">
              <div className="cs-title">
                <span className="kicker">CENTROID TRAJECTORY</span>
                <b>产业重心迁移</b>
              </div>
              <div className="cs-item">
                <span>基期重心 · {baseYear}</span>
                <b>
                  {centroidStrip.a.lon.toFixed(2)}°E，{centroidStrip.a.lat.toFixed(2)}°N
                </b>
              </div>
              <div className="cs-arrow" aria-hidden="true">
                →
              </div>
              <div className="cs-item">
                <span>当年重心 · {year}</span>
                <b>
                  {centroidStrip.b.lon.toFixed(2)}°E，{centroidStrip.b.lat.toFixed(2)}°N
                </b>
              </div>
              <div className="cs-item accent">
                <span>迁移方向与距离</span>
                <b>
                  {centroidStrip.dist < 1 ? '基本未移动' : `向${centroidStrip.dir}约 ${fmtNum(Math.round(centroidStrip.dist))} 公里`}
                </b>
              </div>
              <div className="cs-note">
                以各城市产值份额为权重计算加权几何中心；完整轨迹已绘制在「01 空间格局」地图上（可开启「产业重心轨迹」）。
              </div>
            </div>
          ) : null}
          <div className="two-col">
            <ZoneTrend
              years={meta.years}
              zones={meta.zones}
              series={zonesSeries}
              yearIdx={yearIdx}
              indicatorLabel={shortLabel}
              height={Math.max(320, shiftChartHeight)}
            />
            <ProvinceShift
              changes={provChanges}
              baseYear={baseYear}
              year={year}
              indicatorLabel={shortLabel}
            />
          </div>
        </section>

        {/* ---------------- 03 AGGLOMERATION ---------------- */}
        <section id="agglom-section" className="section">
          <SectionHead
            no="03"
            kicker="AGGLOMERATION · 产业集聚"
            title="产业集中在少数城市吗"
            desc="用 CR4、CR8 与 HHI 度量产业在全国城市间的集中程度：集中度越高，意味着该行业越依赖少数头部城市。下方同时比较 28 个二位数行业当年的集中度差异。"
          />
          <Agglomeration
            meta={meta}
            years={meta.years}
            shareGrid={shareGrid}
            yearIdx={yearIdx}
            level={level}
            ind2Code={ind2Code}
            hylb={hylb}
            ind2Hhi={ind2Hhi}
            onPickInd2={pickInd2FromAgg}
            indicatorLabel={indicatorLabel}
          />
        </section>

        {/* ---------------- 04 CITY ---------------- */}
        <section id="city-section" className="section">
          <SectionHead
            no="04"
            kicker="CITY PERSPECTIVE · 城市观察"
            title="读懂一座城市的工业结构"
            desc="点击地图或排行中的城市生成城市档案，查看其份额演变与主导行业构成；可将最多 4 个城市加入右侧对比，叠加观察它们的长期走势。"
          />
          <CitySection
            meta={meta}
            totalGrid={totalGrid}
            shareGrid={shareGrid}
            cityTopYear={cityTopYear}
            metric={metric}
            level={level}
            yearIdx={yearIdx}
            baseIdx={baseIdx}
            selectedCity={selectedCity}
            onSelectCity={setSelectedCity}
            compare={compare}
            onAddCompare={addCompare}
            onRemoveCompare={removeCompare}
            indicatorLabel={shortLabel}
            shareLabel={shareLabel}
            selectedValue={selectedCity !== null && values ? values[selectedCity] : null}
            selectedRank={selectedCity !== null ? displayRankOf[selectedCity] ?? null : null}
          />
        </section>

        {/* ---------------- 05 NETWORK ---------------- */}
        <NetworkSection
          mapGeo={mapGeo}
          atlasMeta={meta}
          years={meta.years}
          yearIdx={yearIdx}
          selectedCity={selectedCity}
          onSelectCity={setSelectedCity}
        />

        {/* ---------------- DATA NOTES ---------------- */}
        <section id="data-notes" className="section notes-section">
          <SectionHead
            no="附"
            kicker="DATA & METHODS · 数据说明"
            title="口径、方法与局限"
            desc="本网站为研究展示用途，所有指标均由原始数据计算，未做价格平减；地图边界仅作可视化参考。"
          />
          <div className="notes-grid">
            <div className="note-card">
              <h4>数据来源</h4>
              <p>
                原始数据为 1998–2012 年中国地级单元分四位数行业工业产值面板（<code>raw_data.dta</code>），共
                2,086,560 条记录，覆盖 336 个城市单元、414 个四位数行业、28 个二位数行业与 4 个经济区，年份为平衡面板。
              </p>
            </div>
            <div className="note-card">
              <h4>指标定义</h4>
              <ul>
                <li><b>份额</b>：城市某行业产值 ÷ 全国该行业产值 × 100%。</li>
                <li><b>区位商（LQ）</b>：城市该行业份额 ÷ 城市工业总产值份额；LQ &gt; 1 表示专业化。</li>
                <li><b>份额变化</b>：当前年份份额 − 对比基期份额（百分点）。</li>
                <li><b>CR4 / CR8</b>：份额最高的 4 / 8 个城市份额之和。</li>
                <li><b>HHI</b>：各城市份额（%）的平方和，取值 0–10000，越大越集中。</li>
                <li><b>产业重心</b>：以城市份额为权重的经纬度加权平均。</li>
                <li><b>城市流向箭头</b>：按份额减少城市与份额增加城市的增减量依次配对生成，仅作方向示意。</li>
              </ul>
            </div>
            <div className="note-card">
              <h4>数据处理与注意事项</h4>
              <ul>
                <li>原文件字符串为 GBK 编码且无编码声明，处理时已转码为 UTF-8。</li>
                <li>四位数行业 2230 在原表中缺少中文名称（#N/A / 空值），依分类代码补为「纸制品业」。</li>
                <li>产值记录中的 0 表示当年该城市该行业产值为 0（而非缺失值）；若某行业某年全国产值合计为 0，则该年各城市份额均记为 0%。</li>
                <li>行政区划采用数据自身口径（含巢湖市、莱芜市等历史地级单元）；地图边界基于阿里云 DataV 当前地级边界，对上述两个历史单元进行了合并重建。</li>
                <li>地图边界原始坐标为 GCJ-02，处理时已转换为 WGS84 基准并投影为 Albers 等面积圆锥投影（中央经线 105°E，标准纬线 25°N / 47°N）；省级界线由地级市边界按省融合得到，右下角附图展示南海诸岛及九段线。</li>
                <li>产值原始单位未在数据中注明；网站仅使用份额与相对指标。数据为当年价，未做价格平减。</li>
              </ul>
            </div>
            <div className="note-card">
              <h4>城市产业网络（05 节）</h4>
              <ul>
                <li>主导产业按显示性比较优势 RCA ≥ 1 识别；产业关联度 φ 以全部城市为样本，取两个产业“同时具有比较优势”的条件概率较小者（共现方法）。</li>
                <li>城市经济复杂度 f<sub>zc</sub> 与产业技术复杂度 f<sub>zp</sub> 为 1998—2012 年逐年取值；新进入产业按 T = 4（t 年 RCA&lt;1、t+4 年 RCA≥1）识别，仅对 1998—2008 年有效。</li>
                <li>RCA 与复杂度数据来自原独立网页「中国城市主导产业 · 产业关联网络」：<code>rca_1998.xlsx … rca_2012.xlsx</code>、<code>A_science_city_complexity.xlsx</code>、<code>A_science_product_complexity.xlsx</code>，覆盖 336 城 × 416 个四位码（含 12 个跨版本聚合码）。</li>
                <li>关联矩阵、RCA 与复杂度已转换为二进制资源，仅在滚动到 05 节附近时按需加载；各年份网络布局（SMACOF，目标距离 d = 0.012/φ）在构建时预计算。</li>
              </ul>
            </div>
            <div className="note-card">
              <h4>技术与地图声明</h4>
              <p>
                前端采用 Vite + React + Apache ECharts，纯静态资源部署；数据处理脚本见
                <code>scripts/prepare_data.py</code>。份额面板与地图几何采用紧凑二进制格式（SGR1 / CTG1 / 增量 varint 环），
                二位数 / 四位数行业面板与城市主导行业按需加载。地图边界由阿里云 DataV GeoAtlas 提供（经 WGS84 转换与 Albers 投影），
                省级界线由地级市边界融合生成，右下角附图展示南海诸岛及九段线；地图仅供可视化参考，不作为权威行政区划依据。
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-left">
          <b>中国产业大地图</b>
          <span>China Industrial Atlas · 1998—2012</span>
        </div>
        <div className="footer-right">数据范围：31 个省级地区 · 336 个地级单元 · 414 个四位数行业（未含港澳台）</div>
      </footer>
    </div>
  );
}
