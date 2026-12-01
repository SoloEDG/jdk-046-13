import type { ThermalSpec } from './types';

/**
 * 货箱热工参数（时间单位与航图 tick 一致，温度为 ℃ 量级的游戏化标度）。
 * 冷链医药对过热最敏感；矿物样本与耐压阀组可承受更高温度。
 */
export const THERMAL_SPECS: readonly ThermalSpec[] = [
  {
    cargoId: 'medicine',
    name: '冷链医药',
    initialTemp: 4,
    targetTemp: 4,
    dangerTemp: 8,
    heatRate: 0.5,
    coolRate: 0.42,
    damageBase: 0.16,
    damageExcess: 0.32,
    ruinDamage: 100,
  },
  {
    cargoId: 'cells',
    name: '聚变电芯',
    initialTemp: 22,
    targetTemp: 20,
    dangerTemp: 42,
    heatRate: 0.5,
    coolRate: 0.4,
    damageBase: 0.8,
    damageExcess: 1.1,
    ruinDamage: 100,
  },
  {
    cargoId: 'samples',
    name: '矿物样本',
    initialTemp: 18,
    targetTemp: 18,
    dangerTemp: 55,
    heatRate: 0.42,
    coolRate: 0.34,
    damageBase: 0.5,
    damageExcess: 0.8,
    ruinDamage: 100,
  },
  {
    cargoId: 'valves',
    name: '耐压阀组',
    initialTemp: 12,
    targetTemp: 12,
    dangerTemp: 70,
    heatRate: 0.3,
    coolRate: 0.3,
    damageBase: 0.3,
    damageExcess: 0.5,
    ruinDamage: 100,
  },
];

export const thermalSpec = (cargoId: string): ThermalSpec =>
  THERMAL_SPECS.find(item => item.cargoId === cargoId) ?? MEDICINE_SPEC;

export const MEDICINE_SPEC: ThermalSpec = THERMAL_SPECS[0];

/** 热积分步长（tick） */
export const THERMAL_DT = 0.25;
/** 温度曲线在 UI 上的抽点间隔（tick） */
export const TRACE_STEP = 0.5;
/** 损伤结算中，损伤达到该比例时运费归零并判货损 */
export const RUIN_PAYOUT_FLOOR = 0;
