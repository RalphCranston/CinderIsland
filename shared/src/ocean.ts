import type { Vec3 } from './island.js';
import { ISLAND_RADIUS } from './island.js';

export interface WindState {
  x: number;
  z: number;
  speed: number;
  directionRad: number;
}

export interface WaveParams {
  amplitude: number;
  frequency: number;
  speed: number;
  dirX: number;
  dirZ: number;
}

export function makeWind(speed: number, directionRad: number): WindState {
  const s = Math.max(0, speed);
  return {
    x: Math.cos(directionRad) * s,
    z: Math.sin(directionRad) * s,
    speed: s,
    directionRad,
  };
}

/**
 * Wind speed directly drives ocean wave height and speed:
 * windier = wavier ocean (harder to hit approaching boats).
 */
export function windToWaveParams(wind: WindState): WaveParams {
  const t = Math.min(1, wind.speed / 12);
  const dirX = wind.speed > 0.05 ? wind.x / wind.speed : 0.8;
  const dirZ = wind.speed > 0.05 ? wind.z / wind.speed : 0.6;
  return {
    amplitude: 0.25 + t * 2.15,
    frequency: 0.065 + t * 0.035,
    speed: 1.15 + t * 1.65,
    dirX,
    dirZ,
  };
}

/**
 * Three-component directional sine wave ocean surface height.
 * Attenuated smoothly near the island shoreline so boats don't clip through sand.
 * Mirrors the vertex displacement formula in OceanMesh.ts GLSL3 shader.
 */
export function oceanHeightAt(x: number, z: number, timeSec: number, wind: WindState): number {
  const p = windToWaveParams(wind);
  const r = Math.hypot(x, z);
  const shoreMask = Math.max(0.15, Math.min(1, (r - (ISLAND_RADIUS - 4)) / 22));

  const px = -p.dirZ;
  const pz = p.dirX;

  const phase1 = (x * p.dirX + z * p.dirZ) * p.frequency + timeSec * p.speed;
  const phase2 =
    (x * (p.dirX * 0.72 + px * 0.69) + z * (p.dirZ * 0.72 + pz * 0.69)) * (p.frequency * 1.73) -
    timeSec * (p.speed * 1.32);
  const phase3 =
    (x * (p.dirX * 0.45 - px * 0.89) + z * (p.dirZ * 0.45 - pz * 0.89)) * (p.frequency * 2.85) +
    timeSec * (p.speed * 1.9);

  const h =
    Math.sin(phase1) * 0.6 +
    Math.sin(phase2) * 0.28 +
    Math.sin(phase3) * 0.12;

  return h * p.amplitude * shoreMask;
}

export function oceanNormalAt(x: number, z: number, timeSec: number, wind: WindState): Vec3 {
  const eps = 0.8;
  const hL = oceanHeightAt(x - eps, z, timeSec, wind);
  const hR = oceanHeightAt(x + eps, z, timeSec, wind);
  const hD = oceanHeightAt(x, z - eps, timeSec, wind);
  const hU = oceanHeightAt(x, z + eps, timeSec, wind);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}
