import {
  BLOCK_LIST,
  BlockId,
  CHUNK,
  SUN_DIR,
  WORLD_X,
  WORLD_Y,
  WORLD_Z,
} from '@cinder/shared';

export interface MeshBuffers {
  positions: Float32Array;
  uvs: Float32Array;
  layers: Float32Array;
  lights: Float32Array;
  indices: Uint16Array | Uint32Array;
  vertexCount: number;
  triangleCount: number;
}

export interface ChunkMeshResult {
  cx: number;
  cz: number;
  opaque: MeshBuffers;
  water: MeshBuffers;
}

interface FaceDef {
  dir: [number, number, number];
  corners: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  // Tangent U and V axes for UV and AO sampling
  uAxis: [number, number, number];
  vAxis: [number, number, number];
  uvs: [[number, number], [number, number], [number, number], [number, number]];
  shade: number;
  kind: 'top' | 'bottom' | 'side';
}

// CCW outward-facing quads
const FACES: readonly FaceDef[] = [
  // +Y (top)
  {
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    uAxis: [1, 0, 0],
    vAxis: [0, 0, -1],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 1.0,
    kind: 'top',
  },
  // -Y (bottom)
  {
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    uAxis: [1, 0, 0],
    vAxis: [0, 0, 1],
    uvs: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    shade: 0.5,
    kind: 'bottom',
  },
  // +Z (south)
  {
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    uAxis: [1, 0, 0],
    vAxis: [0, 1, 0],
    uvs: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
    shade: 0.82,
    kind: 'side',
  },
  // -Z (north)
  {
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    uAxis: [-1, 0, 0],
    vAxis: [0, 1, 0],
    uvs: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
    shade: 0.82,
    kind: 'side',
  },
  // +X (east)
  {
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    uAxis: [0, 0, -1],
    vAxis: [0, 1, 0],
    uvs: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
    shade: 0.68,
    kind: 'side',
  },
  // -X (west)
  {
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    uAxis: [0, 0, 1],
    vAxis: [0, 1, 0],
    uvs: [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
    shade: 0.68,
    kind: 'side',
  },
];

const AO_LEVELS = [0.42, 0.62, 0.8, 1.0] as const;

// Corner signs in (uAxis, vAxis) matching FACES[i].corners order:
// corner 0 = (-u, -v), corner 1 = (+u, -v), corner 2 = (+u, +v), corner 3 = (-u, +v)
const CORNER_SIGNS: readonly [number, number][] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];

class MeshBuilder {
  private pos: number[] = [];
  private uv: number[] = [];
  private layer: number[] = [];
  private light: number[] = [];
  private idx: number[] = [];
  private vCount = 0;

  pushQuad(
    lx: number,
    ly: number,
    lz: number,
    face: FaceDef,
    texLayer: number,
    aoIndices: [number, number, number, number],
    sunLit: boolean,
  ): void {
    const base = this.vCount;
    const sunR = sunLit ? 1.0 : 0.55;
    const sunG = sunLit ? 0.95 : 0.62;
    const sunB = sunLit ? 0.85 : 0.78;

    for (let i = 0; i < 4; i++) {
      const c = face.corners[i];
      this.pos.push(lx + c[0], ly + c[1], lz + c[2]);
      this.uv.push(face.uvs[i][0], face.uvs[i][1]);
      this.layer.push(texLayer);

      const factor = AO_LEVELS[aoIndices[i]] * face.shade;
      this.light.push(factor * sunR, factor * sunG, factor * sunB);
    }

    // Flip quad diagonal by AO to avoid interpolation anisotropy artifacts
    if (aoIndices[0] + aoIndices[2] > aoIndices[1] + aoIndices[3]) {
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      this.idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    }

    this.vCount += 4;
  }

  finish(): MeshBuffers {
    const indices =
      this.vCount > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx);
    return {
      positions: new Float32Array(this.pos),
      uvs: new Float32Array(this.uv),
      layers: new Float32Array(this.layer),
      lights: new Float32Array(this.light),
      indices,
      vertexCount: this.vCount,
      triangleCount: this.idx.length / 3,
    };
  }
}

function getBlock(data: Uint8Array, x: number, y: number, z: number): BlockId {
  if (x < 0 || x >= WORLD_X || y < 0 || y >= WORLD_Y || z < 0 || z >= WORLD_Z) {
    return BlockId.AIR;
  }
  return data[(y * WORLD_Z + z) * WORLD_X + x] as BlockId;
}

function isOpaqueOccluder(data: Uint8Array, x: number, y: number, z: number): number {
  const b = getBlock(data, x, y, z);
  const def = BLOCK_LIST[b];
  return def.solid && !def.transparent ? 1 : 0;
}

