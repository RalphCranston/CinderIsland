import * as THREE from 'three';
import {
  type ArrowKind,
  type ArrowStrength,
  type RemovedVoxel,
  type VoxelWorld,
  type WindState,
  arrowBaseDamage,
  arrowBlastRadius,
  carveCrater,
  oceanHeightAt,
  stepBallistic,
} from '@cinder/shared';
import type { ChunkManager } from '../voxel/ChunkManager.js';
import type { EnemyManager } from './EnemyManager.js';
import type { ExplosionFX } from './ExplosionFX.js';
import type { SlotMachine } from './SlotMachine.js';

const ARROW_COLORS: Record<ArrowKind, number> = {
  bomb: 0xff8800,
  jumbo: 0xef4444,
  triple: 0xfacc15,
  laser: 0x38bdf8,
  mine: 0xa855f7,
};

/** Exact Bombers' Canyon bomb-arrow mesh with color-coded fuse for special arrows. */
export function createBombArrowMesh(kind: ArrowKind = 'bomb'): THREE.Group {
  const arrow = new THREE.Group();
  const sc = kind === 'jumbo' ? 1.6 : 1.0;

  const shaftGeo = new THREE.CylinderGeometry(0.022 * sc, 0.022 * sc, 0.85 * sc, 6);
  shaftGeo.rotateX(Math.PI * 0.5);
  arrow.add(new THREE.Mesh(shaftGeo, new THREE.MeshBasicMaterial({ color: 0x8b5a2b })));

  const bomb = new THREE.Mesh(
    new THREE.SphereGeometry(0.095 * sc, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x262626 }),
  );
  bomb.position.z = -0.46 * sc;
  arrow.add(bomb);

  const fuse = new THREE.Mesh(
    new THREE.SphereGeometry(0.045 * sc, 8, 6),
    new THREE.MeshBasicMaterial({ color: ARROW_COLORS[kind] }),
  );
  fuse.name = 'Fuse';
  fuse.position.set(0, 0.075 * sc, -0.5 * sc);
  arrow.add(fuse);

  const fletchGeo = new THREE.BoxGeometry(0.11 * sc, 0.008 * sc, 0.16 * sc);
  const fletchMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const f1 = new THREE.Mesh(fletchGeo, fletchMat);
  f1.position.z = 0.36 * sc;
  const f2 = f1.clone();
  f2.rotation.z = Math.PI * 0.5;
  arrow.add(f1, f2);

  return arrow;
}

interface ArrowEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  kind: ArrowKind;
  strength: ArrowStrength;
  age: number;
  trailTimer: number;
  hasSplit: boolean;
  startPos: THREE.Vector3;
  seed: number;
  dead: boolean;
}

interface MineEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  onWater: boolean;
  beepTimer: number;
  strength: ArrowStrength;
  dead: boolean;
}

export interface ProjectileCallbacks {
  onExplosion: (pos: THREE.Vector3, radius: number, isWater: boolean, kind: ArrowKind) => void;
  onIntercept: (pos: THREE.Vector3) => void;
  onMineBeep: () => void;
  onSlotButtonHit: () => void;
}

export class ProjectileManager {
  readonly group = new THREE.Group();
  private readonly arrows: ArrowEntity[] = [];
  private readonly mines: MineEntity[] = [];
  private shotCounter = 0;

  constructor(
    private world: VoxelWorld,
    private chunkManager: ChunkManager,
    private readonly enemies: EnemyManager,
    private readonly fx: ExplosionFX,
    private readonly callbacks: ProjectileCallbacks,
  ) {
    this.group.name = 'ProjectileManager';
  }

  setWorld(world: VoxelWorld, chunkManager: ChunkManager): void {
    this.world = world;
    this.chunkManager = chunkManager;
  }

