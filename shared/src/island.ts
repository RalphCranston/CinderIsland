import alea from 'alea';
import { BlockId } from './blocks.js';
import {
  ISLAND_CX,
  ISLAND_CZ,
  ISLAND_RADIUS,
  SUMMIT_RADIUS,
  SUMMIT_Y,
  WATER_LEVEL,
  WORLD_X,
  WORLD_Z,
} from './constants.js';
import { VoxelWorld } from './world.js';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Deterministic volcanic cinder-cone island height in world coordinates,
 * centered at (ISLAND_CX, ISLAND_CZ).
 * Very small summit plateau at SUMMIT_Y (r <= SUMMIT_RADIUS) so the player
 * can look straight down and spot approaching boats and climbing skeletons on the beach.
 */
export function islandHeightAt(x: number, z: number): number {
  const dx = x - ISLAND_CX;
  const dz = z - ISLAND_CZ;
  const r = Math.hypot(dx, dz);
  if (r <= SUMMIT_RADIUS) {
    return SUMMIT_Y;
  }

  const t = (r - SUMMIT_RADIUS) / (ISLAND_RADIUS - SUMMIT_RADIUS);
  if (t >= 1) {
    const over = Math.min(1, (r - ISLAND_RADIUS) / 18);
    return WATER_LEVEL - over * (WATER_LEVEL - 1);
  }

  const angle = Math.atan2(dz, dx);
  const base = WATER_LEVEL + (SUMMIT_Y - WATER_LEVEL) * Math.pow(1 - t, 1.55);

  const ridgeEnvelope = Math.sin(t * Math.PI);
  const ridge =
    (Math.sin(angle * 5 + 0.6) * 0.6 +
      Math.cos(angle * 9 - t * 3.1) * 0.35 +
      Math.sin(angle * 13 + t * 4.8) * 0.15) *
    1.25 *
    ridgeEnvelope;

  return Math.max(WATER_LEVEL, base + ridge);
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

function hash2i(x: number, z: number, seed: number): number {
  let h = (x * 374761393 + z * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function placeCoastalTree(world: VoxelWorld, tx: number, tz: number, baseY: number, isSpruce: boolean): void {
  const trunkH = isSpruce ? 5 : 4;
  const log = isSpruce ? BlockId.LOG_SPRUCE : BlockId.LOG_OAK;
  const leaves = isSpruce ? BlockId.LEAVES_SPRUCE : BlockId.LEAVES_OAK;

  for (let y = 1; y <= trunkH; y++) {
    world.set(tx, baseY + y, tz, log, false);
  }
  const topY = baseY + trunkH;
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const d = Math.abs(dx) + Math.abs(dz) + Math.abs(dy);
        if (d <= (dy === 1 ? 1 : 3)) {
          const wx = tx + dx;
          const wy = topY + dy;
          const wz = tz + dz;
          if (world.inBounds(wx, wy, wz) && world.get(wx, wy, wz) === BlockId.AIR) {
            world.set(wx, wy, wz, leaves, false);
          }
        }
      }
    }
  }
}

/**
 * Generates a full Minecraft-style destructible voxel cinder-cone island.
 */
export function generateCinderIslandWorld(seed = '42'): VoxelWorld {
  const world = new VoxelWorld();
  const rng = alea(seed);
  const seedInt = Math.floor(rng() * 100000);

  for (let z = 0; z < WORLD_Z; z++) {
    for (let x = 0; x < WORLD_X; x++) {
      const dx = x + 0.5 - ISLAND_CX;
      const dz = z + 0.5 - ISLAND_CZ;
      const r = Math.hypot(dx, dz);
      const topY = Math.round(islandHeightAt(x + 0.5, z + 0.5));
      const n = hash2i(x, z, seedInt);

      // Floor bedrock
      world.set(x, 0, z, BlockId.BEDROCK, false);

      // Protected bedrock pillar under the tiny summit so blasts never drop the player
      if (r <= 3.0) {
        for (let y = 1; y < SUMMIT_Y; y++) {
          world.set(x, y, z, BlockId.BEDROCK, false);
        }
        // Cobble outer rim, wooden plank center floor
        const crown = r <= 1.85 ? BlockId.PLANK : BlockId.COBBLE;
        world.set(x, SUMMIT_Y, z, crown, false);
        continue;
      }

      if (r > ISLAND_RADIUS + 4) {
        // Seafloor bed only (animated Minecraft water mesh handles ocean surface)
        world.set(x, 1, z, BlockId.SAND, false);
        continue;
      }

      for (let y = 1; y <= topY; y++) {
        const depth = topY - y;
        let block: BlockId;
        if (y <= WATER_LEVEL + 2) {
          block = depth === 0 && n > 0.22 ? BlockId.SAND : BlockId.GRAVEL;
        } else if (depth === 0) {
          const angle = Math.atan2(dz, dx);
          const lavaStreak = Math.sin(angle * 5 + 0.6);
          if (lavaStreak > 0.9 && y > WATER_LEVEL + 5 && y < SUMMIT_Y - 2) {
            block = n > 0.45 ? BlockId.ROCK_ORANGE : BlockId.ROCK_RED;
          } else if (y <= WATER_LEVEL + 5 && n > 0.72) {
            block = BlockId.GRASS;
          } else if (n < 0.34) {
            block = BlockId.CHARRED;
          } else if (n < 0.62) {
            block = BlockId.STONE;
          } else if (n < 0.84) {
            block = BlockId.COBBLE;
          } else {
            block = BlockId.ROCK_TAN;
          }
        } else if (depth <= 2) {
          block = n > 0.45 ? BlockId.GRAVEL : BlockId.ROCK_RED;
        } else {
          block = BlockId.STONE;
        }
        world.set(x, y, z, block, false);
      }
    }
  }

  // Scatter small destructible coastal trees on the lower slope (never blocking summit sightlines)
  const treeCount = 14;
  for (let i = 0; i < treeCount; i++) {
    const a = (i / treeCount) * Math.PI * 2 + (rng() - 0.5) * 0.28;
    const r = 27 + rng() * 11;
    const tx = Math.floor(ISLAND_CX + Math.cos(a) * r);
    const tz = Math.floor(ISLAND_CZ + Math.sin(a) * r);
    const baseY = world.heightAt(tx, tz);
    if (baseY >= WATER_LEVEL + 2 && baseY <= WATER_LEVEL + 9) {
      placeCoastalTree(world, tx, tz, baseY, rng() > 0.55);
    }
  }

  world.markAllDirty();
  return world;
}
