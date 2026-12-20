import type { Level, Meta, Metric } from '../lib/types';
import IndustryPicker from './IndustryPicker';

type Props = {
  meta: Meta;
  level: Level;
  onLevel: (l: Level) => void;
  ind2Code: number;
  hylb: number;
  onInd2: (c: number) => void;
  onHylb: (c: number) => void;
  metric: Metric;
  onMetric: (m: Metric) => void;
  yearIdx: number;
  onYear: (i: number) => void;
  baseIdx: number;
  onBase: (i: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
};

const LEVELS: { key: Level; label: string; title: string }[] = [
  { key: 'total', label: '全部工业', title: '全部工业（二位数与四位数行业合计）' },
  { key: 'ind2', label: '二位数', title: '二位数行业（28 个）' },
  { key: 'ind4', label: '四位数', title: '四位数行业（414 个）' },
];

const METRICS: { key: Metric; label: string; title: string }[] = [
  { key: 'share', label: '份额水平', title: '城市产值占全国比重（%）' },
  { key: 'lq', label: '区位商 LQ', title: '区位商 = 城市行业份额 ÷ 城市总份额；LQ > 1 表示专业化' },
  { key: 'change', label: '份额变化', title: '当前年份份额 − 对比基期份额（百分点）' },
];

export default function ControlBar({
  meta,
  level,
  onLevel,
  ind2Code,
  hylb,
  onInd2,
  onHylb,
  metric,
  onMetric,
  yearIdx,
  onYear,
  baseIdx,
  onBase,
  playing,
  onTogglePlay,
}: Props) {
  const years = meta.years;
  const year = years[yearIdx];
  return (
    <div className="control-bar" id="controls">
      <div className="control-inner">
        <div className="control-row">
          <a className="control-brand" href="#top" aria-label="回到页首">
            中国产业大地图
            <span>CHINA INDUSTRIAL ATLAS</span>
          </a>

          <div className="ctrl-group">
            <span className="ctrl-label">层级</span>
            <div className="segmented" role="group" aria-label="行业层级">
              {LEVELS.map((l) => (
                <button
                  key={l.key}
                  type="button"
                  title={l.title}
                  className={level === l.key ? 'active' : ''}
                  aria-pressed={level === l.key}
                  onClick={() => onLevel(l.key)}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>

          <div className="ctrl-group ctrl-industry">
            <span className="ctrl-label">行业</span>
            {level === 'total' ? (
              <div className="picker-static">全部工业（合计）</div>
            ) : level === 'ind2' ? (
              <IndustryPicker
                level="ind2"
                inds2={meta.inds2}
                inds4={meta.inds4}
                value={ind2Code}
                onChange={onInd2}
              />
            ) : (
              <IndustryPicker
                level="ind4"
                inds2={meta.inds2}
                inds4={meta.inds4}
                value={hylb}
                onChange={onHylb}
              />
            )}
          </div>

          <div className="ctrl-group">
            <span className="ctrl-label">指标</span>
            <div className="segmented" role="group" aria-label="展示指标">
              {METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  title={m.title}
                  disabled={m.key === 'lq' && level === 'total'}
                  className={metric === m.key ? 'active' : ''}
                  aria-pressed={metric === m.key}
                  onClick={() => onMetric(m.key)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="control-row timeline-row">
          <button
            type="button"
            className="play-btn"
            onClick={onTogglePlay}
            aria-label={playing ? '暂停播放' : '播放年份变化'}
            title={playing ? '暂停' : '播放年份变化'}
          >
            {playing ? (
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
                <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M7 4.5v15a1 1 0 0 0 1.52.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5Z" fill="currentColor" />
              </svg>
            )}
          </button>
          <div className="year-readout" aria-live="polite">
            <span>{year}</span>
            <small>年</small>
          </div>
          <div className="slider-wrap">
            <input
              type="range"
              min={0}
              max={years.length - 1}
              step={1}
              value={yearIdx}
              onChange={(e) => onYear(Number(e.target.value))}
              aria-label="选择年份"
              style={{
                background: `linear-gradient(to right, #B5432C 0%, #B5432C ${(yearIdx / (years.length - 1)) * 100}%, #d9d0bf ${(yearIdx / (years.length - 1)) * 100}%, #d9d0bf 100%)`,
              }}
            />
            <div className="slider-ticks">
              {years.map((y, i) => (
                <button
                  key={y}
                  type="button"
                  className={`${i === yearIdx ? 'active' : ''} ${i % 2 === 0 ? '' : 'minor'}`}
                  onClick={() => onYear(i)}
                  aria-label={`跳转到 ${y} 年`}
                >
                  <span className="tick-dot" />
                  <span className="tick-label">{y}</span>
                </button>
              ))}
            </div>
          </div>
          <label className="base-select">
            <span className="ctrl-label">对比基期</span>
            <select value={baseIdx} onChange={(e) => onBase(Number(e.target.value))} aria-label="对比基期年份">
              {years.map((y, i) => (
                <option key={y} value={i}>
                  {y} 年
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
