import * as THREE from 'three';
import {
  BEACH_RADIUS,
  ISLAND_CX,
  ISLAND_CZ,
  ISLAND_RADIUS,
  OCEAN_SPAWN_RADIUS,
  SUMMIT_Y,
  WATER_LEVEL,
  type VoxelWorld,
  type WaveConfig,
  type WindState,
  cannonballInterceptRadius,
  computeCannonballVelocity,
  oceanHeightAt,
} from '@cinder/shared';

export interface BoatEntity {
  id: number;
  mesh: THREE.Group;
  hpBarFill: THREE.Mesh;
  hp: number;
  maxHp: number;
  angle: number;
  radius: number;
  speed: number;
  landed: boolean;
  skeletonsRemaining: number;
  disembarkTimer: number;
  captainSpawned: boolean;
  cannonTimer: number;
  cannonCooldown: number;
  cannonSpread: number;
  dead: boolean;
}

export interface SkeletonEntity {
  id: number;
  mesh: THREE.Group;
  hpBarFill: THREE.Mesh;
  swordArm: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  swordMat: THREE.MeshBasicMaterial;
  hp: number;
  maxHp: number;
  isCaptain: boolean;
  speed: number;
  damage: number;
  state: 'climbing' | 'engaging' | 'windup' | 'cooldown' | 'staggered';
  stateTimer: number;
  angle: number;
  radius: number;
  walkPhase: number;
  dead: boolean;
}

export interface CannonballEntity {
  id: number;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  dead: boolean;
}

export interface EnemyCallbacks {
  onCannonFire: (from: THREE.Vector3) => void;
  onCannonHitPlayer: (damage: number, pos: THREE.Vector3) => void;
  onCannonExplode: (pos: THREE.Vector3, isWater: boolean) => void;
  onSkeletonStrike: (skeleton: SkeletonEntity) => void;
  onBoatDestroyed: (pos: THREE.Vector3) => void;
  onSkeletonKilled: (pos: THREE.Vector3, isCaptain: boolean) => void;
}

function makeHealthBar(width: number, yOffset: number): { group: THREE.Group; fill: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.y = yOffset;
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(width, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide }),
  );
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.08, 0.14),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }),
  );
  fill.position.z = 0.01;
  group.add(bg, fill);
  return { group, fill };
}

function buildBoatMesh(): { group: THREE.Group; hpFill: THREE.Mesh } {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshBasicMaterial({ color: 0x5c361d });
  const trimMat = new THREE.MeshBasicMaterial({ color: 0x361f10 });

  // Blocky Minecraft-style pirate galleon hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.4, 7.2), hullMat);
  hull.position.y = 0.6;
  group.add(hull);

  const bow = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 2.2), hullMat);
  bow.position.set(0, 0.85, 4.4);
  group.add(bow);

  const stern = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.2, 2.2), trimMat);
  stern.position.set(0, 1.5, -2.8);
  group.add(stern);

  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.36, 7.2, 0.36), trimMat);
  mast.position.set(0, 4.2, 0.2);
  group.add(mast);

  const sail = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 3.6, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xeee6d0 }),
  );
  sail.position.set(0, 4.6, 0.5);
  group.add(sail);

  const badge = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.3, 0.24),
    new THREE.MeshBasicMaterial({ color: 0x1c1917 }),
  );
  badge.position.set(0, 4.6, 0.52);
  group.add(badge);

  const cannon = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.55, 1.9),
    new THREE.MeshBasicMaterial({ color: 0x262626 }),
  );
  cannon.position.set(0, 1.75, 3.2);
  group.add(cannon);

  const hpBar = makeHealthBar(4.2, 8.8);
  hpBar.group.name = 'HPBar';
  group.add(hpBar.group);
  return { group, hpFill: hpBar.fill };
}

