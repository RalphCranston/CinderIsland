import type { Vec3 } from './island.js';
import type { WindState } from './ocean.js';

export type ArrowKind = 'bomb' | 'jumbo' | 'triple' | 'laser' | 'mine';
export type ArrowStrength = 'weak' | 'normal' | 'strong' | 'super';

export const GRAVITY = 9.81;
export const BALLISTICS_DT = 1 / 120;
export const MIN_DRAW_METERS = 0.05;
export const MAX_DRAW_METERS = 0.6;
export const MIN_LAUNCH_SPEED = 18;
export const MAX_LAUNCH_SPEED = 72;
export const LASER_SPEED = 140;
export const WIND_ACCEL_SCALE = 0.65;

export function drawToSpeed(drawMeters: number): number {
  const t = Math.max(0, Math.min(1, (drawMeters - MIN_DRAW_METERS) / (MAX_DRAW_METERS - MIN_DRAW_METERS)));
  return MIN_LAUNCH_SPEED + t * (MAX_LAUNCH_SPEED - MIN_LAUNCH_SPEED);
}

export function strengthMultiplier(strength: ArrowStrength): number {
  switch (strength) {
    case 'weak':
      return 0.7;
    case 'strong':
      return 1.45;
    case 'super':
      return 2.0;
    default:
      return 1.0;
  }
}

export function arrowBlastRadius(kind: ArrowKind): number {
  switch (kind) {
    case 'jumbo':
      return 11.5;
    case 'mine':
      return 8.5;
    case 'triple':
      return 5.5;
    case 'laser':
      return 5.0;
    default:
      return 6.2;
  }
}

export function arrowBaseDamage(kind: ArrowKind, strength: ArrowStrength = 'normal'): number {
  const mult = strengthMultiplier(strength);
  switch (kind) {
    case 'jumbo':
      return Math.round(95 * mult);
    case 'mine':
      return Math.round(80 * mult);
    case 'triple':
      return Math.round(42 * mult);
    case 'laser':
      return Math.round(70 * mult);
    default:
      return Math.round(52 * mult);
  }
}

export interface BallisticStep {
  pos: Vec3;
  vel: Vec3;
}

/**
 * Integrates one fixed step of projectile motion.
 * Laser arrows fly straight at LASER_SPEED with zero gravity and zero wind.
 */
export function stepBallistic(
  pos: Vec3,
  vel: Vec3,
  dt: number,
  wind: WindState,
  kind: ArrowKind = 'bomb',
): BallisticStep {
  if (kind === 'laser') {
    return {
      pos: {
        x: pos.x + vel.x * dt,
        y: pos.y + vel.y * dt,
        z: pos.z + vel.z * dt,
      },
      vel: { ...vel },
    };
  }

  const ax = wind.x * WIND_ACCEL_SCALE;
  const az = wind.z * WIND_ACCEL_SCALE;
  const vx = vel.x + ax * dt;
  const vy = vel.y - GRAVITY * dt;
  const vz = vel.z + az * dt;

  return {
    pos: {
      x: pos.x + vx * dt,
      y: pos.y + vy * dt,
      z: pos.z + vz * dt,
    },
    vel: { x: vx, y: vy, z: vz },
  };
}

/**
 * Computes a cannonball launch velocity from a boat toward a target point
 * with optional random spread (so some shots threaten the player and others miss).
 */
export function computeCannonballVelocity(
  from: Vec3,
  target: Vec3,
  flightTime: number,
  spreadMeters: number,
  rng: () => number,
): Vec3 {
  const t = Math.max(1.2, flightTime);
  const angle = rng() * Math.PI * 2;
  const dist = rng() * spreadMeters;
  const tx = target.x + Math.cos(angle) * dist;
  const tz = target.z + Math.sin(angle) * dist;
  const ty = target.y + (rng() - 0.5) * spreadMeters * 0.35;

  return {
    x: (tx - from.x) / t,
    y: (ty - from.y + 0.5 * GRAVITY * t * t) / t,
    z: (tz - from.z) / t,
  };
}

/**
 * Cannonball interception radius scales up as the cannonball nears the player,
 * making close-range interceptions feel heroic and responsive in VR.
 */
export function cannonballInterceptRadius(distanceToPlayer: number): number {
  const nearFactor = Math.max(0, Math.min(1, 1 - distanceToPlayer / 60));
  return 1.5 + nearFactor * 1.9;
}
