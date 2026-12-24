export const WORLD_X = 128;
export const WORLD_Z = 128;
export const WORLD_Y = 64;
export const CHUNK = 16;

export const CHUNKS_X = WORLD_X / CHUNK; // 8
export const CHUNKS_Z = WORLD_Z / CHUNK; // 8
export const TOTAL_CHUNKS = CHUNKS_X * CHUNKS_Z; // 64

export const ISLAND_CX = 64;
export const ISLAND_CZ = 64;
export const WATER_LEVEL = 6;
export const SUMMIT_Y = 30;
export const SUMMIT_RADIUS = 3.2; // Very small summit so player can see straight down to the beach
export const ISLAND_RADIUS = 44;
export const BEACH_RADIUS = 40;
export const OCEAN_SPAWN_RADIUS = 135;
export const PLAYER_EYE_HEIGHT = 1.6;
export const SLOT_Z = ISLAND_CZ - 5.2;

// Normalized (-0.4, 0.8, -0.45) — warm afternoon sun matching Bombers' Canyon
const rawSun = { x: -0.4, y: 0.8, z: -0.45 };
const sunLen = Math.hypot(rawSun.x, rawSun.y, rawSun.z);
export const SUN_DIR = {
  x: rawSun.x / sunLen,
  y: rawSun.y / sunLen,
  z: rawSun.z / sunLen,
} as const;