function buildSkeletonMesh(isCaptain: boolean): {
  group: THREE.Group;
  hpFill: THREE.Mesh;
  swordArm: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  swordMat: THREE.MeshBasicMaterial;
} {
  const group = new THREE.Group();
  const s = isCaptain ? 1.35 : 1.0;
  group.scale.set(s, s, s);

  const boneMat = new THREE.MeshBasicMaterial({ color: 0xe7dfd1 });
  const coatMat = new THREE.MeshBasicMaterial({ color: isCaptain ? 0x991b1b : 0x1e3a5f });
  const hatMat = new THREE.MeshBasicMaterial({ color: 0x1c1917 });

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.26), coatMat);
  pelvis.position.y = 0.85;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.64, 0.32), coatMat);
  torso.position.y = 1.26;
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), boneMat);
  skull.position.y = 1.8;
  group.add(pelvis, torso, skull);

  const eyeMat = new THREE.MeshBasicMaterial({ color: isCaptain ? 0xff4500 : 0x111111 });
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.06), eyeMat);
  eyeL.position.set(-0.1, 1.83, 0.21);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.1;
  group.add(eyeL, eyeR);

  if (isCaptain) {
    const hat = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 0.38), hatMat);
    hat.position.set(0, 2.12, 0);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 0.42), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    trim.position.set(0, 2.02, 0);
    group.add(hat, trim);
  } else {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.45), new THREE.MeshBasicMaterial({ color: 0xb91c1c }));
    band.position.y = 1.98;
    group.add(band);
  }

  const legGeo = new THREE.BoxGeometry(0.14, 0.82, 0.14);
  const leftLeg = new THREE.Mesh(legGeo, boneMat);
  leftLeg.position.set(-0.15, 0.42, 0);
  const rightLeg = new THREE.Mesh(legGeo, boneMat);
  rightLeg.position.set(0.15, 0.42, 0);
  group.add(leftLeg, rightLeg);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.62, 0.13), boneMat);
  leftArm.position.set(-0.36, 1.25, 0.1);
  leftArm.rotation.x = -0.35;
  group.add(leftArm);

  const swordArm = new THREE.Group();
  swordArm.position.set(0.36, 1.45, 0);
  const armBone = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.56, 0.13), boneMat);
  armBone.position.set(0, -0.22, 0.18);
  armBone.rotation.x = -0.8;
  swordArm.add(armBone);

  const swordMat = new THREE.MeshBasicMaterial({ color: 0xd1d5db });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.94, 0.14), swordMat);
  blade.position.set(0, -0.05, 0.66);
  blade.rotation.x = 0.55;
  swordArm.add(blade);
  group.add(swordArm);

  const hpBar = makeHealthBar(isCaptain ? 1.65 : 1.2, 2.55);
  hpBar.group.name = 'HPBar';
  group.add(hpBar.group);

  return { group, hpFill: hpBar.fill, swordArm, leftLeg, rightLeg, swordMat };
}

export class EnemyManager {
  readonly group = new THREE.Group();
  readonly boats: BoatEntity[] = [];
  readonly skeletons: SkeletonEntity[] = [];
  readonly cannonballs: CannonballEntity[] = [];
  private nextId = 1;
  private readonly cannonGeo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
  private readonly cannonMat = new THREE.MeshBasicMaterial({ color: 0x1c1917 });
  private activeWaveConfig: WaveConfig | null = null;

  constructor(private readonly callbacks: EnemyCallbacks) {
    this.group.name = 'EnemyManager';
  }

  spawnWave(config: WaveConfig, rng: () => number): void {
    this.activeWaveConfig = config;
    const baseAngle = -Math.PI * 0.5 + (rng() - 0.5) * 0.3;
    for (let i = 0; i < config.boats; i++) {
      const spread = (i / config.boats) * Math.PI * 2 + (rng() - 0.5) * 0.32;
      this.spawnBoat(baseAngle + spread, config);
    }
  }

  spawnBoat(angle: number, config: WaveConfig): BoatEntity {
    const { group, hpFill } = buildBoatMesh();
    const boat: BoatEntity = {
      id: this.nextId++,
      mesh: group,
      hpBarFill: hpFill,
      hp: config.boatHp,
      maxHp: config.boatHp,
      angle,
      radius: OCEAN_SPAWN_RADIUS,
      speed: config.boatSpeed,
      landed: false,
      skeletonsRemaining: config.skeletonsPerBoat,
      disembarkTimer: 0.8,
      captainSpawned: false,
      cannonTimer: 2.5 + Math.random() * 3.5,
      cannonCooldown: config.cannonCooldownSec,
      cannonSpread: config.cannonSpreadMeters,
      dead: false,
    };
    group.position.set(
      ISLAND_CX + Math.cos(angle) * boat.radius,
      WATER_LEVEL,
      ISLAND_CZ + Math.sin(angle) * boat.radius,
    );
    this.group.add(group);
    this.boats.push(boat);
    return boat;
  }

