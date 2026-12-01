import { cargo, HOLD_LIMIT, HULL_MASS } from '../model/catalog';

export const loadMass = (ids: readonly string[]) => ids.reduce((mass, id) => mass + cargo(id).mass, 0);
export const shipMass = (ids: readonly string[]) => HULL_MASS + loadMass(ids);

export function toggleCargo(ids: readonly string[], id: string): readonly string[] {
  if (ids.includes(id)) return ids.filter(value => value !== id);
  if (loadMass(ids) + cargo(id).mass > HOLD_LIMIT) return ids;
  return [...ids, id];
}

/** 确保订单必需货种已在货舱内（受货舱上限约束），用于一键执行对照航次 */
export function ensureRequiredCargo(ids: readonly string[], required: readonly string[]): readonly string[] {
  let next = [...ids];
  for (const id of required) {
    if (next.includes(id)) continue;
    if (loadMass(next) + cargo(id).mass > HOLD_LIMIT) continue;
    next = [...next, id];
  }
  return next;
}
