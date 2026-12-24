export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const ISLAND_RADIUS = 52;
export const SUMMIT_RADIUS = 6.5;
export const SUMMIT_Y = 26;
export const BEACH_RADIUS = 46;
export const PLAYER_EYE_HEIGHT = 1.6;
export const OCEAN_SPAWN_RADIUS = 165;

/**
 * Deterministic volcanic cinder-cone island height function.
 * Flat plateau at the summit (r <= SUMMIT_RADIUS) at y = SUMMIT_Y,
 * concave cinder slope down to the beach at r = ISLAND_RADIUS (y = 0),
 * and sloping smoothly underwater beyond ISLAND_RADIUS.
 */
export function islandHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= SUMMIT_RADIUS) {
    return SUMMIT_Y;
  }

  // Subtle organic ridge modulation around the cone (zero at summit edge)
  const angle = Math.atan2(z, x);
  const t = (r - SUMMIT_RADIUS) / (ISLAND_RADIUS - SUMMIT_RADIUS);

  if (t >= 1) {
    // Underwater shelf dropping off gently
    const over = Math.min(1, (r - ISLAND_RADIUS) / 28);
    return over <= 0 ? 0 : -over * 9;
  }

  // Concave volcanic profile: steeper near top, gentler near beach
  const base = SUMMIT_Y * Math.pow(1 - t, 1.48);

  // Fade ridges out near summit and shoreline so climbing/landing stay clean
  const ridgeEnvelope = Math.sin(t * Math.PI);
  const ridge =
    (Math.sin(angle * 5 + 0.6) * 0.55 +
      Math.cos(angle * 9 - t * 3.2) * 0.32 +
      Math.sin(angle * 13 + t * 5.0) * 0.13) *
    1.15 *
    ridgeEnvelope;

  return Math.max(0, base + ridge);
}

export function islandNormalAt(x: number, z: number): Vec3 {
  const eps = 0.5;
  const hL = islandHeightAt(x - eps, z);
  const hR = islandHeightAt(x + eps, z);
  const hD = islandHeightAt(x, z - eps);
  const hU = islandHeightAt(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

export function islandSlopeAt(x: number, z: number): number {
  const n = islandNormalAt(x, z);
  return Math.acos(Math.max(-1, Math.min(1, n.y)));
}
