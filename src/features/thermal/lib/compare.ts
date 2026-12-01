import type { FlightPlan, Voyage } from '../../../shared/document';
import { FUEL_CAPACITY } from '../../maneuvers/model/constants';
import { simulateVoyage } from '../../maneuvers/model/voyage';
import { CONTRACTS } from '../../orders/model/contracts';
import { acceptOrder } from '../../orders/model/settlement';
import type { ExposureSegment, RoutePhase, SegmentDelta, ShowcasePair } from '../model/types';

export const PHASE_LABEL: Record<RoutePhase, string> = {
  wait: '出发等待',
  charge: '脉冲充能',
  coast: '转移滑行',
  brake: '交会制动',
  dock: '到港停靠',
};

const round1 = (n: number) => Math.round(n * 10) / 10;

function segmentDelta(index: number, phase: RoutePhase, a: ExposureSegment | null, b: ExposureSegment | null): SegmentDelta {
  const aDuration = a?.duration ?? 0;
  const bDuration = b?.duration ?? 0;
  const deltaDuration = round1(bDuration - aDuration);
  let kind: SegmentDelta['kind'] = 'same';
  if (a && !b) kind = 'removed';
  else if (!a && b) kind = 'added';
  else if (deltaDuration <= -0.5) kind = 'shortened';
  else if (deltaDuration >= 0.5) kind = 'extended';
  const text = a && b
    ? `${PHASE_LABEL[phase]}段 #${index + 1}：T+${a.start.toFixed(1)}–T+${a.end.toFixed(1)} 暴露 ${a.duration.toFixed(1)} → T+${b.start.toFixed(1)}–T+${b.end.toFixed(1)} 为 ${b.duration.toFixed(1)} tick（${deltaDuration <= 0 ? '缩短' : '延长'} ${Math.abs(deltaDuration).toFixed(1)}）`
    : a
      ? `${PHASE_LABEL[phase]}段 #${index + 1}：T+${a.start.toFixed(1)}–T+${a.end.toFixed(1)} 的 ${a.duration.toFixed(1)} tick 高温暴露在 B 航次中消失`
      : `${PHASE_LABEL[phase]}段 #${index + 1}：B 航次新增 T+${b!.start.toFixed(1)}–T+${b!.end.toFixed(1)} 高温暴露 ${b!.duration.toFixed(1)} tick`;
  return { key: `${phase}-${index}`, phase, index, a, b, deltaDuration, kind, text };
}

/** 逐段对齐两条航次的危险温度暴露，定位等待调整后被缩短的段 */
export function compareHistories(a: Voyage, b: Voyage): SegmentDelta[] {
  const sa = a.thermal?.segments ?? [];
  const sb = b.thermal?.segments ?? [];
  const count = Math.max(sa.length, sb.length);
  const deltas: SegmentDelta[] = [];
  for (let i = 0; i < count; i += 1) {
    const segA = sa[i] ?? null;
    const segB = sb[i] ?? null;
    const phase = segA?.phase ?? segB?.phase ?? 'coast';
    deltas.push(segmentDelta(i, phase, segA, segB));
  }
  return deltas;
}

interface Candidate {
  plan: FlightPlan;
  voyage: Voyage;
  arrival: number;
  finalTemp: number;
  dangerTime: number;
  damage: number;
  payout: number;
}

const MED_CONTRACT = CONTRACTS.find(contract => contract.id === 'med')!;

function simulateCandidate(time: number, fuel: number, cargoIds: readonly string[], plan: FlightPlan): Candidate | null {
  const order = acceptOrder(MED_CONTRACT, time);
  const voyage = simulateVoyage({ id: 1, order, plan, cargoIds, time, fuel });
  const thermal = voyage.thermal;
  const dock = voyage.events.find(event => event.kind === 'dock');
  if (!thermal || !dock) return null;
  if (voyage.result !== 'delivered') return null;
  return {
    plan,
    voyage,
    arrival: dock.time,
    finalTemp: thermal.finalTemp,
    dangerTime: thermal.dangerTime,
    damage: thermal.damage,
    payout: voyage.reward,
  };
}

/** 复合对齐误差：到达时刻权重 1，终温权重 2（℃） */
function alignmentError(candidate: Candidate, targetArrival: number, targetTemp: number) {
  return Math.abs(candidate.arrival - targetArrival) + Math.abs(candidate.finalTemp - targetTemp) * 2;
}

