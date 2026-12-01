import type { PortId } from '../../../shared/document';
import type { Vec } from '../../../shared/geometry';
import { length, scale, sub } from '../../../shared/geometry';
import { PORTS } from '../../orbits/model/ports';
import { portState } from '../../orbits/lib/ephemeris';

/** 日照基准半径（曙光港轨道），其内圈受热更强 */
export const INSOLATION_REF_RADIUS = 72;
/** 阴影锥长度（航图坐标单位），仅用于几何判定与绘制 */
export const SHADOW_LENGTH = 96;
/** 深阴影中残留的受热比例（侧壁散射） */
export const SHADOW_RESIDUAL_FLUX = 0.08;

export interface ShadowState {
  shadowed: boolean;
  body: PortId | null;
  /** 沿反恒星轴深入阴影的距离 */
  along: number;
  /** 到阴影轴的垂直距离 */
  perpendicular: number;
}

export interface EnvironmentState extends ShadowState {
  /** 径向日照因子（1 = 曙光港轨道满日照） */
  flux: number;
  /** 进入热模型的综合受热因子 */
  heat: number;
}

/** 恒星光度随距离平方衰减 */
export function stellarFlux(position: Vec): number {
  const r = Math.max(length(position), 1);
  return Math.min(1.35, (INSOLATION_REF_RADIUS / r) ** 2);
}

/**
 * 星体阴影判定：每个港口星体在背向恒星一侧投下圆柱阴影锥。
 * 光源方向取“恒星（原点）→ 星体”的径向方向。
 */
export function shadowAt(position: Vec, time: number): ShadowState {
  let best: ShadowState = { shadowed: false, body: null, along: Infinity, perpendicular: Infinity };
  for (const body of PORTS) {
    const center = portState(body.id, time).position;
    const radius = length(center);
    const axis = scale(center, 1 / Math.max(radius, 1e-6)); // 恒星 -> 星体
    const d = sub(position, center);
    const along = d.x * axis.x + d.y * axis.y;
    const perp = Math.hypot(d.x - axis.x * along, d.y - axis.y * along);
    // 阴影锥从星体背阳面（约一个本体半径之外）开始
    if (along >= body.bodyRadius * 0.8 && along <= SHADOW_LENGTH && perp <= body.bodyRadius) {
      // 多个阴影重叠时取最贴合轴的一个
      if (perp < best.perpendicular) best = { shadowed: true, body: body.id, along, perpendicular: perp };
    }
  }
  return best;
}

export function environmentAt(position: Vec, time: number): EnvironmentState {
  const flux = stellarFlux(position);
  const shadow = shadowAt(position, time);
  return {
    ...shadow,
    flux,
    heat: flux * (shadow.shadowed ? SHADOW_RESIDUAL_FLUX : 1),
  };
}

export interface ShadowCone {
  id: PortId;
  center: Vec;
  axis: Vec;
  normal: Vec;
  radius: number;
  length: number;
  /** 锥形阴影多边形顶点（世界坐标） */
  polygon: readonly Vec[];
}

/** 供航图画布绘制当前时刻各星体的阴影锥 */
export function shadowCones(time: number): ShadowCone[] {
  return PORTS.map(body => {
    const center = portState(body.id, time).position;
    const r = Math.max(length(center), 1e-6);
    const axis = scale(center, 1 / r);
    const normal = { x: -axis.y, y: axis.x };
    const near = body.bodyRadius;
    const far = body.bodyRadius * 0.55;
    const tip = { x: center.x + axis.x * SHADOW_LENGTH, y: center.y + axis.y * SHADOW_LENGTH };
    const polygon: Vec[] = [
      { x: center.x + normal.x * near, y: center.y + normal.y * near },
      { x: tip.x + normal.x * far, y: tip.y + normal.y * far },
      { x: tip.x - normal.x * far, y: tip.y - normal.y * far },
      { x: center.x - normal.x * near, y: center.y - normal.y * near },
    ];
    return { id: body.id, center, axis, normal, radius: body.bodyRadius, length: SHADOW_LENGTH, polygon };
  });
}
