import * as THREE from 'three';
import {
  type ArrowKind,
  type ArrowStrength,
  type WindState,
  arrowBaseDamage,
  arrowBlastRadius,
  islandHeightAt,
  oceanHeightAt,
  stepBallistic,
} from '@cinder/shared';
import type { EnemyManager } from './EnemyManager.js';
import type { SlotMachine } from './SlotMachine.js';
import type { ExplosionFX } from './ExplosionFX.js';

interface ArrowEntity {
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  kind: ArrowKind;
  strength: ArrowStrength;
  age: number;
  hasSplit: boolean;
  startPos: THREE.Vector3;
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

const ARROW_COLORS: Record<ArrowKind, number> = {
  bomb: 0xf97316,
  jumbo: 0xef4444,
  triple: 0xfacc15,
  laser: 0x38bdf8,
  mine: 0xa855f7,
};

function buildArrowMesh(kind: ArrowKind): THREE.Group {
  const g = new THREE.Group();
  const scale = kind === 'jumbo' ? 1.8 : 1.0;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03 * scale, 0.03 * scale, 1.05 * scale, 6),
    new THREE.MeshBasicMaterial({ color: 0x8b5a2b }),
  );
  shaft.rotation.x = Math.PI * 0.5;
  g.add(shaft);

  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.11 * scale, 8, 6),
    new THREE.MeshBasicMaterial({ color: ARROW_COLORS[kind] }),
  );
  tip.position.z = -0.56 * scale;
  g.add(tip);
  return g;
}

function buildMineMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.55, 0),
    new THREE.MeshStandardMaterial({ color: 0x2e1065, roughness: 0.5, metalness: 0.6 }),
  );
  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xc084fc }),
  );
  beacon.position.y = 0.55;
  g.add(body, beacon);
  return g;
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

  constructor(
    private readonly enemies: EnemyManager,
    private readonly fx: ExplosionFX,
    private readonly callbacks: ProjectileCallbacks,
  ) {
    this.group.name = 'ProjectileManager';
  }

  spawnArrow(
    origin: THREE.Vector3,
    velocity: THREE.Vector3,
    kind: ArrowKind,
    strength: ArrowStrength = 'normal',
    hasSplit = false,
  ): void {
    const mesh = buildArrowMesh(kind);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(velocity));
    this.group.add(mesh);
    this.arrows.push({
      mesh,
      pos: origin.clone(),
      vel: velocity.clone(),
      kind,
      strength,
      age: 0,
      hasSplit,
      startPos: origin.clone(),
      dead: false,
    });
  }

  private detonate(
    pos: THREE.Vector3,
    kind: ArrowKind,
    strength: ArrowStrength,
    isWater: boolean,
  ): void {
    const radius = arrowBlastRadius(kind);
    const maxDmg = arrowBaseDamage(kind, strength);
    this.callbacks.onExplosion(pos, radius, isWater, kind);

    for (const b of this.enemies.boats) {
      if (b.dead) continue;
      const d = b.mesh.position.distanceTo(pos);
      if (d <= radius + 3.8) {
        const falloff = Math.max(0.35, 1 - d / (radius + 5.5));
        this.enemies.damageBoat(b, maxDmg * falloff);
      }
    }

    for (const s of this.enemies.skeletons) {
      if (s.dead) continue;
      const d = s.mesh.position.distanceTo(pos);
      if (d <= radius + 1.4) {
        const falloff = Math.max(0.4, 1 - d / (radius + 2.5));
        this.enemies.damageSkeleton(s, maxDmg * falloff, true);
      }
    }
  }

  private plantMine(pos: THREE.Vector3, onWater: boolean, strength: ArrowStrength): void {
    const mesh = buildMineMesh();
    mesh.position.copy(pos);
    this.group.add(mesh);
    this.mines.push({
      mesh,
      pos: pos.clone(),
      onWater,
      beepTimer: 0.6,
      strength,
      dead: false,
    });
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
      if (a.age > 9) {
        a.dead = true;
        continue;
      }

      // Triple arrow splits after 0.32s into 3 fanned arrows
      if (a.kind === 'triple' && !a.hasSplit && a.age >= 0.32) {
        a.hasSplit = true;
        const speed = a.vel.length();
        const forward = a.vel.clone().normalize();
        const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
        for (const side of [-1, 1]) {
          const dir = forward.clone().addScaledVector(right, side * 0.14).normalize();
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

        // Slot machine shootable button check
        if (slotMachine.checkButtonHit(a.pos, 0.9)) {
          a.dead = true;
          this.callbacks.onSlotButtonHit();
          break;
        }

        // Cannonball air interception
        if (this.enemies.interceptCannonballAt(a.pos, playerWorldPos, a.kind === 'jumbo' ? 0.9 : 0.45)) {
          a.dead = true;
          this.callbacks.onIntercept(a.pos.clone());
          if (a.kind === 'laser') this.fx.spawnLaserTracer(a.startPos, a.pos);
          break;
        }

        // Direct boat hit
        let hit = false;
        for (const b of this.enemies.boats) {
          if (b.dead) continue;
          const bCenter = b.mesh.position.clone().add(new THREE.Vector3(0, 2.2, 0));
          if (bCenter.distanceTo(a.pos) <= 4.1) {
            hit = true;
            break;
          }
        }
        if (hit) {
          a.dead = true;
          if (a.kind === 'laser') this.fx.spawnLaserTracer(a.startPos, a.pos);
          this.detonate(a.pos, a.kind, a.strength, false);
          break;
        }

        // Direct skeleton hit
        for (const sk of this.enemies.skeletons) {
          if (sk.dead) continue;
          const sCenter = sk.mesh.position.clone().add(new THREE.Vector3(0, 1.15, 0));
          if (sCenter.distanceTo(a.pos) <= (sk.isCaptain ? 1.65 : 1.25)) {
            hit = true;
            break;
          }
        }
        if (hit) {
          a.dead = true;
          if (a.kind === 'laser') this.fx.spawnLaserTracer(a.startPos, a.pos);
          this.detonate(a.pos, a.kind, a.strength, false);
          break;
        }

        // Terrain / ocean collision
        const groundY = islandHeightAt(a.pos.x, a.pos.z);
        const waterY = oceanHeightAt(a.pos.x, a.pos.z, timeSec, wind);
        const hitWater = waterY >= groundY && a.pos.y <= waterY;
        const hitGround = groundY > waterY && a.pos.y <= groundY;
        if (hitWater || hitGround) {
          a.dead = true;
          if (a.kind === 'laser') this.fx.spawnLaserTracer(a.startPos, a.pos);
          if (a.kind === 'mine') {
            const p = a.pos.clone();
            p.y = hitWater ? waterY : groundY + 0.15;
            this.plantMine(p, hitWater, a.strength);
          } else {
            this.detonate(a.pos, a.kind, a.strength, hitWater);
          }
          break;
        }
      }

      if (!a.dead) {
        a.mesh.position.copy(a.pos);
        // Arrow mesh tip points -Z, so orient toward pos + vel reversed
        const back = a.pos.clone().sub(a.vel);
        a.mesh.lookAt(back);
      }
    }

    // Active mines bobbing on waves / sitting on slopes
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      if (m.dead) {
        this.group.remove(m.mesh);
        this.mines.splice(i, 1);
        continue;
      }

      if (m.onWater) {
        m.pos.y = oceanHeightAt(m.pos.x, m.pos.z, timeSec, wind);
      }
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
        this.detonate(m.pos, 'mine', m.strength, m.onWater);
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