  spawnSkeleton(
    angle: number,
    radius: number,
    isCaptain: boolean,
    config: WaveConfig,
    world: VoxelWorld,
  ): SkeletonEntity {
    const built = buildSkeletonMesh(isCaptain);
    const maxHp = isCaptain ? config.captainHp : config.skeletonHp;
    const skel: SkeletonEntity = {
      id: this.nextId++,
      mesh: built.group,
      hpBarFill: built.hpFill,
      swordArm: built.swordArm,
      leftLeg: built.leftLeg,
      rightLeg: built.rightLeg,
      swordMat: built.swordMat,
      hp: maxHp,
      maxHp,
      isCaptain,
      speed: isCaptain ? config.skeletonSpeed * 0.92 : config.skeletonSpeed,
      damage: isCaptain ? config.captainMeleeDamage : config.meleeDamage,
      state: 'climbing',
      stateTimer: 0,
      angle,
      radius,
      walkPhase: Math.random() * Math.PI * 2,
      dead: false,
    };
    const x = ISLAND_CX + Math.cos(angle) * radius;
    const z = ISLAND_CZ + Math.sin(angle) * radius;
    const y = Math.max(WATER_LEVEL, world.heightAt(Math.floor(x), Math.floor(z)) + 1);
    skel.mesh.position.set(x, y, z);
    this.group.add(skel.mesh);
    this.skeletons.push(skel);
    return skel;
  }

  private updateHealthBar(fill: THREE.Mesh, hp: number, maxHp: number): void {
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    fill.scale.x = Math.max(0.001, ratio);
    fill.position.x = -(1 - ratio) * 0.5 * (fill.geometry as THREE.PlaneGeometry).parameters.width;
    const mat = fill.material as THREE.MeshBasicMaterial;
    if (ratio > 0.55) mat.color.setHex(0x22c55e);
    else if (ratio > 0.25) mat.color.setHex(0xf59e0b);
    else mat.color.setHex(0xef4444);
  }

  damageBoat(boat: BoatEntity, amount: number): void {
    if (boat.dead) return;
    boat.hp -= amount;
    this.updateHealthBar(boat.hpBarFill, boat.hp, boat.maxHp);
    if (boat.hp <= 0) {
      boat.dead = true;
      this.callbacks.onBoatDestroyed(boat.mesh.position.clone());
      this.group.remove(boat.mesh);
    }
  }

  damageSkeleton(skel: SkeletonEntity, amount: number, stagger = false): void {
    if (skel.dead) return;
    skel.hp -= amount;
    this.updateHealthBar(skel.hpBarFill, skel.hp, skel.maxHp);
    if (stagger && skel.hp > 0) {
      skel.state = 'staggered';
      skel.stateTimer = 0.85;
      skel.swordMat.color.setHex(0xd1d5db);
    }
    if (skel.hp <= 0) {
      skel.dead = true;
      this.callbacks.onSkeletonKilled(skel.mesh.position.clone(), skel.isCaptain);
      this.group.remove(skel.mesh);
    }
  }

  remainingCount(): number {
    let total = 0;
    for (const b of this.boats) if (!b.dead) total += 1 + b.skeletonsRemaining;
    for (const s of this.skeletons) if (!s.dead) total += 1;
    return total;
  }

  findNearestTargetDistance(origin: THREE.Vector3, dir: THREE.Vector3): number | null {
    let best: number | null = null;
    const to = new THREE.Vector3();
    for (const b of this.boats) {
      if (b.dead) continue;
      to.copy(b.mesh.position).add(new THREE.Vector3(0, 2.5, 0)).sub(origin);
      const d = to.length();
      if (d < 1) continue;
      to.multiplyScalar(1 / d);
      if (to.dot(dir) > 0.92 && (best === null || d < best)) best = d;
    }
    for (const s of this.skeletons) {
      if (s.dead) continue;
      to.copy(s.mesh.position).add(new THREE.Vector3(0, 1.2, 0)).sub(origin);
      const d = to.length();
      if (d < 1) continue;
      to.multiplyScalar(1 / d);
      if (to.dot(dir) > 0.95 && (best === null || d < best)) best = d;
    }
    return best;
  }

