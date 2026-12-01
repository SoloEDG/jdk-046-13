import { Rocket, SlidersHorizontal, WandSparkles } from 'lucide-react';
import type { ActiveOrder, FlightPlan, Voyage } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import { formatTime } from '../../../shared/time';
import { RESULT_LABEL } from '../../orders';
import { RangeField } from './RangeField';

interface Props {
  order: ActiveOrder | null;
  plan: FlightPlan;
  forecast: Voyage | null;
  locked: boolean;
  onPlan: (plan: FlightPlan) => void;
  onSuggest: () => void;
  onLaunch: () => void;
}

export function PlanPanel({ order, plan, forecast, locked, onPlan, onSuggest, onLaunch }: Props) {
  const first = forecast?.frames[0];
  const final = forecast?.frames.at(-1);
  const dock = forecast?.events.find(event => event.kind === 'dock');
  const cost = first && final ? first.fuel - final.fuel : 0;
  const firstBurn = forecast?.schedule?.[0];
  const coolingPct = Math.round((plan.cooling ?? 1) * 100);
  const canLaunch = Boolean(order && forecast && !locked);
  return <section className="panel plan-panel">
    <div className="panel-head"><h2><SlidersHorizontal size={16} /> 飞船机动</h2>
      <button disabled={!order || locked} onClick={onSuggest}><WandSparkles size={14} /> 推荐方案</button>
    </div>
    <div className="panel-body">
      <fieldset disabled={!order || locked}>
        <div className="range-grid">
          <RangeField label="等待发射" value={plan.wait} min={0} max={70} step={.5} onChange={wait => onPlan({ ...plan, wait })} />
          <RangeField label="转移时长" value={plan.coast} min={12} max={98} step={.5} onChange={coast => onPlan({ ...plan, coast })} />
          <RangeField label="X 轴修正" value={plan.correction.x} min={-1} max={1} step={.1}
            onChange={x => onPlan({ ...plan, correction: { ...plan.correction, x } })} />
          <RangeField label="Y 轴修正" value={plan.correction.y} min={-1} max={1} step={.1}
            onChange={y => onPlan({ ...plan, correction: { ...plan.correction, y } })} />
        </div>
        <div className="cooling-row">
          <RangeField label="冷机供电（调低 = 移电给充能）" value={coolingPct} min={25} max={100} step={1}
            onChange={value => onPlan({ ...plan, cooling: value / 100 })} />
          <p className="field-hint">按脉冲强度计的充能时段随之变化：冷机断电越多，点火充能越短，但货温升高、高温暴露延长。</p>
        </div>
        <label className="check"><input type="checkbox" checked={plan.guidedBrake}
          onChange={event => onPlan({ ...plan, guidedBrake: event.currentTarget.checked })} /> 交会制动</label>
      </fieldset>
      <div className="launch">
        <div aria-live="polite" className="launch-metric">
          <strong>{forecast ? round(cost) + ' u' : '—'}</strong>
          <span>{forecast ? '预计耗油 · ' + (dock ? formatTime(dock.time) + ' · ' : '') + RESULT_LABEL[forecast.result] : '接单后生成航迹'}</span>
          {firstBurn && <span className="charge-metric">首段充能 {firstBurn.chargeDuration.toFixed(1)} tick（脉冲 {firstBurn.pulse.toFixed(0)}）· 充能完成即点火 {formatTime(firstBurn.time)}</span>}
        </div>
        <button className="primary" disabled={!canLaunch} onClick={onLaunch}><Rocket size={17} /> 执行航程</button>
      </div>
    </div>
  </section>;
}