/**
 * 联合微调 B 的 coast 与 cooling，使到达时刻与终温同时对齐 A：
 * - coast 主要线性决定到达时刻（coast 增大 → 到达推后）；
 * - cooling 增大 → 制冷更强 → 终温更低。
 * 先按误差反馈，再做小步坐标下降抛光，保留复合误差最小的候选。
 */
function refineMatch(
  base: Candidate,
  targetArrival: number,
  targetTemp: number,
  time: number,
  fuel: number,
  cargoIds: readonly string[],
): Candidate {
  let plan: FlightPlan = { ...base.plan };
  let best = base;
  let bestError = alignmentError(base, targetArrival, targetTemp);

  const consider = (next: FlightPlan): Candidate | null => {
    const candidate = simulateCandidate(time, fuel, cargoIds, next);
    if (!candidate) return null;
    const error = alignmentError(candidate, targetArrival, targetTemp);
    if (error < bestError - 1e-9) { bestError = error; best = candidate; }
    return candidate;
  };

  for (let i = 0; i < 18; i += 1) {
    const candidate = consider(plan);
    if (!candidate) break;
    const arrivalError = candidate.arrival - targetArrival;
    const tempError = candidate.finalTemp - targetTemp;
    if (Math.abs(arrivalError) < 0.02 && Math.abs(tempError) < 0.05) break;
    plan = { ...plan, coast: Math.max(12, Math.min(98, plan.coast - arrivalError)) };
    const cooling = Math.min(1, Math.max(0.25, (plan.cooling ?? 1) + tempError * 0.05));
    plan = { ...plan, cooling: Math.round(cooling * 100) / 100 };
  }

  // 坐标下降抛光：围绕当前最优计划分别微调 coast / cooling
  let polishedPlan: FlightPlan = { ...best.plan };
  for (const coastStep of [0.25, 0.05]) {
    for (const coolingStep of [0.02, 0.005]) {
      let improved = true;
      while (improved) {
        improved = false;
        const trials: FlightPlan[] = [
          { ...polishedPlan, coast: Math.max(12, polishedPlan.coast + coastStep) },
          { ...polishedPlan, coast: Math.min(98, polishedPlan.coast - coastStep) },
          { ...polishedPlan, cooling: Math.min(1, Math.max(0.25, Math.round(((polishedPlan.cooling ?? 1) + coolingStep) * 1000) / 1000)) },
          { ...polishedPlan, cooling: Math.min(1, Math.max(0.25, Math.round(((polishedPlan.cooling ?? 1) - coolingStep) * 1000) / 1000)) },
        ];
        for (const trial of trials) {
          const before = bestError;
          consider(trial);
          if (bestError < before - 1e-9) {
            polishedPlan = trial;
            improved = true;
          }
        }
      }
    }
  }
  return best;
}

export interface ShowcaseOptions {
  time?: number;
  fuel?: number;
  cargoIds?: readonly string[];
}

let cachedPair: ShowcasePair | null = null;

/**
 * 构造题目要求的两条对照航次：
 * 到达时间相同、终温相同，但热经历（危险累计时间 / 损伤）不同，
 * 并由同一套热结算分别给出运费。搜索“短等待·长转移”与
 * “长等待·短转移”两族方案，再连续微调 coast/cooling 对齐终点。
 * 结果在模块内缓存（参数固定为翡翠医疗补给首航场景）。
 */
