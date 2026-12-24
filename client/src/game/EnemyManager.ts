import * as THREE from 'three';
import {
  BEACH_RADIUS,
  ISLAND_RADIUS,
  OCEAN_SPAWN_RADIUS,
  SUMMIT_RADIUS,
  SUMMIT_Y,
  type WaveConfig,
  type WindState,
  cannonballInterceptRadius,
  computeCannonballVelocity,
  islandHeightAt,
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
  swordMat: THREE.MeshStandardMaterial;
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
    new THREE.PlaneGeometry(width, 0.22),
    new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide }),
  );
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.06, 0.14),
    new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }),
  );
  fill.position.z = 0.01;
  group.add(bg, fill);
  return { group, fill };
}

function buildBoatMesh(): { group: THREE.Group; hpFill: THREE.Mesh } {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1a, roughness: 0.88, flatShading: true });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.9 });

  const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.3, 6.8), hullMat);
  hull.position.y = 0.5;
  group.add(hull);

  const bow = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.0, 4), hullMat);
  bow.rotation.x = Math.PI * 0.5;
  bow.rotation.z = Math.PI * 0.25;
  bow.scale.set(1.0, 1.0, 0.6);
  bow.position.set(0, 0.6, 4.4);
  group.add(bow);

  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 6.6, 6), trimMat);
  mast.position.set(0, 3.8, 0);
  group.add(mast);

  const sail = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 3.4, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xe5dcc5, roughness: 0.95 }),
  );
  sail.position.set(0, 4.3, 0.35);
  group.add(sail);

  // Dark pirate skull badge on sail
  const badge = new THREE.Mesh(
    new THREE.CircleGeometry(0.75, 10),
    new THREE.MeshBasicMaterial({ color: 0x1c1917, side: THREE.DoubleSide }),
  );
  badge.position.set(0, 4.3, 0.45);
  group.add(badge);

  // Cannon barrel pointing forward
  const cannon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.28, 1.6, 8),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.7, roughness: 0.4 }),
  );
  cannon.rotation.x = Math.PI * 0.42;
  cannon.position.set(0, 1.5, 2.7);
  group.add(cannon);

  const hpBar = makeHealthBar(3.6, 8.2);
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
  swordMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const s = isCaptain ? 1.35 : 1.0;
  group.scale.set(s, s, s);

  const boneMat = new THREE.MeshStandardMaterial({ color: 0xe7dfd1, roughness: 0.7 });
  const coatMat = new THREE.MeshStandardMaterial({
    color: isCaptain ? 0x991b1b : 0x1e3a5f,
    roughness: 0.85,
  });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.9 });

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.24), coatMat);
  pelvis.position.y = 0.85;
  group.add(pelvis);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.3), coatMat);
  torso.position.y = 1.25;
  group.add(torso);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.36), boneMat);
  skull.position.y = 1.76;
  group.add(skull);

  const eyeMat = new THREE.MeshBasicMaterial({ color: isCaptain ? 0xff4500 : 0x111111 });
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.05), eyeMat);
  eyeL.position.set(-0.09, 1.79, 0.18);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.09;
  group.add(eyeL, eyeR);

  if (isCaptain) {
    // Pirate bicorne hat with gold trim
    const hat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.22, 0.34), hatMat);
    hat.position.set(0, 2.04, 0);
    group.add(hat);
    const plume = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.35, 5),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    plume.position.set(0.28, 2.18, 0);
    plume.rotation.z = -0.35;
    group.add(plume);
  } else {
    // Red bandana
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(0.41, 0.12, 0.39),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.8 }),
    );
    band.position.y = 1.94;
    group.add(band);
  }

  const legGeo = new THREE.CylinderGeometry(0.07, 0.06, 0.8, 6);
  const leftLeg = new THREE.Mesh(legGeo, boneMat);
  leftLeg.position.set(-0.14, 0.42, 0);
  const rightLeg = new THREE.Mesh(legGeo, boneMat);
  rightLeg.position.set(0.14, 0.42, 0);
  group.add(leftLeg, rightLeg);

  // Off-hand arm
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.62, 6), boneMat);
  leftArm.position.set(-0.34, 1.25, 0.1);
  leftArm.rotation.x = -0.35;
  group.add(leftArm);

  // Sword arm pivot
  const swordArm = new THREE.Group();
  swordArm.position.set(0.34, 1.45, 0);
  const armBone = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.56, 6), boneMat);
  armBone.position.set(0, -0.22, 0.18);
  armBone.rotation.x = -0.8;
  swordArm.add(armBone);

  const swordMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    metalness: 0.8,
    roughness: 0.25,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.92, 0.12), swordMat);
  blade.position.set(0, -0.05, 0.65);
  blade.rotation.x = 0.55;
  swordArm.add(blade);
  group.add(swordArm);

  const hpBar = makeHealthBar(isCaptain ? 1.55 : 1.15, 2.45);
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
  private readonly cannonGeo = new THREE.SphereGeometry(0.42, 10, 8);
  private readonly cannonMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    metalness: 0.5,
    roughness: 0.5,
    emissive: 0x3b0f05,
    emissiveIntensity: 0.35,
  });
  private activeWaveConfig: WaveConfig | null = null;

  constructor(private readonly callbacks: EnemyCallbacks) {
    this.group.name = 'EnemyManager';
  }

  spawnWave(config: WaveConfig, rng: () => number): void {
    this.activeWaveConfig = config;
    const baseAngle = rng() * Math.PI * 2;
    for (let i = 0; i < config.boats; i++) {
      const spread = ((i / config.boats) * Math.PI * 2) + (rng() - 0.5) * 0.35;
      const angle = baseAngle + spread;
      this.spawnBoat(angle, config);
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
    group.position.set(Math.cos(angle) * boat.radius, 0, Math.sin(angle) * boat.radius);
    this.group.add(group);
    this.boats.push(boat);
    return boat;
  }

  spawnSkeleton(angle: number, radius: number, isCaptain: boolean, config: WaveConfig): SkeletonEntity {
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
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    skel.mesh.position.set(x, islandHeightAt(x, z), z);
    this.group.add(skel.mesh);
    this.skeletons.push(skel);
    return skel;
  }

  private updateHealthBar(fill: THREE.Mesh, hp: number, maxHp: number): void {
    const ratio = Math.max(0, Math.min(1, hp / maxHp));
    fill.scale.x = Math.max(0.001, ratio);
    fill.position.x = -(1 - ratio) * 0.5 * ((fill.geometry as THREE.PlaneGeometry).parameters.width);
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
      skel.swordMat.emissive.setHex(0x000000);
      skel.swordMat.emissiveIntensity = 0;
    }
    if (skel.hp <= 0) {
      skel.dead = true;
      this.callbacks.onSkeletonKilled(skel.mesh.position.clone(), skel.isCaptain);
      this.group.remove(skel.mesh);
    }
  }

  remainingCount(): number {
    let total = 0;
    for (const b of this.boats) {
      if (!b.dead) total += 1 + b.skeletonsRemaining;
    }
    for (const s of this.skeletons) {
      if (!s.dead) total += 1;
    }
    return total;
  }

  findNearestTargetDistance(origin: THREE.Vector3, dir: THREE.Vector3): number | null {
    let best: number | null = null;
    const to = new THREE.Vector3();
    for (const b of this.boats) {
      if (b.dead) continue;
      to.copy(b.mesh.position).add(new THREE.Vector3(0, 2, 0)).sub(origin);
      const d = to.length();
      if (d < 1) continue;
      to.multiplyScalar(1 / d);
      if (to.dot(dir) > 0.94 && (best === null || d < best)) best = d;
    }
    for (const s of this.skeletons) {
      if (s.dead) continue;
      to.copy(s.mesh.position).add(new THREE.Vector3(0, 1.2, 0)).sub(origin);
      const d = to.length();
      if (d < 1) continue;
      to.multiplyScalar(1 / d);
      if (to.dot(dir) > 0.96 && (best === null || d < best)) best = d;
    }
    return best;
  }

  update(
    dt: number,
    timeSec: number,
    wind: WindState,
    camera: THREE.Camera,
    playerWorldPos: THREE.Vector3,
    rng: () => number,
  ): void {
    const camPos = camera.position;

    // Boats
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
            BEACH_RADIUS + 1.5,
            isCaptain,
            this.activeWaveConfig,
          );
        }
      }

      const x = Math.cos(b.angle) * b.radius;
      const z = Math.sin(b.angle) * b.radius;
      const wy = oceanHeightAt(x, z, timeSec, wind);
      const wyAhead = oceanHeightAt(
        Math.cos(b.angle) * (b.radius - 2.5),
        Math.sin(b.angle) * (b.radius - 2.5),
        timeSec,
        wind,
      );
      b.mesh.position.set(x, wy - 0.15, z);
      b.mesh.lookAt(0, wy, 0);
      b.mesh.rotateX((wy - wyAhead) * 0.08);
      b.mesh.rotateZ(Math.sin(timeSec * 2.1 + b.id) * 0.04 * (1 + wind.speed * 0.1));

      // Billboard HP bar
      const hpObj = b.mesh.getObjectByName('HPBar');
      if (hpObj) hpObj.lookAt(camPos);

      // Cannon fire while approaching or landed
      if (b.radius < 155 && b.radius > ISLAND_RADIUS - 2) {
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

    // Skeletons
    for (let i = this.skeletons.length - 1; i >= 0; i--) {
      const s = this.skeletons[i];
      if (s.dead) {
        this.skeletons.splice(i, 1);
        continue;
      }

      if (s.state === 'staggered') {
        s.stateTimer -= dt;
        s.swordArm.rotation.x = -0.6;
        if (s.stateTimer <= 0) {
          s.state = s.radius <= SUMMIT_RADIUS - 2.2 ? 'engaging' : 'climbing';
        }
      } else if (s.state === 'climbing') {
        s.radius -= s.speed * dt;
        s.walkPhase += dt * (5.5 + s.speed * 1.4);
        s.leftLeg.rotation.x = Math.sin(s.walkPhase) * 0.55;
        s.rightLeg.rotation.x = -Math.sin(s.walkPhase) * 0.55;
        s.swordArm.rotation.x = Math.sin(s.walkPhase) * 0.2;
        if (s.radius <= 2.3) {
          s.radius = 2.3;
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
          s.swordMat.emissive.setHex(0xef4444);
          s.swordMat.emissiveIntensity = 1.4;
        }
      } else if (s.state === 'windup') {
        // Raise sword overhead with bright red parry cue
        s.swordArm.rotation.x = -1.65;
        s.stateTimer -= dt;
        if (s.stateTimer <= 0) {
          s.swordMat.emissive.setHex(0x000000);
          s.swordMat.emissiveIntensity = 0;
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

      const x = Math.cos(s.angle) * s.radius;
      const z = Math.sin(s.angle) * s.radius;
      const y = islandHeightAt(x, z);
      s.mesh.position.set(x, y, z);
      s.mesh.lookAt(0, y, 0);

      const hpObj = s.mesh.getObjectByName('HPBar');
      if (hpObj) hpObj.lookAt(camPos);
    }

    // Cannonballs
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

      const distToPlayer = c.pos.distanceTo(playerWorldPos);
      if (distToPlayer < 2.1) {
        c.dead = true;
        this.callbacks.onCannonHitPlayer(14, c.pos.clone());
        this.callbacks.onCannonExplode(c.pos.clone(), false);
        continue;
      }

      const groundY = islandHeightAt(c.pos.x, c.pos.z);
      const waterY = oceanHeightAt(c.pos.x, c.pos.z, timeSec, wind);
      if (c.pos.y <= Math.max(groundY, waterY) || c.age > 12) {
        c.dead = true;
        this.callbacks.onCannonExplode(c.pos.clone(), waterY >= groundY);
      }
    }
  }

  interceptCannonballAt(pos: THREE.Vector3, playerWorldPos: THREE.Vector3, arrowRadius = 0.4): boolean {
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