function sunRayClear(data: Uint8Array, sx: number, sy: number, sz: number): boolean {
  // Short voxel DDA (<= 24 steps) toward SUN_DIR
  const dx = SUN_DIR.x;
  const dy = SUN_DIR.y;
  const dz = SUN_DIR.z;

  let x = Math.floor(sx);
  let y = Math.floor(sy);
  let z = Math.floor(sz);

  const stepX = dx >= 0 ? 1 : -1;
  const stepY = dy >= 0 ? 1 : -1;
  const stepZ = dz >= 0 ? 1 : -1;

  const tDeltaX = dx === 0 ? 1e9 : Math.abs(1 / dx);
  const tDeltaY = dy === 0 ? 1e9 : Math.abs(1 / dy);
  const tDeltaZ = dz === 0 ? 1e9 : Math.abs(1 / dz);

  let tMaxX =
    dx === 0 ? 1e9 : ((stepX > 0 ? x + 1 - sx : sx - x) * tDeltaX);
  let tMaxY =
    dy === 0 ? 1e9 : ((stepY > 0 ? y + 1 - sy : sy - y) * tDeltaY);
  let tMaxZ =
    dz === 0 ? 1e9 : ((stepZ > 0 ? z + 1 - sz : sz - z) * tDeltaZ);

  for (let step = 0; step < 24; step++) {
    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        x += stepX;
        tMaxX += tDeltaX;
      } else {
        z += stepZ;
        tMaxZ += tDeltaZ;
      }
    } else {
      if (tMaxY < tMaxZ) {
        y += stepY;
        tMaxY += tDeltaY;
      } else {
        z += stepZ;
        tMaxZ += tDeltaZ;
      }
    }

    if (y >= WORLD_Y) return true;
    if (x < 0 || x >= WORLD_X || z < 0 || z >= WORLD_Z || y < 0) return true;

    const b = data[(y * WORLD_Z + z) * WORLD_X + x] as BlockId;
    if (b !== BlockId.AIR && b !== BlockId.WATER) {
      if (BLOCK_LIST[b].solid) {
        return false;
      }
    }
  }
  return true;
}

export function meshChunk(data: Uint8Array, cx: number, cz: number): ChunkMeshResult {
  const opaque = new MeshBuilder();
  const water = new MeshBuilder();

  const startX = cx * CHUNK;
  const startZ = cz * CHUNK;

  for (let y = 0; y < WORLD_Y; y++) {
    for (let lz = 0; lz < CHUNK; lz++) {
      const wz = startZ + lz;
      for (let lx = 0; lx < CHUNK; lx++) {
        const wx = startX + lx;
        const block = data[(y * WORLD_Z + wz) * WORLD_X + wx] as BlockId;
        if (block === BlockId.AIR) continue;

        const def = BLOCK_LIST[block];

        if (block === BlockId.WATER) {
          // Only top and exposed air sides for water
          const above = getBlock(data, wx, y + 1, wz);
          if (above === BlockId.AIR) {
            opaqueCheckWaterFace(water, lx, y, lz, FACES[0], def.top);
          }
          for (let f = 2; f < 6; f++) {
            const face = FACES[f];
            const nx = wx + face.dir[0];
            const ny = y + face.dir[1];
            const nz = wz + face.dir[2];
            if (nx < 0 || nx >= WORLD_X || nz < 0 || nz >= WORLD_Z) continue;
            if (getBlock(data, nx, ny, nz) === BlockId.AIR) {
              opaqueCheckWaterFace(water, lx, y, lz, face, def.side);
            }
          }
          continue;
        }

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = wx + face.dir[0];
          const ny = y + face.dir[1];
          const nz = wz + face.dir[2];

          // Cull world bottom and outer world boundary faces (reduces unseen skirt triangles)
          if (ny < 0) continue;
          if (nx < 0 || nx >= WORLD_X || nz < 0 || nz >= WORLD_Z) continue;

          const nb = getBlock(data, nx, ny, nz);
          if (nb === block) continue; // cull same-type faces (including leaves-to-leaves)
          const nbDef = BLOCK_LIST[nb];
          if (nbDef.solid && !nbDef.transparent) continue;

          const texLayer =
            face.kind === 'top' ? def.top : face.kind === 'bottom' ? def.bottom : def.side;

          // 4-corner AO
          const ao: [number, number, number, number] = [3, 3, 3, 3];
          for (let c = 0; c < 4; c++) {
            const [su, sv] = CORNER_SIGNS[c];
            const ux = face.uAxis[0] * su;
            const uy = face.uAxis[1] * su;
            const uz = face.uAxis[2] * su;
            const vx = face.vAxis[0] * sv;
            const vy = face.vAxis[1] * sv;
            const vz = face.vAxis[2] * sv;

            const s1 = isOpaqueOccluder(data, nx + ux, ny + uy, nz + uz);
            const s2 = isOpaqueOccluder(data, nx + vx, ny + vy, nz + vz);
            const corner = isOpaqueOccluder(data, nx + ux + vx, ny + uy + vy, nz + uz + vz);
            ao[c] = s1 && s2 ? 0 : 3 - (s1 + s2 + corner);
          }

          // Sun visibility via dot product + short DDA
          const dot =
            face.dir[0] * SUN_DIR.x + face.dir[1] * SUN_DIR.y + face.dir[2] * SUN_DIR.z;
          let sunLit = false;
          if (dot > 0.01) {
            const sx = wx + 0.5 + face.dir[0] * 0.55;
            const sy = y + 0.5 + face.dir[1] * 0.55;
            const sz = wz + 0.5 + face.dir[2] * 0.55;
            sunLit = sunRayClear(data, sx, sy, sz);
          }

          opaque.pushQuad(lx, y, lz, face, texLayer, ao, sunLit);
        }
      }
    }
  }

  return {
    cx,
    cz,
    opaque: opaque.finish(),
    water: water.finish(),
  };
}

function opaqueCheckWaterFace(
  water: MeshBuilder,
  lx: number,
  ly: number,
  lz: number,
  face: FaceDef,
  texLayer: number,
): void {
  water.pushQuad(lx, ly, lz, face, texLayer, [3, 3, 3, 3], true);
}
