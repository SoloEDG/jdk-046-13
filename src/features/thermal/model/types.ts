import type { FlightPlan, PortId, Voyage } from '../../../shared/document';

/** 航段相位：用于把温度曲线切分为可定位的暴露段 */
export type RoutePhase = 'wait' | 'charge' | 'coast' | 'brake' | 'dock';

export interface ThermalSpec {
  /** 对应 cargo catalog 的 id */
  cargoId: string;
  name: string;
  /** 入舱时的货温（℃） */
  initialTemp: number;
  /** 冷机维持的目标温度（℃） */
  targetTemp: number;
  /** 危险温度阈值：货温超过该值即计入危险累计 */
  dangerTemp: number;
  /** 满日照（heatFactor=1）时的升温速率 ℃/tick */
  heatRate: number;
  /** 冷机全功率时的降温速率 ℃/tick */
  coolRate: number;
  /** 每 tick 危险暴露的基础损伤点 */
  damageBase: number;
  /** 每 tick、每超阈值 1℃ 的附加损伤点 */
  damageExcess: number;
  /** 损伤达到该值视为货样报废 */
  ruinDamage: number;
}

export interface ThermalSample {
  time: number;
  temp: number;
  /** 环境受热因子（径向日照 × 遮光衰减） */
  heat: number;
  shadowed: boolean;
  shadowBody: PortId | null;
  phase: RoutePhase;
}

/** 一段连续的危险温度暴露（T > dangerTemp） */
export interface ExposureSegment {
  key: string;
  start: number;
  end: number;
  duration: number;
  startTemp: number;
  endTemp: number;
  peakTemp: number;
  peakExcess: number;
  phase: RoutePhase;
  shadowed: boolean;
  shadowBody: PortId | null;
}

export interface CargoThermalSummary {
  cargoId: string;
  name: string;
  samples: ThermalSample[];
  segments: ExposureSegment[];
  dangerTime: number;
  peakTemp: number;
  finalTemp: number;
  shadowTime: number;
  damage: number;
}

export interface ThermalReport {
  /** 主监控货种（订单中最敏感的货） */
  primaryCargoId: string;
  primaryName: string;
  /** 细粒度温度轨迹（主货种），供曲线图使用 */
  trace: { time: number; temp: number }[];
  samples: ThermalSample[];
  segments: ExposureSegment[];
  /** 危险温度下的累计时间（tick）——短暂降温不会扣减 */
  dangerTime: number;
  peakTemp: number;
  finalTemp: number;
  /** 阴影中累计时间 */
  shadowTime: number;
  /** 累计不可逆损伤 0..ruinDamage */
  damage: number;
  /** 结算系数 0..1（按实际损伤） */
  payoutFactor: number;
  /** 按合同运费与损伤折算后的结算金额 */
  payout: number;
  /** 是否达到报废 */
  ruined: boolean;
  cooling: number;
  /** 全部充能时段总时长 */
  chargeTime: number;
  perCargo: Record<string, CargoThermalSummary>;
  /** 各相位的暴露统计，用于定位被缩短的段 */
  phaseStats: Record<RoutePhase, PhaseThermalStat>;
}

export interface PhaseThermalStat {
  duration: number;
  dangerTime: number;
  shadowTime: number;
  maxTemp: number;
}

/** 两条航次热经历的逐段对照 */
export interface SegmentDelta {
  key: string;
  phase: RoutePhase;
  index: number;
  a: ExposureSegment | null;
  b: ExposureSegment | null;
  /** B 相对 A 的时长变化（负=被缩短） */
  deltaDuration: number;
  kind: 'shortened' | 'extended' | 'removed' | 'added' | 'same';
  text: string;
}

export interface ShowcasePair {
  a: Voyage;
  b: Voyage;
  plans: { a: FlightPlan; b: FlightPlan };
  deltas: SegmentDelta[];
  headline: string;
}
