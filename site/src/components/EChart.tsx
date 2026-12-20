import { useEffect, useMemo, useRef } from 'react';
import * as echarts from 'echarts/core';
import {
  BarChart,
  EffectScatterChart,
  LineChart,
  LinesChart,
  MapChart,
  ScatterChart,
} from 'echarts/charts';
import {
  GeoComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  BarChart,
  EffectScatterChart,
  LineChart,
  LinesChart,
  MapChart,
  ScatterChart,
  GeoComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  CanvasRenderer,
]);

export type EChartEventHandlers = Record<string, (params: any) => void>;

type Props = {
  option: echarts.EChartsCoreOption;
  height?: number | string;
  className?: string;
  style?: React.CSSProperties;
  onEvents?: EChartEventHandlers;
  ariaLabel?: string;
};

export default function EChart({ option, height = 360, className, style, onEvents, ariaLabel }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.EChartsType | null>(null);
  const handlersRef = useRef<EChartEventHandlers | undefined>(onEvents);
  handlersRef.current = onEvents;
  const eventKey = useMemo(() => Object.keys(onEvents ?? {}).join('|'), [onEvents]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    const ro = new ResizeObserver(() => {
      chart.resize();
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.setOption(option, { notMerge: true });
  }, [option]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const names = eventKey ? eventKey.split('|') : [];
    const bound: [string, (p: any) => void][] = [];
    for (const name of names) {
      const fn = (p: any) => handlersRef.current?.[name]?.(p);
      chart.on(name, fn as any);
      bound.push([name, fn]);
    }
    return () => {
      for (const [name, fn] of bound) chart.off(name, fn as any);
    };
  }, [eventKey]);

  return (
    <div
      ref={ref}
      className={className}
      role="img"
      aria-label={ariaLabel}
      style={{ width: '100%', height, ...style }}
    />
  );
}

export { echarts };
