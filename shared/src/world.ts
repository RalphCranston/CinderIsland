import { BlockId, BLOCK_LIST } from './blocks.js';
import { CHUNK, CHUNKS_X, CHUNKS_Z, WORLD_X, WORLD_Y, WORLD_Z } from './constants.js';

export class VoxelWorld {
  readonly data: Uint8Array;
  private readonly dirty = new Set<number>();

  constructor(data?: Uint8Array) {
    const expected = WORLD_X * WORLD_Y * WORLD_Z;
    if (data) {
      if (data.length !== expected) {
        throw new Error(`Expected ${expected} voxels, got ${data.length}`);
      }
      this.data = data;
    } else {
      this.data = new Uint8Array(expected);
    }
  }

  static index(x: number, y: number, z: number): number {
    return (y * WORLD_Z + z) * WORLD_X + x;
  }

  static chunkKey(cx: number, cz: number): number {
    return cz * CHUNKS_X + cx;
  }

  static fromChunkKey(key: number): { cx: number; cz: number } {
    const cx = key % CHUNKS_X;
    const cz = (key - cx) / CHUNKS_X;
    return { cx, cz };
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && x < WORLD_X && y >= 0 && y < WORLD_Y && z >= 0 && z < WORLD_Z;
  }

  get(x: number, y: number, z: number): BlockId {
    if (!this.inBounds(x, y, z)) return BlockId.AIR;
    return this.data[VoxelWorld.index(x, y, z)] as BlockId;
  }

  set(x: number, y: number, z: number, block: BlockId, trackDirty = true): void {
    if (!this.inBounds(x, y, z)) return;
    const idx = VoxelWorld.index(x, y, z);
    if (this.data[idx] === block) return;
    this.data[idx] = block;
    if (!trackDirty) return;

    const cx = x >> 4;
    const cz = z >> 4;
    this.markDirty(cx, cz);

    const lx = x & (CHUNK - 1);
    const lz = z & (CHUNK - 1);
    if (lx === 0 && cx > 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK - 1 && cx < CHUNKS_X - 1) this.markDirty(cx + 1, cz);
    if (lz === 0 && cz > 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK - 1 && cz < CHUNKS_Z - 1) this.markDirty(cx, cz + 1);
  }

  heightAt(x: number, z: number): number {
    if (x < 0 || x >= WORLD_X || z < 0 || z >= WORLD_Z) return 0;
    for (let y = WORLD_Y - 1; y >= 0; y--) {
      const b = this.get(x, y, z);
      if (BLOCK_LIST[b].solid) {
        return y;
      }
    }
    return 0;
  }

  markDirty(cx: number, cz: number): void {
    if (cx < 0 || cx >= CHUNKS_X || cz < 0 || cz >= CHUNKS_Z) return;
    this.dirty.add(VoxelWorld.chunkKey(cx, cz));
  }

  markAllDirty(): void {
    for (let cz = 0; cz < CHUNKS_Z; cz++) {
      for (let cx = 0; cx < CHUNKS_X; cx++) {
        this.dirty.add(VoxelWorld.chunkKey(cx, cz));
      }
    }
  }

  consumeDirtyChunks(): Array<{ cx: number; cz: number }> {
    const out: Array<{ cx: number; cz: number }> = [];
    for (const key of this.dirty) {
      out.push(VoxelWorld.fromChunkKey(key));
    }
    this.dirty.clear();
    return out;
  }
}
