import type { FlightPlan } from '../../../shared/document';
import type { Vec } from '../../../shared/geometry';
import { length } from '../../../shared/geometry';

/** 冷机供电比例允许区间（滑杆范围） */
export const COOLING_MIN = 0.25;
export const COOLING_MAX = 1;

/** 每次瞬时点火前至少预留的充能时段（tick） */
export const CHARGE_LEAD = 1.0;
/** 充能速率基准：脉冲强度（冲量当量）除以该速率得到充能时长 */
export const CHARGE_RATE_BASE = 26;
/** 把冷机供电全部移给脉冲充能时，充能速率的最大提升比例 */
export const CHARGE_DIVERSION_BOOST = 1.5;

export function clampCooling(value: number | undefined): number {
  if (value === undefined || Number.isNaN(value)) return COOLING_MAX;
  return Math.min(COOLING_MAX, Math.max(COOLING_MIN, value));
}

export const planCooling = (plan: FlightPlan): number => clampCooling(plan.cooling);

/**
 * 脉冲强度：与点火 Δv 和船重相关的冲量当量，
 * 既有燃料消耗按同一量纲缩放，充能时段“按脉冲强度计”。
 */
export function pulseIntensity(delta: Vec, mass: number): number {
  return length(delta) * mass;
}

/** 脉冲充能速率随电能分配变化：移走冷机电能 → 充能更快 */
export function chargeRate(cooling: number): number {
  const diverted = 1 - clampCooling(cooling);
  return CHARGE_RATE_BASE * (1 + diverted * CHARGE_DIVERSION_BOOST);
}

/**
 * 单次点火前的充能时段长度。
 * 冷机分得的电能越少（cooling 越小），充能越短，但制冷随之减弱。
 */
export function chargeDuration(delta: Vec, mass: number, cooling: number): number {
  const pulse = pulseIntensity(delta, mass);
  return CHARGE_LEAD + pulse / chargeRate(cooling);
}

/** 冷机实际制冷能力系数（与供电比例线性） */
export const chillerOutput = (cooling: number): number => clampCooling(cooling);