  spawnArrow(
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    kind: ArrowKind,
    strength: ArrowStrength = 'normal',
    hasSplit = false,
  ): void {
    const mesh = createBombArrowMesh(kind);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().sub(velocity));
    this.group.add(mesh);
    this.arrows.push({
      mesh,
      pos: origin.clone(),
      vel: velocity.clone(),
      kind,
      strength,
      age: 0,
      trailTimer: 0,
      hasSplit,
      startPos: origin.clone(),
      seed: ++this.shotCounter * 97,
      dead: false,
    });
  }

  detonateAt(
    pos: THREE.Vector3,
    kind: ArrowKind,
    strength: ArrowStrength,
    isWater: boolean,
    carveVoxelRadius = 0,
    seed = 0,
  ): void {
    const radius = carveVoxelRadius > 0 ? carveVoxelRadius : arrowBlastRadius(kind);
    const maxDmg = arrowBaseDamage(kind, strength);
    let removed: RemovedVoxel[] = [];

    if (!isWater) {
      const crater = carveCrater(this.world, { x: pos.x, y: pos.y, z: pos.z }, radius * 0.72, seed);
      removed = crater.removed;
      this.chunkManager.patchWorkers(crater.patches);
      this.chunkManager.enqueueChunks(crater.dirtyChunks);
    }

    if (isWater) {
      this.fx.spawnSplash(pos);
    } else {
      this.fx.spawnExplosion(pos, removed, radius / 6.2);
    }
    this.callbacks.onExplosion(pos, radius, isWater, kind);

    for (const b of this.enemies.boats) {
      if (b.dead) continue;
      const d = b.mesh.position.distanceTo(pos);
      if (d <= radius + 4.0) {
        this.enemies.damageBoat(b, maxDmg * Math.max(0.35, 1 - d / (radius + 5.5)));
      }
    }
    for (const s of this.enemies.skeletons) {
      if (s.dead) continue;
      const d = s.mesh.position.distanceTo(pos);
      if (d <= radius + 1.5) {
        this.enemies.damageSkeleton(s, maxDmg * Math.max(0.4, 1 - d / (radius + 2.5)), true);
      }
    }
  }

  private plantMine(pos: THREE.Vector3, onWater: boolean, strength: ArrowStrength): void {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshBasicMaterial({ color: 0x3b0764 })));
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial({ color: 0xc084fc }));
    beacon.position.y = 0.62;
    g.add(beacon);
    g.position.copy(pos);
    this.group.add(g);
    this.mines.push({ mesh: g, pos: pos.clone(), onWater, beepTimer: 0.6, strength, dead: false });
  }

  update(
    dt: number,
    timeSec: number,
    wind: WindState,
    playerWorldPos: THREE.Vector3,
    slotMachine: SlotMachine,
  ): void {
    const subSteps = 2;
    const hDt = dt / subSteps;

    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      if (a.dead) {
        this.group.remove(a.mesh);
        this.arrows.splice(i, 1);
        continue;
      }

      a.age += dt;
      a.trailTimer += dt;
      if (a.trailTimer >= 0.045) {
        a.trailTimer = 0;
        this.fx.spawnTrailPuff(a.pos);
      }
      if (a.age > 9) {
        a.dead = true;
        continue;
      }

      if (a.kind === 'triple' && !a.hasSplit && a.age >= 0.32) {
        a.hasSplit = true;
        const speed = a.vel.length();
        const fwd = a.vel.clone().normalize();
        const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
        for (const side of [-1, 1]) {
          const dir = fwd.clone().addScaledVector(right, side * 0.14).normalize();
          this.spawnArrow(a.pos.clone(), dir.multiplyScalar(speed), 'triple', a.strength, true);
        }
        this.fx.spawnSparkBurst(a.pos, 0xfacc15, 8);
      }

      for (let s = 0; s < subSteps; s++) {
        const next = stepBallistic(
          { x: a.pos.x, y: a.pos.y, z: a.pos.z },
          { x: a.vel.x, y: a.vel.y, z: a.vel.z },
          hDt,
          wind,
          a.kind,
        );
        a.pos.set(next.pos.x, next.pos.y, next.pos.z);
        a.vel.set(next.vel.x, next.vel.y, next.vel.z);

        if (slotMachine.checkButtonHit(a.pos, 0.9)) {
          a.dead = true;
          this.callbacks.onSlotButtonHit();
          break;
        }

        if (this.enemies.interceptCannonballAt(a.pos, playerWorldPos, a.kind === 'jumbo' ? 0.9 : 0.45)) {
          a.dead = true;
          this.callbacks.onIntercept(a.pos.clone());
          if (a.kind === 'laser') this.fx.spawnLaserTracer(a.startPos, a.pos);
          break;
        }

        let hit = false;
        for (const b of this.enemies.boats) {
          if (b.dead) continue;
          const bCenter = b.mesh.position.clone().add(new THREE.Vector3(0, 2.4, 0));
          if (bCenter.distanceTo(a.pos) <= 4.3) {
            hit = true;
            break;
          }
        }
        if (hit) {
          a.dead = true;
          if (a.kind === 'laser') this.fx.spawnLaserTracer(a.startPos, a.pos);
          this.detonateAt(a.pos, a.kind, a.strength, false, 0, a.seed);
          break;
        }

        for (const sk of this.enemies.skeletons) {
          if (sk.dead) continue;
          const sCenter = sk.mesh.position.clone().add(new THREE.Vector3(0, 1.15, 0));
          if (sCenter.distanceTo(a.pos) <= (sk.isCaptain ? 1.7 : 1.3)) {
            hit = true;
            break;
          }
        }
        if (hit) {
          a.dead = true;
          if (a.kind === 'laser') this.fx.spawnLaserTracer(a.startPos, a.pos);
          this.detonateAt(a.pos, a.kind, a.strength, false, 0, a.seed);
          break;
        }

        // Check actual voxel world collision OR ocean surface
        const block = this.world.get(Math.floor(a.pos.x), Math.floor(a.pos.y), Math.floor(a.pos.z));
        const waterY = oceanHeightAt(a.pos.x, a.pos.z, timeSec, wind);
        const hitVoxel = block !== 0 && block !== 10;
        const hitWater = !hitVoxel && a.pos.y <= waterY;
        if (hitVoxel || hitWater) {
          a.dead = true;
          if (a.kind === 'laser') this.fx.spawnLaserTracer(a.startPos, a.pos);
          if (a.kind === 'mine') {
            const p = a.pos.clone();
            p.y = hitWater ? waterY : a.pos.y + 0.45;
            this.plantMine(p, hitWater, a.strength);
          } else {
            this.detonateAt(a.pos, a.kind, a.strength, hitWater, 0, a.seed);
          }
          break;
        }
      }

      if (!a.dead) {
        a.mesh.position.copy(a.pos);
        a.mesh.lookAt(a.pos.clone().sub(a.vel));
      }
    }

    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      if (m.dead) {
        this.group.remove(m.mesh);
        this.mines.splice(i, 1);
        continue;
      }
      if (m.onWater) m.pos.y = oceanHeightAt(m.pos.x, m.pos.z, timeSec, wind);
      m.mesh.position.copy(m.pos);
      m.mesh.rotation.y += dt * 0.8;
      m.beepTimer -= dt;
      if (m.beepTimer <= 0) {
        m.beepTimer = 1.6;
        this.callbacks.onMineBeep();
      }
      let triggered = false;
      for (const b of this.enemies.boats) {
        if (!b.dead && b.mesh.position.distanceTo(m.pos) <= 6.2) {
          triggered = true;
          break;
        }
      }
      if (!triggered) {
        for (const sk of this.enemies.skeletons) {
          if (!sk.dead && sk.mesh.position.distanceTo(m.pos) <= 4.2) {
            triggered = true;
            break;
          }
        }
      }
      if (triggered) {
        m.dead = true;
        this.detonateAt(m.pos, 'mine', m.strength, m.onWater, 0, ++this.shotCounter * 97);
      }
    }
  }

  clear(): void {
    for (const a of this.arrows) this.group.remove(a.mesh);
    for (const m of this.mines) this.group.remove(m.mesh);
    this.arrows.length = 0;
    this.mines.length = 0;
  }
}
