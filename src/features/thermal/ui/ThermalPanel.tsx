import { useMemo } from 'react';
import { AlertTriangle, MoonStar, Snowflake, Thermometer, Zap } from 'lucide-react';
import type { ActiveOrder, FlightPlan, Voyage } from '../../../shared/document';
import { round } from '../../../shared/geometry';
import { simulateVoyage } from '../../maneuvers/model/voyage';
import { ThermalChart } from './ThermalChart';

interface Props {
  order: ActiveOrder | null;
  plan: FlightPlan;
  forecast: Voyage | null;
  time: number;
  fuel: number;
  cargoIds: readonly string[];
  locked: boolean;
}

interface VariantRow {
  cooling: number;
  charge1: number;
  arrival: number | null;
  danger: number;
  damage: number;
  reward: number;
  result: string;
}

const COOLING_VARIANTS = [1, 0.75, 0.5];

export function ThermalPanel({ order, plan, forecast, time, fuel, cargoIds, locked }: Props) {
  const report = forecast?.thermal ?? null;

  const variants = useMemo<VariantRow[]>(() => {
    if (!order) return [];
    return COOLING_VARIANTS.map(cooling => {
      const candidate = simulateVoyage({
        id: 0, order, plan: { ...plan, cooling }, cargoIds, time, fuel,
      });
      const dock = candidate.events.find(event => event.kind === 'dock');
      return {
        cooling,
        charge1: candidate.schedule?.[0]?.chargeDuration ?? 0,
        arrival: dock ? dock.time : null,
        danger: candidate.thermal?.dangerTime ?? 0,
        damage: candidate.thermal?.damage ?? 0,
        reward: candidate.reward,
        result: candidate.result,
      };
    });
  }, [order, plan, time, fuel, cargoIds]);

  const activeCooling = Math.round((plan.cooling ?? 1) * 100);

  return <section className="panel thermal-panel">
    <div className="panel-head"><h2><Thermometer size={16} /> 冷链热控</h2><span className="meta">THERMAL</span></div>
    <div className="panel-body">
      {!order || !report ? <p className="empty">接单并装入冷链医药后，这里会把遮光、充能与货温接入路线预演。</p> : <>
        <div className="thermal-summary">
          <div><span>预计终温</span><strong className={report.finalTemp > 8 ? 'hot' : 'cool'}>{round(report.finalTemp)}℃</strong></div>
          <div><span>峰值货温</span><strong className={report.peakTemp > 8 ? 'hot' : ''}>{round(report.peakTemp)}℃</strong></div>
          <div><span>危险累计</span><strong className={report.dangerTime > 0 ? 'hot' : 'cool'}>{round(report.dangerTime)}t</strong></div>
          <div><span>累计损伤</span><strong className={report.damage > 20 ? 'hot' : 'cool'}>{round(report.damage, 0)}%</strong></div>
        </div>
        <ThermalChart report={report} height={140} compact />
        <div className="thermal-settle">
          <Snowflake size={14} />
          <span>按实际损伤结算</span>
          <strong className={report.ruined ? 'hot' : ''}>{forecast?.result === 'damaged' ? '货样报废 · 0 CR' : `${forecast?.reward ?? report.payout} CR`}</strong>
        </div>
        {report.ruined && <div className="thermal-warn"><AlertTriangle size={13} /> 损伤已达报废阈值，调整等待或冷机供电后再发射。</div>}
        <div className="charge-line">
          <Zap size={13} />
          <span>首段充能 <strong>{round(report.chargeTime > 0 ? (forecast?.schedule?.[0]?.chargeDuration ?? 0) : 0)} tick</strong>（脉冲 {round(forecast?.schedule?.[0]?.pulse ?? 0, 0)}）· 充能完成于 T+{round(forecast?.schedule?.[0]?.time ?? 0)}</span>
        </div>
        <div className="tradeoff">
          <div className="tradeoff-head"><span>冷机供电 → 充能 / 热暴露权衡</span><span className="meta">当前 {activeCooling}%</span></div>
          <table className="tradeoff-table">
            <thead><tr><th>冷机</th><th>首充能</th><th>到达</th><th>危险时间</th><th>损伤</th><th>结算</th></tr></thead>
            <tbody>
              {variants.map(row => <tr key={row.cooling} className={Math.abs(row.cooling - (plan.cooling ?? 1)) < 0.01 ? 'active' : ''}>
                <td>{Math.round(row.cooling * 100)}%</td>
                <td>{row.charge1.toFixed(1)}t</td>
                <td>{row.arrival === null ? '—' : `T+${row.arrival.toFixed(0)}`}</td>
                <td className={row.danger > 0 ? 'hot' : ''}>{row.danger.toFixed(1)}t</td>
                <td className={row.damage > 20 ? 'hot' : ''}>{row.damage.toFixed(0)}%</td>
                <td>{row.result === 'delivered' ? `${row.reward}` : row.result}</td>
              </tr>)}
            </tbody>
          </table>
          <p className="field-hint">把冷机电能移给脉冲充能可缩短充能，但制冷减弱会延长高温暴露；阴影中受热骤降，可适度下调冷机功率。</p>
        </div>
        {report.shadowTime > 0
          ? <div className="shadow-note"><MoonStar size={13} /> 航段穿过星体阴影 {report.shadowTime.toFixed(1)} tick，日照受热已按阴影衰减计入货温；可下调冷机功率缩短充能。</div>
          : <div className="shadow-note muted"><MoonStar size={13} /> 本航次未进入星体阴影锥；日照按距恒星距离衰减，阴影锥已绘于星图。</div>}
      </>}
    </div>
  </section>;
}
