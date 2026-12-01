import type { ActiveOrder, Burn, FlightPlan, ScheduledBurn } from '../../../shared/document';
import type { Vec } from '../../../shared/geometry';
import { add, length, scale, sub } from '../../../shared/geometry';
import { portState } from '../../orbits';
import { chargeDuration, planCooling, pulseIntensity } from '../../thermal/lib/power';

export function makeBurns(order: ActiveOrder, plan: FlightPlan, time: number): Burn[] {
  const launch = time + plan.wait;
  const approach = launch + plan.coast;
  const source = portState(order.origin, launch);
  const target = portState(order.target, approach);
  const transfer = add(scale(sub(target.position, source.position), 1 / plan.coast), plan.correction);
  const initial = { time: launch, delta: sub(transfer, source.velocity), label: '转移点火' };
  if (!plan.guidedBrake) return [initial];
  return [initial, { time: approach, delta: sub(target.velocity, transfer), label: '交会制动' }];
}

export const fuelFor = (burn: Burn, mass: number) => length(burn.delta) * mass * .29;

export function choosePlan(order: ActiveOrder, time: number, mass: number): FlightPlan {
  let best: FlightPlan = { wait: 0, coast: 24, correction: { x: 0, y: 0 }, guidedBrake: true, cooling: 1 };
  let minimum = Infinity;
  for (let wait = 0; wait <= 44; wait += 2) {
    for (let coast = 18; coast <= 92; coast += 2) {
      if (time + wait + coast > order.deadline) break;
      const plan = { ...best, wait, coast };
      const cost = makeBurns(order, plan, time).reduce((sum, burn) => sum + fuelFor(burn, mass), 0);
      if (cost >= minimum) continue;
      best = plan;
      minimum = cost;
    }
  }
  return best;
}

/**
 * 构建接入充能时段的点火计划：
 * - 第一段充能在出发等待结束后开始，充能完成时刻即转移点火时刻；
 * - 转移时长 coast 为两次点火之间的飞行时间，制动前的充能在滑行尾部完成；
 * - 充能时长按脉冲强度（Δv×船重）与冷机让渡的电能比例计算。
 * 点火时刻依赖随轨道运动的发射点，与充能时长耦合，用定点迭代收敛后再做一次一致化构建。
 */
export function buildSchedule(order: ActiveOrder, plan: FlightPlan, time: number, mass: number): ScheduledBurn[] {
  const cooling = planCooling(plan);
  const chargeStart1 = time + plan.wait;

  // 定点求转移点火时刻 t1 = chargeStart1 + chargeDuration(delta1(t1))
  let ignition1 = chargeStart1;
  for (let iteration = 0; iteration < 8; iteration += 1) {
    const source = portState(order.origin, ignition1);
    const brakeGuess = ignition1 + plan.coast;
    const target = portState(order.target, brakeGuess);
    const transfer = add(scale(sub(target.position, source.position), 1 / plan.coast), plan.correction);
    const delta1 = sub(transfer, source.velocity);
    const nextIgnition = chargeStart1 + chargeDuration(delta1, mass, cooling);
    if (Math.abs(nextIgnition - ignition1) < 1e-7) { ignition1 = nextIgnition; break; }
    ignition1 = nextIgnition;
  }

  // 以收敛后的点火时刻做一次完全一致的几何构建
  const source = portState(order.origin, ignition1);
  const brake = ignition1 + plan.coast;
  const target = portState(order.target, brake);
  const transfer = add(scale(sub(target.position, source.position), 1 / plan.coast), plan.correction);
  const delta1 = sub(transfer, source.velocity);
  const duration1 = chargeDuration(delta1, mass, cooling);
  const actualIgnition1 = chargeStart1 + duration1;
  const first: ScheduledBurn = {
    time: actualIgnition1,
    delta: delta1,
    label: '转移点火',
    pulse: pulseIntensity(delta1, mass),
    chargeStart: chargeStart1,
    chargeDuration: duration1,
    cooling,
  };
  if (!plan.guidedBrake) return [first];

  const delta2 = sub(target.velocity, transfer);
  const duration2 = chargeDuration(delta2, mass, cooling);
  const second: ScheduledBurn = {
    time: brake,
    delta: delta2,
    label: '交会制动',
    pulse: pulseIntensity(delta2, mass),
    chargeStart: brake - duration2,
    chargeDuration: duration2,
    cooling,
  };
  return [first, second];
}
