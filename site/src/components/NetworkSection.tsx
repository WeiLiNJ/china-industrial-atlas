import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MapBundle, Meta } from '../lib/types';
import {
  industryLabel,
  loadNetworkCx,
  loadNetworkLayout,
  loadNetworkMask,
  loadNetworkMeta,
  loadNetworkPairs,
  loadNetworkPhi,
  loadNetworkRca,
  type NetPairs,
  type NetworkMeta,
} from '../lib/network';
import NetworkMap from './NetworkMap';
import NetworkGraph from './NetworkGraph';
import RcaCard from './RcaCard';

type Props = {
  mapGeo: MapBundle | null;
  atlasMeta: Meta;
  years: number[];
  yearIdx: number;
  selectedCity: number | null;
  onSelectCity: (ourIdx: number) => void;
};

export default function NetworkSection({
  mapGeo,
  atlasMeta,
  years,
  yearIdx,
  selectedCity,
  onSelectCity,
}: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Load network assets only when the section approaches the viewport. */
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setActive(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setActive(true);
          io.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const [netMeta, setNetMeta] = useState<NetworkMeta | null>(null);
  const [mask, setMask] = useState<Uint8Array | null>(null);
  const [cx, setCx] = useState<{ city: Float32Array; prod: Float32Array } | null>(null);
  const [pairs, setPairs] = useState<NetPairs | null>(null);

  useEffect(() => {
    if (!active || netMeta) return;
    let alive = true;
    Promise.all([loadNetworkMeta(), loadNetworkMask(), loadNetworkCx(), loadNetworkPairs()])
      .then(([m, mk, c, p]) => {
        if (!alive) return;
        setNetMeta(m);
        setMask(mk);
        setCx(c);
        setPairs(p);
      })
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [active, netMeta]);

  /* warm the per-year RCA files after the core network data is ready */
  useEffect(() => {
    if (!netMeta) return;
    const t = window.setTimeout(() => {
      netMeta.years.forEach((y) => {
        loadNetworkRca(y).catch(() => undefined);
      });
    }, 2200);
    return () => window.clearTimeout(t);
  }, [netMeta]);

  const currentYear = years[yearIdx];

  const [rca, setRca] = useState<{ year: number; bytes: Uint8Array } | null>(null);
  useEffect(() => {
    if (!netMeta) return;
    let alive = true;
    loadNetworkRca(currentYear)
      .then((b) => {
        if (alive) setRca({ year: currentYear, bytes: b });
      })
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [netMeta, currentYear]);

  const [mapMetric, setMapMetric] = useState<'count' | 'cx'>('count');
  const [phiT, setPhiT] = useState(0.3);
  const [yearPhi, setYearPhi] = useState(false);
  const [cxProdOn, setCxProdOn] = useState(false);
  const [newOnly, setNewOnly] = useState(false);
  const [allLabels, setAllLabels] = useState(false);

  const structYear = useMemo(() => {
    if (!netMeta) return 2000;
    return netMeta.years.includes(2000) ? 2000 : netMeta.years[netMeta.years.length - 1];
  }, [netMeta]);
  const edgeYear = yearPhi ? currentYear : structYear;

  const [phiData, setPhiData] = useState<{ year: number; data: Uint16Array } | null>(null);
  const [layoutData, setLayoutData] = useState<{ year: number; data: Float32Array } | null>(null);
  useEffect(() => {
    if (!netMeta) return;
    let alive = true;
    loadNetworkPhi(edgeYear)
      .then((d) => {
        if (alive) setPhiData({ year: edgeYear, data: d });
      })
      .catch((e) => alive && setError(String(e)));
    loadNetworkLayout(edgeYear)
      .then((d) => {
        if (alive) setLayoutData({ year: edgeYear, data: d });
      })
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [netMeta, edgeYear]);

  const labels = useMemo(
    () => (netMeta ? netMeta.industries.map((_, i) => industryLabel(netMeta, i)) : []),
    [netMeta],
  );

  const oldYearIdx = netMeta ? netMeta.years.indexOf(currentYear) : -1;

  const oldCityIdx = useMemo(() => {
    if (!netMeta || selectedCity === null) return -1;
    const code = atlasMeta.cities[selectedCity]?.id;
    if (code === undefined) return -1;
    return netMeta.cities.findIndex((c) => Number(c[0]) === code);
  }, [netMeta, selectedCity, atlasMeta.cities]);

  const ourIdxByCode = useMemo(() => {
    const m = new Map<number, number>();
    atlasMeta.cities.forEach((c, i) => m.set(c.id, i));
    return m;
  }, [atlasMeta.cities]);

  const pickOldCity = useCallback(
    (oi: number) => {
      if (!netMeta) return;
      const code = Number(netMeta.cities[oi][0]);
      const idx = ourIdxByCode.get(code);
      if (idx !== undefined) onSelectCity(idx);
    },
    [netMeta, ourIdxByCode, onSelectCity],
  );

  const coreReady = !!(netMeta && mask && cx && pairs);
  const rcaBytes = rca && rca.year === currentYear ? rca.bytes : null;
  const phiBytes = phiData && phiData.year === edgeYear ? phiData.data : null;
  const layoutRaw = layoutData && layoutData.year === edgeYear ? layoutData.data : null;

  return (
    <section id="network-section" className="section" ref={sectionRef}>
      <div className="section-head">
        <div className="section-no">05</div>
        <div className="section-head-main">
          <div className="kicker">INDUSTRY NETWORK · 城市产业网络</div>
          <h2 className="section-title">主导产业与产业关联网络</h2>
        </div>
        <p className="section-desc">
          基于显示性比较优势（RCA ≥ 1）识别各城市的主导产业，并以产业共现关联度 φ 构建 416 个四位码制造业的关联网络。年份与城市均与上方主图和城市档案联动：更改顶部年份滑块或点击左侧地图中的城市，即可查看相应年份与该城市的产业网络。
        </p>
      </div>

      {error ? (
        <div className="panel error-panel">城市产业网络数据加载失败：{error}</div>
      ) : !active || !coreReady || !netMeta || !mask || !cx || !pairs || oldYearIdx < 0 ? (
        <div className="panel loading-panel">
          <div className="spinner" />
          <span>正在载入城市产业网络数据（RCA、复杂度与关联矩阵）…</span>
        </div>
      ) : (
        <>
          <div className="net-grid">
            <div className="net-col-left">
              <NetworkMap
                mapGeo={mapGeo}
                atlasMeta={atlasMeta}
                netMeta={netMeta}
                oldYearIdx={oldYearIdx}
                cxCity={cx.city}
                metric={mapMetric}
                onMetric={setMapMetric}
                oldCityIdx={oldCityIdx}
                onPickOldCity={pickOldCity}
              />
              <RcaCard
                netMeta={netMeta}
                yearIdx={oldYearIdx}
                oldCityIdx={oldCityIdx}
                mask={mask}
                rcaBytes={rcaBytes}
                cxCity={cx.city}
                labels={labels}
              />
            </div>
            <div className="net-col-right">
              <NetworkGraph
                netMeta={netMeta}
                pairs={pairs}
                labels={labels}
                oldCityIdx={oldCityIdx}
                yearIdx={oldYearIdx}
                mask={mask}
                rcaBytes={rcaBytes}
                phiBytes={phiBytes}
                layoutRaw={layoutRaw}
                cxProd={cx.prod}
                edgeYear={edgeYear}
                phiT={phiT}
                onPhiT={setPhiT}
                yearPhi={yearPhi}
                onYearPhi={setYearPhi}
                cxProdOn={cxProdOn}
                onCxProd={setCxProdOn}
                newOnly={newOnly}
                onNewOnly={setNewOnly}
                allLabels={allLabels}
                onAllLabels={setAllLabels}
              />
            </div>
          </div>

          <details className="method-details panel">
            <summary>方法与口径</summary>
            <div className="method-body">
              <div>
                <h4>1. 比较优势系数（RCA）</h4>
                <p className="eq">
                  RCA<sub>ict</sub> = ( output<sub>ict</sub> / output<sub>ct</sub> ) ÷ ( output<sub>it</sub> / output<sub>t</sub> )
                </p>
                <p>
                  RCA<sub>ict</sub> ≥ 1 的产业记为该城市的主导产业（在位产业）；数据文件已给出各城市各四位码产业的 RCA。
                </p>
                <h4>2. 产业关联度（共现方法）</h4>
                <p className="eq">
                  x<sub>ict</sub> = 1 若 RCA<sub>ict</sub> ≥ 1，否则 = 0
                </p>
                <p className="eq">
                  φ<sub>ijt</sub> = min {'{'} P(x<sub>it</sub>=1 | x<sub>jt</sub>=1), P(x<sub>jt</sub>=1 | x<sub>it</sub>=1) {'}'}
                </p>
                <p>
                  即以全部城市为样本，两个产业“同时具有比较优势”的条件概率的较小者，每年得到一张 416×416 的关联度矩阵。
                </p>
                <h4>3. 新进入产业</h4>
                <p>
                  若 t 年 RCA &lt; 1 而 t+4 年 RCA ≥ 1，则该产业相对该城市为 t→t+4 的新进入产业（T = 4）。因数据止于 2012 年，该标识仅对 1998—2008 年有效。
                </p>
              </div>
              <div>
                <h4>4. 城市经济复杂度与产业技术复杂度</h4>
                <p>
                  两组复杂度均为 1998—2012 年逐年取值，城市与产业代码与本页数据完全对齐（336 城、416 个四位码）。f<sub>zc</sub> 为城市经济复杂度（页面按 ×1000 显示），f<sub>zp</sub> 为产业技术复杂度。勾选网络上的“技术复杂度”后，点面积与 f<sub>zp</sub> 成正比（半径按 √f<sub>zp</sub> 缩放，并按当年 98 分位封顶）。
                </p>
                <h4>5. 几处取值说明</h4>
                <ul>
                  <li>网络结构默认取 2000 年关联度矩阵：年份滑块只改变节点分类与地图着色；勾选“连线随年份”后改用所选年份矩阵与对应布局。</li>
                  <li>φ 显示门槛默认 0.30（2000 年约 1,760 条边，平均度 8.5）；φ ≥ 0.05 会保留约八成产业对，网络退化为全连通图，滑块可调至 0.05 复核。</li>
                  <li>布局以 d = 0.012/φ 为目标距离做 MDS（SMACOF）嵌入，用于近似表达“关联越强、距离越近”，距离本身不是精确数值刻度；各年份布局已在构建时预计算。</li>
                </ul>
                <h4>6. 数据来源与代码边界</h4>
                <ul>
                  <li>RCA 数据来自 <code>rca_1998.xlsx … rca_2012.xlsx</code>（336 个地级及以上城市 × 416 个四位码产业 × 15 年）。</li>
                  <li>复杂度数据来自 <code>A_science_city_complexity.xlsx</code> 与 <code>A_science_product_complexity.xlsx</code>。</li>
                  <li>1359、1390、1414、2230、3535、3635、3678、3740、3783、4143、4160、4183 共 12 个代码在四位码表中无对应名称，应为跨版本调和时生成的聚合码，页面以“所属大类（代码）”显示。</li>
                  <li>本节数据来自原独立网页「中国城市主导产业 · 产业关联网络」，已转换为二进制资源并入本图谱；地图与年份、城市选择与本网站其他部分共享。</li>
                </ul>
              </div>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
