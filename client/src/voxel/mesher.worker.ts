import { WORLD_X, WORLD_Z } from '@cinder/shared';
import { meshChunk } from './mesh.js';

export type WorkerRequest =
  | { type: 'init'; data: Uint8Array }
  | { type: 'patch'; patches: Array<{ x: number; y: number; z: number; b: number }> }
  | { type: 'mesh'; cx: number; cz: number };

let worldData: Uint8Array | null = null;

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    worldData = msg.data;
    return;
  }

  if (msg.type === 'patch') {
    if (!worldData) return;
    for (const p of msg.patches) {
      worldData[(p.y * WORLD_Z + p.z) * WORLD_X + p.x] = p.b;
    }
    return;
  }

  if (msg.type === 'mesh') {
    if (!worldData) return;
    const res = meshChunk(worldData, msg.cx, msg.cz);
    const transfers: ArrayBuffer[] = [
      res.opaque.positions.buffer as ArrayBuffer,
      res.opaque.uvs.buffer as ArrayBuffer,
      res.opaque.layers.buffer as ArrayBuffer,
      res.opaque.lights.buffer as ArrayBuffer,
      res.opaque.indices.buffer as ArrayBuffer,
      res.water.positions.buffer as ArrayBuffer,
      res.water.uvs.buffer as ArrayBuffer,
      res.water.layers.buffer as ArrayBuffer,
      res.water.lights.buffer as ArrayBuffer,
      res.water.indices.buffer as ArrayBuffer,
    ];
    (self as unknown as Worker).postMessage(
      {
        type: 'meshed',
        cx: res.cx,
        cz: res.cz,
        opaque: res.opaque,
        water: res.water,
      },
      transfers,
    );
  }
};
