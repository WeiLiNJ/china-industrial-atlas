type Props = {
  values: (number | null)[];
  width?: number;
  height?: number;
  color?: string;
  highlightIdx?: number;
};

export default function Sparkline({ values, width = 240, height = 46, color = '#B5432C', highlightIdx }: Props) {
  const pad = 5;
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) {
    return <div className="spark-empty">暂无数据</div>;
  }
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const span = max - min || 1;
  const n = values.length;
  const x = (i: number) => (n <= 1 ? width / 2 : pad + (i / (n - 1)) * (width - pad * 2));
  const y = (v: number) => height - pad - ((v - min) / span) * (height - pad * 2);

  // split into contiguous segments (null breaks the line)
  const segments: { i: number; v: number }[][] = [];
  let cur: { i: number; v: number }[] = [];
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else {
      cur.push({ i, v });
    }
  });
  if (cur.length) segments.push(cur);

  const hi = highlightIdx ?? -1;
  const hiVal = hi >= 0 ? values[hi] : null;

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {segments.map((seg, si) =>
        seg.length > 1 ? (
          <polyline
            key={si}
            points={seg.map((p) => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth="1.8"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ) : (
          <circle key={si} cx={x(seg[0].i)} cy={y(seg[0].v)} r="1.8" fill={color} />
        ),
      )}
      {hiVal !== null && Number.isFinite(hiVal) ? (
        <circle cx={x(hi)} cy={y(hiVal as number)} r="3" fill="#fbf8f1" stroke="#211d18" strokeWidth="1.5" />
      ) : null}
    </svg>
  );
}