  update(
    dt: number,
    timeSec: number,
    wind: WindState,
    world: VoxelWorld,
    camera: THREE.Camera,
    playerWorldPos: THREE.Vector3,
    rng: () => number,
  ): void {
    const camPos = camera.position;

    for (let i = this.boats.length - 1; i >= 0; i--) {
      const b = this.boats[i];
      if (b.dead) {
        this.boats.splice(i, 1);
        continue;
      }

      if (!b.landed) {
        b.radius -= b.speed * dt;
        if (b.radius <= ISLAND_RADIUS + 2.5) {
          b.radius = ISLAND_RADIUS + 2.5;
          b.landed = true;
          b.disembarkTimer = 0.6;
        }
      } else if (b.skeletonsRemaining > 0 && this.activeWaveConfig) {
        b.disembarkTimer -= dt;
        if (b.disembarkTimer <= 0) {
          const isCaptain = !b.captainSpawned;
          b.captainSpawned = true;
          b.skeletonsRemaining -= 1;
          b.disembarkTimer = this.activeWaveConfig.disembarkIntervalSec;
          this.spawnSkeleton(
            b.angle + (rng() - 0.5) * 0.14,
            BEACH_RADIUS,
            isCaptain,
            this.activeWaveConfig,
            world,
          );
        }
      }

      const x = ISLAND_CX + Math.cos(b.angle) * b.radius;
      const z = ISLAND_CZ + Math.sin(b.angle) * b.radius;
      const wy = oceanHeightAt(x, z, timeSec, wind);
      const wyAhead = oceanHeightAt(
        ISLAND_CX + Math.cos(b.angle) * (b.radius - 2.5),
        ISLAND_CZ + Math.sin(b.angle) * (b.radius - 2.5),
        timeSec,
        wind,
      );
      b.mesh.position.set(x, wy - 0.15, z);
      b.mesh.lookAt(ISLAND_CX, wy, ISLAND_CZ);
      b.mesh.rotateX((wy - wyAhead) * 0.08);
      b.mesh.rotateZ(Math.sin(timeSec * 2.1 + b.id) * 0.04 * (1 + wind.speed * 0.1));

      const hpObj = b.mesh.getObjectByName('HPBar');
      if (hpObj) hpObj.lookAt(camPos);

      if (b.radius < 128 && b.radius > ISLAND_RADIUS - 2) {
        b.cannonTimer -= dt;
        if (b.cannonTimer <= 0) {
          b.cannonTimer = b.cannonCooldown * (0.75 + rng() * 0.5);
          const muzzle = b.mesh.position.clone().add(new THREE.Vector3(0, 2.2, 0));
          const flightTime = Math.max(2.0, b.radius / 26);
          const v = computeCannonballVelocity(
            muzzle,
            { x: playerWorldPos.x, y: playerWorldPos.y - 0.3, z: playerWorldPos.z },
            flightTime,
            b.cannonSpread,
            rng,
          );
          const cbMesh = new THREE.Mesh(this.cannonGeo, this.cannonMat);
          cbMesh.position.copy(muzzle);
          this.group.add(cbMesh);
          this.cannonballs.push({
            id: this.nextId++,
            mesh: cbMesh,
            pos: muzzle,
            vel: new THREE.Vector3(v.x, v.y, v.z),
            age: 0,
            dead: false,
          });
          this.callbacks.onCannonFire(muzzle);
        }
      }
    }

    for (let i = this.skeletons.length - 1; i >= 0; i--) {
      const s = this.skeletons[i];
      if (s.dead) {
        this.skeletons.splice(i, 1);
        continue;
      }

      if (s.state === 'staggered') {
        s.stateTimer -= dt;
        s.swordArm.rotation.x = -0.6;
        if (s.stateTimer <= 0) s.state = s.radius <= 2.6 ? 'engaging' : 'climbing';
      } else if (s.state === 'climbing') {
        s.radius -= s.speed * dt;
        s.walkPhase += dt * (5.5 + s.speed * 1.4);
        s.leftLeg.rotation.x = Math.sin(s.walkPhase) * 0.55;
        s.rightLeg.rotation.x = -Math.sin(s.walkPhase) * 0.55;
        s.swordArm.rotation.x = Math.sin(s.walkPhase) * 0.2;
        if (s.radius <= 2.2) {
          s.radius = 2.2;
          s.state = 'engaging';
          s.stateTimer = 0.4;
        }
      } else if (s.state === 'engaging') {
        s.leftLeg.rotation.x = 0;
        s.rightLeg.rotation.x = 0;
        s.stateTimer -= dt;
        if (s.stateTimer <= 0) {
          s.state = 'windup';
          s.stateTimer = 0.65;
          s.swordMat.color.setHex(0xef4444); // Bright red parry cue
        }
      } else if (s.state === 'windup') {
        s.swordArm.rotation.x = -1.65;
        s.stateTimer -= dt;
        if (s.stateTimer <= 0) {
          s.swordMat.color.setHex(0xd1d5db);
          s.swordArm.rotation.x = 0.35;
          this.callbacks.onSkeletonStrike(s);
          s.state = 'cooldown';
          s.stateTimer = 1.15;
        }
      } else if (s.state === 'cooldown') {
        s.swordArm.rotation.x = THREE.MathUtils.lerp(s.swordArm.rotation.x, 0, dt * 5);
        s.stateTimer -= dt;
        if (s.stateTimer <= 0) {
          s.state = 'engaging';
          s.stateTimer = 0.3;
        }
      }

      const x = ISLAND_CX + Math.cos(s.angle) * s.radius;
      const z = ISLAND_CZ + Math.sin(s.angle) * s.radius;
      const y = s.radius <= 3.0 ? SUMMIT_Y + 1 : Math.max(WATER_LEVEL, world.heightAt(Math.floor(x), Math.floor(z)) + 1);
      s.mesh.position.set(x, y, z);
      s.mesh.lookAt(ISLAND_CX, y, ISLAND_CZ);

      const hpObj = s.mesh.getObjectByName('HPBar');
      if (hpObj) hpObj.lookAt(camPos);
    }

    for (let i = this.cannonballs.length - 1; i >= 0; i--) {
      const c = this.cannonballs[i];
      if (c.dead) {
        this.group.remove(c.mesh);
        this.cannonballs.splice(i, 1);
        continue;
      }
      c.age += dt;
      c.vel.y -= 9.81 * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.mesh.position.copy(c.pos);

      if (c.pos.distanceTo(playerWorldPos) < 2.2) {
        c.dead = true;
        this.callbacks.onCannonHitPlayer(14, c.pos.clone());
        this.callbacks.onCannonExplode(c.pos.clone(), false);
        continue;
      }

      const groundY = world.heightAt(Math.floor(c.pos.x), Math.floor(c.pos.z)) + 1;
      const waterY = oceanHeightAt(c.pos.x, c.pos.z, timeSec, wind);
      if (c.pos.y <= Math.max(groundY, waterY) || c.age > 12) {
        c.dead = true;
        this.callbacks.onCannonExplode(c.pos.clone(), waterY >= groundY);
      }
    }
  }

  interceptCannonballAt(pos: THREE.Vector3, playerWorldPos: THREE.Vector3, arrowRadius = 0.45): boolean {
    for (const c of this.cannonballs) {
      if (c.dead) continue;
      const hitR = cannonballInterceptRadius(c.pos.distanceTo(playerWorldPos)) + arrowRadius;
      if (c.pos.distanceTo(pos) <= hitR) {
        c.dead = true;
        this.callbacks.onCannonExplode(c.pos.clone(), false);
        return true;
      }
    }
    return false;
  }

  clear(): void {
    for (const b of this.boats) this.group.remove(b.mesh);
    for (const s of this.skeletons) this.group.remove(s.mesh);
    for (const c of this.cannonballs) this.group.remove(c.mesh);
    this.boats.length = 0;
    this.skeletons.length = 0;
    this.cannonballs.length = 0;
  }
}