export function buildShowcasePair(options: ShowcaseOptions = {}): ShowcasePair {
  const time = options.time ?? 0;
  const fuel = options.fuel ?? FUEL_CAPACITY;
  const cargoIds = options.cargoIds ?? ['medicine'];
  if (time === 0 && fuel === FUEL_CAPACITY && cargoIds.length === 1 && cargoIds[0] === 'medicine' && cachedPair) {
    return cachedPair;
  }

  const corrections = [{ x: 0, y: 0 }];
  const makePlan = (wait: number, coast: number, cooling: number): FlightPlan => ({
    wait, coast, correction: corrections[0], guidedBrake: true, cooling,
  });

  // A 族：短出发等待 + 较长转移，长时间处于内圈强日照航段
  const familyA: Candidate[] = [];
  for (let wait = 0; wait <= 10; wait += 2) {
    for (let coast = 30; coast <= 54; coast += 2) {
      for (const cooling of [0.9, 1]) {
        const candidate = simulateCandidate(time, fuel, cargoIds, makePlan(wait, coast, cooling));
        if (candidate) familyA.push(candidate);
      }
    }
  }
  // B 族：较长出发等待 + 较短转移，等待/充能时刻移入不同热环境
  const familyB: Candidate[] = [];
  for (let wait = 12; wait <= 30; wait += 2) {
    for (let coast = 18; coast <= 40; coast += 2) {
      for (const cooling of [0.55, 0.7, 0.85, 1]) {
        const candidate = simulateCandidate(time, fuel, cargoIds, makePlan(wait, coast, cooling));
        if (candidate) familyB.push(candidate);
      }
    }
  }

  let bestPair: { a: Candidate; b: Candidate; score: number } | null = null;
  for (const a of familyA) {
    for (const b of familyB) {
      const arrivalGap = Math.abs(a.arrival - b.arrival);
      const tempGap = Math.abs(a.finalTemp - b.finalTemp);
      if (arrivalGap > 1.2 || tempGap > 0.8) continue;
      const damageContrast = Math.abs(a.damage - b.damage);
      const dangerContrast = Math.abs(a.dangerTime - b.dangerTime);
      if (damageContrast < 10 || dangerContrast < 4) continue;
      // 偏好：等待差更大、终点对齐更紧、损伤对比更强、且存在被缩短的暴露段
      const deltas = compareHistories(a.voyage, b.voyage);
      const shortened = deltas.filter(d => d.kind === 'shortened' || d.kind === 'removed')
        .reduce((sum, d) => sum + Math.abs(d.deltaDuration), 0);
      const waitGap = b.plan.wait - a.plan.wait;
      const score = damageContrast * 2 + dangerContrast + shortened * 3 + waitGap - arrivalGap * 4 - tempGap * 6;
      if (!bestPair || score > bestPair.score) bestPair = { a, b, score };
    }
  }

  // 兜底：放宽约束取损伤对比最强的一对
  if (!bestPair) {
    for (const a of familyA) {
      for (const b of familyB) {
        const score = Math.abs(a.damage - b.damage) + Math.abs(a.dangerTime - b.dangerTime);
        if (!bestPair || score > bestPair.score) bestPair = { a, b, score };
      }
    }
  }
  if (!bestPair) throw new Error('未能构造对照航次：没有可行的翡翠医疗补给方案');

  let a = bestPair.a;
  let b = bestPair.b;
  // 联合微调 B 的转移时长与冷机供电，对齐 A 的到达时刻与终温
  b = refineMatch(b, a.arrival, a.finalTemp, time, fuel, cargoIds);

  const deltas = compareHistories(a.voyage, b.voyage);
  const shortenedDelta = deltas
    .filter(d => d.kind === 'shortened' || d.kind === 'removed')
    .sort((x, y) => Math.abs(y.deltaDuration) - Math.abs(x.deltaDuration))[0];
  const headline = shortenedDelta
    ? `出发等待 ${a.plan.wait.toFixed(1)} → ${b.plan.wait.toFixed(1)} tick、转移 ${a.plan.coast.toFixed(1)} → ${b.plan.coast.toFixed(1)}：${shortenedDelta.text}`
    : `两条航次到达 T+${a.arrival.toFixed(1)} 且终温 ${a.finalTemp.toFixed(1)}℃ 相同，危险累计 ${a.dangerTime.toFixed(1)} → ${b.dangerTime.toFixed(1)} tick，按损伤分别结算 ${a.payout} / ${b.payout} CR`;

  const pair: ShowcasePair = {
    a: a.voyage,
    b: b.voyage,
    plans: { a: a.plan, b: b.plan },
    deltas,
    headline,
  };
  if (time === 0 && fuel === FUEL_CAPACITY && cargoIds.length === 1 && cargoIds[0] === 'medicine') {
    cachedPair = pair;
  }
  return pair;
}

/** 从对照航次中取出某条航次对应的计划（搜索时未挂在 Voyage 上，按参数重建） */
export function planForPairSide(pair: ShowcasePair, side: 'a' | 'b'): FlightPlan {
  const voyage = side === 'a' ? pair.a : pair.b;
  const first = voyage.schedule?.[0];
  // schedule 记录了冷却与时刻；等待 = 首段充能起点 - 航次起点
  const wait = first ? first.chargeStart - voyage.frames[0].time : 0;
  const cooling = first?.cooling ?? 1;
  const coast = first ? voyage.schedule![voyage.schedule!.length - 1].time - first.time : 38;
  return { wait: round1(wait), coast: round1(coast), correction: { x: 0, y: 0 }, guidedBrake: true, cooling };
}
