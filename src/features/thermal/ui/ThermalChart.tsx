import { useMemo, useRef } from 'react';
import type { ThermalReport } from '../model/types';
import { thermalSpec } from '../model/specs';

interface Props {
  report: ThermalReport;
  /** 回放游标时刻，显示播放头 */
  time?: number;
  /** 点击/拖动曲线 seek */
  onSeek?: (time: number) => void;
  height?: number;
  showThresholdLabels?: boolean;
  /** 窄侧栏模式：更窄的坐标宽度与字号，避免文字被缩放得太小 */
  compact?: boolean;
}

const W_FULL = 600;
const W_COMPACT = 320;
const PAD_FULL = { left: 36, right: 12, top: 12, bottom: 24 };
const PAD_COMPACT = { left: 30, right: 8, top: 10, bottom: 20 };

interface ShadowBand { start: number; end: number }

function shadowBands(report: ThermalReport): ShadowBand[] {
  const bands: ShadowBand[] = [];
  let active: ShadowBand | null = null;
  for (const sample of report.samples) {
    if (sample.shadowed) {
      if (!active) active = { start: sample.time, end: sample.time };
      active.end = sample.time;
    } else if (active) {
      bands.push(active);
      active = null;
    }
  }
  if (active) bands.push(active);
  return bands;
}

export function ThermalChart({ report, time, onSeek, height = 168, showThresholdLabels = true, compact = false }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const W = compact ? W_COMPACT : W_FULL;
  const PAD = compact ? PAD_COMPACT : PAD_FULL;
  const labelSize = compact ? 9 : 11;

  const { path, x, y, yMin, yMax, bands } = useMemo(() => {
    const trace = report.trace;
    const t0 = trace[0]?.time ?? 0;
    const t1 = trace[trace.length - 1]?.time ?? 1;
    const danger = thermalSpec(report.primaryCargoId).dangerTemp;
    const yMax = Math.ceil(Math.max(report.peakTemp + 1, danger + 2));
    const yMin = Math.floor(Math.min(report.trace[0]?.temp ?? 4, danger - 2));
    const iw = W - PAD.left - PAD.right;
    const ih = height - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + ((t - t0) / Math.max(1e-6, t1 - t0)) * iw;
    const y = (temp: number) => PAD.top + ih - ((temp - yMin) / Math.max(1e-6, yMax - yMin)) * ih;
    const path = trace.map((point, i) => `${i === 0 ? 'M' : 'L'}${x(point.time).toFixed(1)},${y(point.temp).toFixed(1)}`).join(' ');
    return { path, x, y, yMin, yMax, bands: shadowBands(report) };
  }, [report, height, W, PAD]);

  const threshold = thermalSpec(report.primaryCargoId).dangerTemp;
  const cursorX = time === undefined ? null : x(Math.min(Math.max(time, report.trace[0].time), report.trace[report.trace.length - 1].time));

  const seekFromEvent = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!onSeek || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = W / rect.width;
    const localX = (event.clientX - rect.left) * scaleX;
    const ratio = (localX - PAD.left) / (W - PAD.left - PAD.right);
    const t0 = report.trace[0].time;
    const t1 = report.trace[report.trace.length - 1].time;
    onSeek(t0 + Math.min(1, Math.max(0, ratio)) * (t1 - t0));
  };

  return <svg ref={svgRef} className={'thermal-chart' + (onSeek ? ' seekable' : '')} viewBox={`0 0 ${W} ${height}`}
    role="img" aria-label="货温随时间曲线与危险暴露段"
    onPointerDown={seekFromEvent} onPointerMove={event => { if (event.buttons === 1) seekFromEvent(event); }}>
    {/* 阴影带 */}
    {bands.map((band, i) => <rect key={`sh-${i}`} x={x(band.start)} y={PAD.top} width={Math.max(1, x(band.end) - x(band.start))}
      height={height - PAD.top - PAD.bottom} fill="rgba(122,158,224,0.16)" />)}
    {/* 危险温度暴露段 */}
    {report.segments.map(segment => <rect key={segment.key} x={x(segment.start)} y={PAD.top}
      width={Math.max(1.5, x(segment.end) - x(segment.start))} height={height - PAD.top - PAD.bottom}
      fill="rgba(233,157,142,0.18)" />)}
    {/* 网格与坐标 */}
    {[0, 0.5, 1].map(fraction => {
      const gy = PAD.top + (height - PAD.top - PAD.bottom) * fraction;
      return <line key={`gy-${fraction}`} x1={PAD.left} x2={W - PAD.right} y1={gy} y2={gy} stroke="#26352f" strokeWidth={1} />;
    })}
    <line x1={PAD.left} x2={W - PAD.right} y1={y(threshold)} y2={y(threshold)} stroke="#e99d8e" strokeWidth={1.2} strokeDasharray="5 4" />
    {showThresholdLabels && <text x={W - PAD.right} y={y(threshold) - 3} textAnchor="end" className="chart-label danger-label" fontSize={labelSize}>危险 {threshold}℃</text>}
    <text x={PAD.left - 4} y={PAD.top + 4} textAnchor="end" className="chart-label" fontSize={labelSize}>{yMax.toFixed(0)}℃</text>
    <text x={PAD.left - 4} y={height - PAD.bottom} textAnchor="end" className="chart-label" fontSize={labelSize}>{yMin.toFixed(0)}℃</text>
    <text x={PAD.left} y={height - 6} className="chart-label" fontSize={labelSize}>T+{report.trace[0].time.toFixed(0)}</text>
    <text x={W - PAD.right} y={height - 6} textAnchor="end" className="chart-label" fontSize={labelSize}>T+{report.trace[report.trace.length - 1].time.toFixed(0)}</text>
    {/* 货温曲线 */}
    <path d={path} fill="none" stroke={report.ruined ? '#e99d8e' : '#86d7ae'} strokeWidth={compact ? 1.6 : 2} strokeLinejoin="round" strokeLinecap="round" />
    {/* 播放头 */}
    {cursorX !== null && <line x1={cursorX} x2={cursorX} y1={PAD.top} y2={height - PAD.bottom} stroke="#edc476" strokeWidth={1.2} />}
    {cursorX !== null && <circle cx={cursorX} cy={y(report.trace.reduce((closest, point) =>
      Math.abs(point.time - time!) < Math.abs(closest.time - time!) ? point : closest, report.trace[0]).temp)} r={compact ? 2.6 : 3.2} fill="#edc476" />}
  </svg>;
}
