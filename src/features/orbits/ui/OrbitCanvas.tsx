import { useEffect, useRef } from 'react';
import type { FlightFrame, PortId } from '../../../shared/document';
import { FIELD_HEIGHT, FIELD_WIDTH, stars } from '../lib/field';
import { portState } from '../lib/ephemeris';
import { PORTS } from '../model/ports';
import { shadowAt, shadowCones } from '../../thermal/lib/environment';

interface Props {
  time: number;
  target: PortId | null;
  ship: FlightFrame;
  trail: readonly FlightFrame[];
  forecast: boolean;
}

export function OrbitCanvas({ time, target, ship, trail, forecast }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current!;
    const ctx = node.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = '#0b1317';
    ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
    for (const star of stars) {
      ctx.fillStyle = 'rgba(183,210,220,' + star.alpha + ')';
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.save();
    ctx.translate(FIELD_WIDTH / 2, FIELD_HEIGHT / 2);
    ctx.strokeStyle = '#203039';
    ctx.setLineDash([3, 6]);
    for (const item of PORTS) {
      ctx.beginPath();
      ctx.arc(0, 0, item.radius, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // 各星体背阳侧的阴影锥（遮光区域，货温模型据此衰减日照）
    for (const cone of shadowCones(time)) {
      ctx.beginPath();
      cone.polygon.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(96, 138, 214, 0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(126, 168, 232, 0.26)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = '#e8be78';
    ctx.shadowColor = '#e8be78';
    ctx.shadowBlur = 23;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, 2 * Math.PI);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (trail.length > 1) {
      ctx.strokeStyle = forecast ? '#94e0b8' : '#6dbad6';
      ctx.lineWidth = 1.5;
      ctx.setLineDash(forecast ? [5, 6] : []);
      ctx.beginPath();
      for (const [index, point] of trail.entries()) {
        if (index === 0) ctx.moveTo(point.position.x, point.position.y);
        else ctx.lineTo(point.position.x, point.position.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
    }

    for (const item of PORTS) {
      const { position: { x, y } } = portState(item.id, time);
      ctx.fillStyle = item.color;
      ctx.strokeStyle = item.color;
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, 2 * Math.PI);
      ctx.fill();
      if (target === item.id) {
        ctx.beginPath();
        ctx.arc(x, y, item.captureRadius + 6, 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.font = '600 12px system-ui';
      ctx.fillText(item.name, x + 12, y - 10);
    }

    const { x, y } = ship.position;
    const shipShadow = shadowAt(ship.position, time);
    if (shipShadow.shadowed) {
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, 2 * Math.PI);
      ctx.strokeStyle = 'rgba(140, 180, 255, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(ship.velocity.y, ship.velocity.x));
    const shipTint = ship.temp === undefined ? '#fff3d8'
      : ship.temp <= 8 ? '#a8ecc6' : ship.temp <= 12 ? '#e9b868' : '#f08a7a';
    ctx.fillStyle = shipTint;
    ctx.shadowColor = shipTint;
    ctx.shadowBlur = ship.temp !== undefined && ship.temp > 8 ? 8 : 0;
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-6, 5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, -5);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }, [time, target, ship, trail, forecast]);
  return <canvas ref={canvas} width={FIELD_WIDTH * 2} height={FIELD_HEIGHT * 2} role="img" aria-label="实时星图和飞船航迹" />;
}
