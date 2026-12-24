import { BLOCK_LIST, BlockId } from './blocks.js';
import {
  ISLAND_CX,
  ISLAND_CZ,
  SLOT_Z,
  SUMMIT_Y,
  WORLD_X,
  WORLD_Y,
  WORLD_Z,
} from './constants.js';
import type { Vec3 } from './island.js';
import { VoxelWorld } from './world.js';

export const BLAST_RADIUS = 5.5;

export interface VoxelPatch {
  x: number;
  y: number;
  z: number;
  b: BlockId;
}

export interface RemovedVoxel {
  x: number;
  y: number;
  z: number;
  block: BlockId;
}

export interface CraterResult {
  patches: VoxelPatch[];
  removed: RemovedVoxel[];
  dirtyChunks: Array<{ cx: number; cz: number }>;
}

function hash3i(x: number, y: number, z: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function isProtectedVoxel(x: number, y: number, z: number): boolean {
  // Never destroy the player's tiny summit crown
  const dSummit = Math.hypot(x + 0.5 - ISLAND_CX, z + 0.5 - ISLAND_CZ);
  if (dSummit <= 3.4 && y >= SUMMIT_Y - 2 && y <= SUMMIT_Y + 1) return true;
  // Never destroy the ground directly beneath the slot machine
  if (Math.abs(x + 0.5 - ISLAND_CX) <= 2.2 && Math.abs(z + 0.5 - SLOT_Z) <= 1.5 && y >= SUMMIT_Y - 3) {
    return true;
  }
  return false;
}

export function carveCrater(
  world: VoxelWorld,
  center: Vec3,
  radius = BLAST_RADIUS,
  seed = 0,
): CraterResult {
  const minX = Math.max(0, Math.floor(center.x - radius - 2));
  const maxX = Math.min(WORLD_X - 1, Math.ceil(center.x + radius + 2));
  const minY = Math.max(1, Math.floor(center.y - radius - 2));
  const maxY = Math.min(WORLD_Y - 1, Math.ceil(center.y + radius + 2));
  const minZ = Math.max(0, Math.floor(center.z - radius - 2));
  const maxZ = Math.min(WORLD_Z - 1, Math.ceil(center.z + radius + 2));

  const patches: VoxelPatch[] = [];
  const removed: RemovedVoxel[] = [];

  for (let y = minY; y <= maxY; y++) {
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        if (isProtectedVoxel(x, y, z)) continue;
        const dist = Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y, z + 0.5 - center.z);
        const noisyDist = dist + (hash3i(x, y, z, seed) - 0.5) * 1.5;
        const block = world.get(x, y, z);

        if (noisyDist < radius) {
          if (block !== BlockId.AIR && block !== BlockId.WATER && block !== BlockId.BEDROCK) {
            world.set(x, y, z, BlockId.AIR, true);
            removed.push({ x, y, z, block });
            patches.push({ x, y, z, b: BlockId.AIR });
          }
        } else if (noisyDist <= radius + 1.35) {
          if (
            BLOCK_LIST[block].solid &&
            block !== BlockId.BEDROCK &&
            block !== BlockId.LEAVES_OAK &&
            block !== BlockId.LEAVES_SPRUCE &&
            block !== BlockId.CHARRED &&
            hash3i(x, y, z, seed + 7) < 0.65
          ) {
            world.set(x, y, z, BlockId.CHARRED, true);
            patches.push({ x, y, z, b: BlockId.CHARRED });
          }
        }
      }
    }
  }

  // Severed tree cleanup: any log column left floating collapses with its canopy
  const treeMinX = Math.max(0, minX - 1);
  const treeMaxX = Math.min(WORLD_X - 1, maxX + 1);
  const treeMinZ = Math.max(0, minZ - 1);
  const treeMaxZ = Math.min(WORLD_Z - 1, maxZ + 1);
  for (let z = treeMinZ; z <= treeMaxZ; z++) {
    for (let x = treeMinX; x <= treeMaxX; x++) {
      let lowestFloatingLogY = -1;
      for (let y = Math.max(2, minY); y < WORLD_Y; y++) {
        const b = world.get(x, y, z);
        if (b === BlockId.LOG_OAK || b === BlockId.LOG_SPRUCE) {
          const below = world.get(x, y - 1, z);
          if (below === BlockId.AIR || below === BlockId.WATER) {
            lowestFloatingLogY = y;
            break;
          }
        }
      }
      if (lowestFloatingLogY >= 0) {
        const yFrom = Math.max(1, lowestFloatingLogY - 1);
        for (let cz = Math.max(0, z - 2); cz <= Math.min(WORLD_Z - 1, z + 2); cz++) {
          for (let cx = Math.max(0, x - 2); cx <= Math.min(WORLD_X - 1, x + 2); cx++) {
            for (let cy = yFrom; cy < WORLD_Y; cy++) {
              const tb = world.get(cx, cy, cz);
              if (
                tb === BlockId.LOG_OAK ||
                tb === BlockId.LOG_SPRUCE ||
                tb === BlockId.LEAVES_OAK ||
                tb === BlockId.LEAVES_SPRUCE
              ) {
                world.set(cx, cy, cz, BlockId.AIR, true);
                removed.push({ x: cx, y: cy, z: cz, block: tb });
                patches.push({ x: cx, y: cy, z: cz, b: BlockId.AIR });
              }
            }
          }
        }
      }
    }
  }

  return {
    patches,
    removed,
    dirtyChunks: world.consumeDirtyChunks(),
  };
}
