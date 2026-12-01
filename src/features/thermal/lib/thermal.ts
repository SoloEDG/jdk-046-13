import type { ActiveOrder, FlightFrame, FlightPlan, ScheduledBurn } from '../../../shared/document';
import { blend } from '../../../shared/geometry';
import { environmentAt } from './environment';
import { planCooling } from './power';
import { MEDICINE_SPEC, THERMAL_DT, thermalSpec } from '../model/specs';
import type {
  CargoThermalSummary,
  ExposureSegment,
  PhaseThermalStat,
  RoutePhase,
  ThermalReport,
  ThermalSample,
  ThermalSpec,
} from '../model/types';

const PHASES: RoutePhase[] = ['wait', 'charge', 'coast', 'brake', 'dock'];

const emptyPhaseStats = (): Record<RoutePhase, PhaseThermalStat> => ({
  wait: { duration: 0, dangerTime: 0, shadowTime: 0, maxTemp: -Infinity },
  charge: { duration: 0, dangerTime: 0, shadowTime: 0, maxTemp: -Infinity },
  coast: { duration: 0, dangerTime: 0, shadowTime: 0, maxTemp: -Infinity },
  brake: { duration: 0, dangerTime: 0, shadowTime: 0, maxTemp: -Infinity },
  dock: { duration: 0, dangerTime: 0, shadowTime: 0, maxTemp: -Infinity },
});

/** 从航迹帧线性插值位置（与回放采样同一套插值语义） */
function positionAt(frames: readonly FlightFrame[], time: number) {
  if (time <= frames[0].time) return frames[0].position;
  const last = frames[frames.length - 1];
  if (time >= last.time) return last.position;
  const index = frames.findIndex(frame => frame.time >= time);
  if (index <= 0) return frames[0].position;
  const after = frames[index];
  const before = frames[index - 1];
  const fraction = (time - before.time) / (after.time - before.time);
  return blend(before.position, after.position, fraction);
}

/** 依据充能/点火计划把时刻归入航段相位 */
export function phaseAt(time: number, schedule: readonly ScheduledBurn[] | undefined): RoutePhase {
  if (!schedule || schedule.length === 0) return 'coast';
  const first = schedule[0];
  if (time < first.chargeStart) return 'wait';
  for (const burn of schedule) {
    if (time >= burn.chargeStart && time <= burn.time + 1e-9) return 'charge';
  }
  const lastBurn = schedule[schedule.length - 1];
  if (time >= lastBurn.time) return 'dock';
  return 'coast';
}

interface CargoRun {
  spec: ThermalSpec;
  samples: ThermalSample[];
  segments: ExposureSegment[];
  dangerTime: number;
  shadowTime: number;
  peakTemp: number;
  finalTemp: number;
  damage: number;
}

function integrateCargo(
  spec: ThermalSpec,
  order: ActiveOrder,
  cooling: number,
  frames: readonly FlightFrame[],
  schedule: readonly ScheduledBurn[] | undefined,
): CargoRun {
  const start = frames[0].time;
  const end = frames[frames.length - 1].time;
  const samples: ThermalSample[] = [];
  const segments: ExposureSegment[] = [];
  let temp = spec.initialTemp;
  let damage = 0;
  let dangerTime = 0;
  let shadowTime = 0;
  let peakTemp = temp;
  let active: ExposureSegment | null = null;
  let segmentIndex = 0;

  const steps = Math.max(1, Math.round((end - start) / THERMAL_DT));
  const dt = (end - start) / steps;

  const closeSegment = (endTime: number, endTemp: number) => {
    if (!active) return;
    active.end = endTime;
    active.endTemp = endTemp;
    active.duration = Math.max(0, active.end - active.start);
    segments.push(active);
    active = null;
  };

  for (let i = 0; i <= steps; i += 1) {
    const time = start + i * dt;
    const position = positionAt(frames, time);
    const env = environmentAt(position, time);
    const phase = phaseAt(time, schedule);

    if (i > 0) {
      // 显式积分：受热速率 × 环境因子 − 冷机制冷速率 × 供电比例
      const heatRate = spec.heatRate * env.heat;
      const coolRate = spec.coolRate * cooling;
      temp = Math.min(160, Math.max(-40, temp + dt * (heatRate - coolRate)));
    }

    const dangerous = temp > spec.dangerTemp;
    if (dangerous) {
      dangerTime += dt;
      const excess = temp - spec.dangerTemp;
      damage = Math.min(spec.ruinDamage, damage + dt * (spec.damageBase + spec.damageExcess * excess));
      if (!active) {
        active = {
          key: `${spec.cargoId}-seg-${segmentIndex++}`,
          start: time - dt,
          end: time,
          duration: 0,
          startTemp: temp,
          endTemp: temp,
          peakTemp: temp,
          peakExcess: excess,
          phase,
          shadowed: env.shadowed,
          shadowBody: env.body,
        };
      } else {
        active.end = time;
        active.endTemp = temp;
        active.peakTemp = Math.max(active.peakTemp, temp);
        active.peakExcess = Math.max(active.peakExcess, temp - spec.dangerTemp);
        if (env.shadowed) { active.shadowed = true; active.shadowBody = env.body; }
      }
    } else if (active) {
      closeSegment(time - dt, temp);
    }

    if (env.shadowed) shadowTime += dt;
    peakTemp = Math.max(peakTemp, temp);
    samples.push({ time, temp, heat: env.heat, shadowed: env.shadowed, shadowBody: env.body, phase });
  }
  if (active) closeSegment(end, temp);

  return { spec, samples, segments, dangerTime, shadowTime, peakTemp, finalTemp: temp, damage };
}

