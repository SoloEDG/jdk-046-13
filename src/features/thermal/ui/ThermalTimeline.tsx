import { Flame, MoonStar, Thermometer, TimerReset } from 'lucide-react';
import type { Voyage } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import { formatTime } from '../../../shared/time';
import { PHASE_LABEL } from '../lib/compare';
import { ThermalChart } from './ThermalChart';

interface Props {
  voyage: Voyage;
  time: number;
  onSeek: (time: number) => void;
}

/** 回放中的货温曲线 + 危险暴露段清单：点击任一段即可跳到该暴露起点 */
export function ThermalTimeline({ voyage, time, onSeek }: Props) {
  const report = voyage.thermal;
  if (!report) return null;
  const dangerPct = Math.min(100, report.damage);
  return <div className="thermal-timeline">
    <div className="thermal-chart-head">
      <span><Thermometer size={13} /> {report.primaryName}货温</span>
      <span className={'temp-now ' + (report.finalTemp > 8 ? 'hot' : 'cool')}>终温 {round(report.finalTemp)}℃ · 峰值 {round(report.peakTemp)}℃</span>
    </div>
    <ThermalChart report={report} time={time} onSeek={onSeek} height={150} compact />
    <div className="thermal-metrics">
      <span><TimerReset size={12} /> 危险累计 <strong className={report.dangerTime > 0 ? 'hot' : ''}>{round(report.dangerTime)} tick</strong></span>
      <span><MoonStar size={12} /> 阴影 <strong>{round(report.shadowTime)} tick</strong></span>
      <span><Flame size={12} /> 损伤 <strong className={dangerPct > 20 ? 'hot' : ''}>{round(dangerPct, 0)}%</strong></span>
    </div>
    <div className="damage-meter" title="不可逆热损伤，短暂降温不会消除">
      <meter min={0} max={100} value={dangerPct} aria-label="累计热损伤" />
      <span>按损伤结算 <strong>{voyage.reward} CR</strong></span>
    </div>
    <div className="exposure-list">
      {report.segments.length === 0 && <p className="empty">全程货温未超过危险阈值，无累计热损伤。</p>}
      {report.segments.map(segment => <button key={segment.key} type="button"
        className={'exposure-row' + (Math.abs(time - segment.start) < 0.6 ? ' selected' : '')}
        onClick={() => onSeek(segment.start)}
        title={`${PHASE_LABEL[segment.phase]}阶段的危险暴露，点击回看`}>
        <span className="exposure-time">{formatTime(segment.start)}–{formatTime(segment.end)}</span>
        <span className="exposure-meta">{PHASE_LABEL[segment.phase]} · {segment.duration.toFixed(1)} tick · 峰 {segment.peakTemp.toFixed(1)}℃
          {segment.shadowed && <MoonStar size={11} />}
        </span>
      </button>)}
    </div>
  </div>;
}
