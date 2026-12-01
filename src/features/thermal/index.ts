export { ThermalPanel } from './ui/ThermalPanel';
export { ThermalTimeline } from './ui/ThermalTimeline';
export { ThermalChart } from './ui/ThermalChart';
export { ShowcaseCompare } from './ui/ShowcaseCompare';
export { buildShowcasePair, compareHistories, PHASE_LABEL } from './lib/compare';
export { evaluateThermal, temperatureAt, phaseAt } from './lib/thermal';
export { environmentAt, shadowAt, shadowCones, stellarFlux } from './lib/environment';
export { chargeDuration, chargeRate, planCooling, pulseIntensity, COOLING_MIN, COOLING_MAX } from './lib/power';
export { THERMAL_SPECS, thermalSpec, MEDICINE_SPEC } from './model/specs';
export type {
  ThermalReport,
  ThermalSample,
  ExposureSegment,
  CargoThermalSummary,
  PhaseThermalStat,
  RoutePhase,
  SegmentDelta,
  ShowcasePair,
  ThermalSpec,
} from './model/types';
