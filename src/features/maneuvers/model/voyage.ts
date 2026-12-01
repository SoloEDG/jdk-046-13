import type { ActiveOrder, FlightEvent, FlightFrame, FlightPlan, FlightResult, Voyage } from '../../../shared/document';
import { add, scale } from '../../../shared/geometry';
import { HULL_MASS, loadMass, shipMass } from '../../cargo';
import { portState } from '../../orbits';
import { settleDock } from '../../orders';
import { evaluateThermal, temperatureAt } from '../../thermal/lib/thermal';
import { fuelFor, buildSchedule } from '../lib/burns';
import { canDock } from '../lib/capture';
import { ARRIVAL_TAIL, STEP } from './constants';

interface Input {
  id: number;
  order: ActiveOrder;
  plan: FlightPlan;
  cargoIds: readonly string[];
  time: number;
  fuel: number;
}

export function simulateVoyage({ id, order, plan, cargoIds, time, fuel }: Input): Voyage {
  const mass = shipMass(cargoIds);
  const schedule = buildSchedule(order, plan, time, mass);
  const burns = schedule;
  const launch = burns[0].time;
  const limit = launch + plan.coast + ARRIVAL_TAIL;
  let frame: FlightFrame = { time, ...portState(order.origin, time), fuel, mass };
  const frames: FlightFrame[] = [frame];
  const events: FlightEvent[] = [];
  let result: FlightResult = 'missed';
  let reward = 0;

  // 充能时段事件（充能完成时刻即点火时刻，点火事件本身保留）
  for (const burn of schedule) {
    events.push({
      time: burn.chargeStart,
      kind: 'charge',
      label: `充能开始 · ${burn.label}（脉冲 ${burn.pulse.toFixed(0)} / ${burn.chargeDuration.toFixed(1)}t）`,
    });
  }

  for (let next = time; next <= limit + STEP; ) {
    const dt = next - frame.time;
    const state = next <= launch ? portState(order.origin, next)
      : { position: add(frame.position, scale(frame.velocity, dt)), velocity: frame.velocity };
    frame = { ...frame, ...state, time: next };
    const burn = burns.find(item => Math.abs(item.time - next) < 1e-7);
    if (burn) {
      const cost = fuelFor(burn, frame.mass);
      if (cost > frame.fuel + 1e-7) {
        result = 'outOfFuel';
        events.push({ time: next, kind: 'miss', label: '点火失败 · 燃料不足' });
        frames.push(frame);
        break;
      }
      frame = { ...frame, fuel: Math.max(0, frame.fuel - cost), velocity: add(frame.velocity, burn.delta) };
      events.push({ time: next, kind: burn === burns[0] ? 'launch' : 'burn', label: `${burn.label} · 充能完成` });
    }
    if (next > launch && canDock(frame, order.target)) {
      ({ result, reward } = settleDock(order, cargoIds, next));
      const delivered = result === 'delivered';
      if (delivered) frame = { ...frame, mass: Math.max(HULL_MASS, frame.mass - loadMass(order.cargoIds)) };
      events.push({ time: next, kind: 'dock', label: delivered ? '交会 · 已卸货' : '交会 · 未交付' });
      frames.push(frame);
      break;
    }
    if (next >= limit) {
      events.push({ time: next, kind: 'miss', label: '错过交会 · 拖船返航' });
      frames.push(frame);
      break;
    }
    frames.push(frame);
    const upcoming = burns.find(item => item.time > next + 1e-7);
    next = Math.min(next + STEP, upcoming?.time ?? Infinity, limit);
  }

  // 热经历结算：遮光环境 + 充能供电分配 + 货温积分 → 累计危险时间与不可逆损伤
  const thermal = evaluateThermal({ order, plan, frames, schedule });
  const thermalFrames = frames.map(point => ({ ...point, temp: temperatureAt(thermal, point.time) }));

  if (result === 'delivered') {
    if (thermal.ruined) {
      result = 'damaged';
      reward = 0;
    } else {
      reward = thermal.payout;
    }
    const dockEvent = [...events].reverse().find(event => event.kind === 'dock');
    if (dockEvent) {
      dockEvent.label = thermal.ruined
        ? `交会 · 货样报废（损伤 ${thermal.damage.toFixed(0)}%）`
        : `交会 · 已签收（货损 ${thermal.damage.toFixed(0)}% · 结算 ${reward} CR）`;
    }
  }

  events.sort((a, b) => a.time - b.time);

  return { id, origin: order.origin, order, frames: thermalFrames, events, schedule, thermal, result, reward };
}