/**
 * 沿既有航迹预演货温、遮光与累计损伤。
 * 损伤是不可逆剂量：货温短暂回落到阈值以下不会扣减已积累损伤。
 */
export function evaluateThermal(input: {
  order: ActiveOrder;
  plan: FlightPlan;
  frames: readonly FlightFrame[];
  schedule?: readonly ScheduledBurn[];
}): ThermalReport {
  const { order, plan, frames, schedule } = input;
  const cooling = planCooling(plan);
  const cargoIds = order.cargoIds.length > 0 ? order.cargoIds : ['medicine'];

  const runs = cargoIds.map(id => integrateCargo(thermalSpec(id), order, cooling, frames, schedule));
  // 主监控货种：危险阈值最低（最敏感）的在途货
  const primary = runs.reduce((a, b) => (a.spec.dangerTemp <= b.spec.dangerTemp ? a : b), runs[0]);

  const span = frames[frames.length - 1].time - frames[0].time;
  const sampleDt = span / Math.max(1, Math.round(span / THERMAL_DT));
  const perCargo: Record<string, CargoThermalSummary> = {};
  const phaseStats = emptyPhaseStats();
  for (const run of runs) {
    perCargo[run.spec.cargoId] = {
      cargoId: run.spec.cargoId,
      name: run.spec.name,
      samples: run.samples,
      segments: run.segments,
      dangerTime: run.dangerTime,
      peakTemp: run.peakTemp,
      finalTemp: run.finalTemp,
      shadowTime: run.shadowTime,
      damage: run.damage,
    };
    for (const sample of run.samples) {
      const stat = phaseStats[sample.phase];
      stat.duration += sampleDt;
      stat.maxTemp = Math.max(stat.maxTemp, sample.temp);
      if (sample.temp > run.spec.dangerTemp) stat.dangerTime += sampleDt;
      if (sample.shadowed) stat.shadowTime += sampleDt;
    }
  }
  for (const phase of PHASES) {
    if (!Number.isFinite(phaseStats[phase].maxTemp)) phaseStats[phase].maxTemp = primary.spec.initialTemp;
  }

  const damage = Math.max(...runs.map(run => run.damage));
  const ruined = damage >= primary.spec.ruinDamage;
  const payoutFactor = ruined ? 0 : Math.max(0, 1 - damage / primary.spec.ruinDamage);
  const payout = Math.round(order.reward * payoutFactor);
  const chargeTime = (schedule ?? []).reduce((sum, burn) => sum + burn.chargeDuration, 0);

  return {
    primaryCargoId: primary.spec.cargoId,
    primaryName: primary.spec.name,
    trace: primary.samples.map(sample => ({ time: sample.time, temp: sample.temp })),
    samples: primary.samples,
    segments: primary.segments,
    dangerTime: primary.dangerTime,
    peakTemp: primary.peakTemp,
    finalTemp: primary.finalTemp,
    shadowTime: primary.shadowTime,
    damage,
    payoutFactor,
    payout,
    ruined,
    cooling,
    chargeTime,
    perCargo,
    phaseStats,
  };
}

/** 供航迹帧回填货温：在细粒度轨迹上插值 */
export function temperatureAt(report: ThermalReport, time: number): number {
  const trace = report.trace;
  if (time <= trace[0].time) return trace[0].temp;
  const last = trace[trace.length - 1];
  if (time >= last.time) return last.temp;
  const index = trace.findIndex(point => point.time >= time);
  if (index <= 0) return trace[0].temp;
  const before = trace[index - 1];
  const after = trace[index];
  const fraction = (time - before.time) / (after.time - before.time);
  return before.temp + (after.temp - before.temp) * fraction;
}

export const MEDICINE = MEDICINE_SPEC;
