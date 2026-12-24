import * as THREE from 'three';
import { CHUNK, CHUNKS_X, CHUNKS_Z, VoxelWorld } from '@cinder/shared';
import type { ChunkMeshResult, MeshBuffers } from './mesh.js';

interface WorkerResponse {
  type: 'meshed';
  cx: number;
  cz: number;
  opaque: MeshBuffers;
  water: MeshBuffers;
}

export class ChunkManager {
  readonly group = new THREE.Group();
  private readonly workers: Worker[] = [];
  private readonly queue: Array<{ cx: number; cz: number }> = [];
  private readonly queuedSet = new Set<number>();
  private readonly workerBusy: boolean[] = [];
  private readonly opaqueMeshes = new Map<number, THREE.Mesh>();
  private readonly waterMeshes = new Map<number, THREE.Mesh>();
  private readonly completedSet = new Set<number>();
  private readonly opaqueMat: THREE.Material;
  private readonly waterMat: THREE.Material;
  private readonly world: VoxelWorld;

  constructor(
    world: VoxelWorld,
    opaqueMat: THREE.Material,
    waterMat: THREE.Material,
    workerCount = 2,
  ) {
    this.world = world;
    this.opaqueMat = opaqueMat;
    this.waterMat = waterMat;

    for (let i = 0; i < workerCount; i++) {
      const worker = new Worker(new URL('./mesher.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.workerBusy.push(false);
      worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        this.workerBusy[i] = false;
        this.applyChunkMesh(ev.data);
        this.pump(i);
      };
      const copy = new Uint8Array(world.data);
      worker.postMessage({ type: 'init', data: copy }, [copy.buffer]);
      this.workers.push(worker);
    }
  }

  get activeChunkCount(): number {
    return this.opaqueMeshes.size;
  }

  get isInitialMeshDone(): boolean {
    return this.completedSet.size >= CHUNKS_X * CHUNKS_Z && this.queue.length === 0;
  }

  enqueueDirty(): void {
    this.enqueueChunks(this.world.consumeDirtyChunks());
  }

  enqueueChunks(dirty: ReadonlyArray<{ cx: number; cz: number }>): void {
    if (dirty.length === 0) return;

    const sorted = [...dirty];
    // Prioritize chunks near center first for nicer progressive load
    sorted.sort((a, b) => {
      const da = Math.hypot(a.cx - CHUNKS_X * 0.5, a.cz - CHUNKS_Z * 0.5);
      const db = Math.hypot(b.cx - CHUNKS_X * 0.5, b.cz - CHUNKS_Z * 0.5);
      return da - db;
    });

    for (const c of sorted) {
      const key = VoxelWorld.chunkKey(c.cx, c.cz);
      if (!this.queuedSet.has(key)) {
        this.queuedSet.add(key);
        this.queue.push(c);
      }
    }

    for (let i = 0; i < this.workers.length; i++) {
      if (!this.workerBusy[i]) {
        this.pump(i);
      }
    }
  }

  patchWorkers(patches: Array<{ x: number; y: number; z: number; b: number }>): void {
    if (patches.length === 0) return;
    for (const worker of this.workers) {
      worker.postMessage({ type: 'patch', patches });
    }
  }

  private pump(workerIdx: number): void {
    if (this.workerBusy[workerIdx]) return;
    const next = this.queue.shift();
    if (!next) return;
    this.queuedSet.delete(VoxelWorld.chunkKey(next.cx, next.cz));
    this.workerBusy[workerIdx] = true;
    this.workers[workerIdx].postMessage({ type: 'mesh', cx: next.cx, cz: next.cz });
  }

  private applyChunkMesh(res: ChunkMeshResult): void {
    const key = VoxelWorld.chunkKey(res.cx, res.cz);
    this.completedSet.add(key);

    this.updateSlot(this.opaqueMeshes, key, res.cx, res.cz, res.opaque, this.opaqueMat, 0);
    this.updateSlot(this.waterMeshes, key, res.cx, res.cz, res.water, this.waterMat, 1);
  }

  private updateSlot(
    map: Map<number, THREE.Mesh>,
    key: number,
    cx: number,
    cz: number,
    buf: MeshBuffers,
    mat: THREE.Material,
    renderOrder: number,
  ): void {
    const existing = map.get(key);
    if (buf.triangleCount === 0) {
      if (existing) {
        this.group.remove(existing);
        existing.geometry.dispose();
        map.delete(key);
      }
      return;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(buf.positions, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(buf.uvs, 2));
    geom.setAttribute('aLayer', new THREE.BufferAttribute(buf.layers, 1));
    geom.setAttribute('aLight', new THREE.BufferAttribute(buf.lights, 3));
    geom.setIndex(new THREE.BufferAttribute(buf.indices, 1));
    geom.computeBoundingBox();
    geom.computeBoundingSphere();

    if (existing) {
      existing.geometry.dispose();
      existing.geometry = geom;
    } else {
      const mesh = new THREE.Mesh(geom, mat);
      mesh.position.set(cx * CHUNK, 0, cz * CHUNK);
      mesh.renderOrder = renderOrder;
      mesh.frustumCulled = true;
      this.group.add(mesh);
      map.set(key, mesh);
    }
  }

  dispose(): void {
    for (const w of this.workers) {
      w.terminate();
    }
    for (const m of this.opaqueMeshes.values()) m.geometry.dispose();
    for (const m of this.waterMeshes.values()) m.geometry.dispose();
    this.opaqueMeshes.clear();
    this.waterMeshes.clear();
  }
}
