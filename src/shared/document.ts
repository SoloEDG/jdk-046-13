import type { Vec } from './geometry';
import type { ThermalReport } from '../features/thermal/model/types';

export type PortId = 'dawn' | 'jade' | 'ember';

export interface Contract {
  id: string;
  title: string;
  origin: PortId;
  target: PortId;
  cargoIds: readonly string[];
  duration: number;
  reward: number;
}

export interface ActiveOrder extends Contract {
  deadline: number;
}

export interface FlightPlan {
  wait: number;
  coast: number;
  correction: Vec;
  guidedBrake: boolean;
  /** 冷机供电比例 0..1（缺省按 1 全功率制冷）；降低后电能移给脉冲充能 */
  cooling?: number;
}

export interface Burn {
  time: number;
  delta: Vec;
  label: string;
}

/** 点火前的脉冲充能记录：time 即充能完成（瞬时点火）时刻 */
export interface ScheduledBurn extends Burn {
  /** 脉冲强度（冲量当量 = |Δv| × 船重） */
  pulse: number;
  /** 充能时段起点 */
  chargeStart: number;
  /** 充能时段时长 */
  chargeDuration: number;
  /** 充能期间冷机供电比例 */
  cooling: number;
}

export interface FlightFrame {
  time: number;
  position: Vec;
  velocity: Vec;
  fuel: number;
  mass: number;
  /** 冷链货温（℃），由热模型回填 */
  temp?: number;
}

export interface FlightEvent {
  time: number;
  kind: 'launch' | 'burn' | 'charge' | 'dock' | 'miss';
  label: string;
}

export type FlightResult = 'delivered' | 'late' | 'missed' | 'outOfFuel' | 'incomplete' | 'damaged';

export interface Voyage {
  id: number;
  origin: PortId;
  order: ActiveOrder;
  frames: readonly FlightFrame[];
  events: readonly FlightEvent[];
  schedule?: readonly ScheduledBurn[];
  thermal?: ThermalReport;
  result: FlightResult;
  reward: number;
}

export interface Ship {
  port: PortId;
  fuel: number;
}
