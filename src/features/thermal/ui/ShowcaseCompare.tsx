import { useMemo } from 'react';
import { ArrowRightLeft, Check, Crosshair, Rocket, SlidersHorizontal } from 'lucide-react';
import type { FlightPlan, Voyage } from '../../../shared/document';
import { formatTime } from '../../../shared/time';
import { buildShowcasePair } from '../lib/compare';
import type { ShowcasePair } from '../model/types';
import { ThermalChart } from './ThermalChart';

interface Props {
  locked: boolean;
  onLoadPlan: (plan: FlightPlan) => void;
  onLaunchPlan: (plan: FlightPlan) => void;
}

function arrivalOf(voyage: Voyage): number {
  return voyage.events.find(event => event.kind === 'dock')?.time ?? voyage.frames.at(-1)!.time;
}

function PairCard({ side, title, subtitle, voyage, plan, accent, locked, onLoad, onLaunch }: {
  side: 'A' | 'B';
  title: string;
  subtitle: string;
  voyage: Voyage;
  plan: FlightPlan;
  accent: 'mint' | 'amber';
  locked: boolean;
  onLoad: () => void;
  onLaunch: () => void;
}) {
  const report = voyage.thermal!;
  const arrival = arrivalOf(voyage);
  const first = voyage.schedule?.[0];
  return <article className={`pair-card ${accent}`}>
    <div className="pair-card-head">
      <div className="pair-tag">{side}</div>
      <div className="pair-title"><strong>{title}</strong><span>{subtitle}</span></div>
      <div className="pair-payout"><span>按损伤结算</span><strong>{voyage.reward} CR</strong></div>
    </div>
    <div className="pair-plan">
      <span>出发等待 <strong>{plan.wait.toFixed(1)}</strong></span>
      <span>转移时长 <strong>{plan.coast.toFixed(1)}</strong></span>
      <span>冷机功率 <strong>{Math.round((plan.cooling ?? 1) * 100)}%</strong></span>
      <span>首充能 <strong>{(first?.chargeDuration ?? 0).toFixed(1)}t</strong></span>
    </div>
    <ThermalChart report={report} height={124} />
    <div className="pair-metrics">
      <div><span>到达时间</span><strong>{formatTime(arrival)}</strong></div>
      <div><span>终温</span><strong>{report.finalTemp.toFixed(1)}℃</strong></div>
      <div><span>危险累计</span><strong className={report.dangerTime > 0 ? 'hot' : ''}>{report.dangerTime.toFixed(1)}t</strong></div>
      <div><span>峰值货温</span><strong className={report.peakTemp > 8 ? 'hot' : ''}>{report.peakTemp.toFixed(1)}℃</strong></div>
      <div><span>累计损伤</span><strong className={report.damage > 20 ? 'hot' : ''}>{report.damage.toFixed(0)}%</strong></div>
      <div><span>高温段数</span><strong>{report.segments.length}</strong></div>
    </div>
    <div className="pair-actions">
      <button type="button" disabled={locked} onClick={onLoad}><SlidersHorizontal size={14} /> 载入方案</button>
      <button type="button" className="primary" disabled={locked} onClick={onLaunch}><Rocket size={15} /> 执行航次 {side}</button>
    </div>
  </article>;
}

export function ShowcaseCompare({ locked, onLoadPlan, onLaunchPlan }: Props) {
  const pair: ShowcasePair | null = useMemo(() => {
    try { return buildShowcasePair(); } catch { return null; }
  }, []);

  if (!pair) return null;
  const arrivalA = arrivalOf(pair.a);
  const arrivalB = arrivalOf(pair.b);
  const tempA = pair.a.thermal!.finalTemp;
  const tempB = pair.b.thermal!.finalTemp;
  const visibleDeltas = pair.deltas.filter(delta => delta.kind !== 'same' && Math.abs(delta.deltaDuration) >= 0.4);

  return <section className="panel showcase">
    <div className="panel-head">
      <h2><ArrowRightLeft size={16} /> 热经历对照航次 · 翡翠医疗补给</h2>
      <span className="meta">MATCHED A/B</span>
    </div>
    <div className="panel-body">
      <div className="match-banner">
        <Check size={15} />
        <span>两条航次<strong>到达时间相同</strong>（{formatTime(arrivalA)} / {formatTime(arrivalB)}，差 {Math.abs(arrivalA - arrivalB).toFixed(2)} tick）、
          <strong>终温相同</strong>（{tempA.toFixed(1)}℃ / {tempB.toFixed(1)}℃），但危险温度累计与不可逆损伤不同，故按实际损伤分别结算
          <strong className="hot"> {pair.a.reward} CR ／ {pair.b.reward} CR</strong>。</span>
      </div>
      <div className="pair-grid">
        <PairCard side="A" title="早发 · 长转移" subtitle="等待 0 tick，穿越内圈强日照航段" voyage={pair.a} plan={pair.plans.a} accent="amber"
          locked={locked} onLoad={() => onLoadPlan(pair.plans.a)} onLaunch={() => onLaunchPlan(pair.plans.a)} />
        <PairCard side="B" title="晚发 · 短转移" subtitle="等待 30 tick，到达时刻由缩短转移补齐" voyage={pair.b} plan={pair.plans.b} accent="mint"
          locked={locked} onLoad={() => onLoadPlan(pair.plans.b)} onLaunch={() => onLaunchPlan(pair.plans.b)} />
      </div>
      <div className="delta-block">
        <div className="delta-head"><Crosshair size={14} /> 改变出发等待后，被缩短的暴露段（在「航程回放」中点击对应暴露段可定位）</div>
        <div className="delta-list">
          {visibleDeltas.map(delta => <div key={delta.key} className={'delta-row ' + delta.kind}>
            <span className={'delta-badge ' + delta.kind}>{delta.kind === 'shortened' ? '缩短' : delta.kind === 'removed' ? '消失' : delta.kind === 'extended' ? '延长' : '新增'}</span>
            <span className="delta-text">{delta.text}</span>
          </div>)}
        </div>
        <p className="field-hint">{pair.headline}。短暂降温只会让曲线回落，已积累的损伤与扣减不会消失。</p>
      </div>
    </div>
  </section>;
}
