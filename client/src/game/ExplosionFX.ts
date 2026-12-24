import * as THREE from 'three';
import { BlockId, GRAVITY, type RemovedVoxel, type Vec3 } from '@cinder/shared';

const MAX_DEBRIS = 180;
const MAX_SMOKE = 130;

interface DebrisItem {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
  floorY: number;
}

interface SmokeItem {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  maxScale: number;
  age: number;
  maxAge: number;
}

interface FlashItem {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

interface TracerItem {
  line: THREE.Line;
  age: number;
  maxAge: number;
}

const BLOCK_TINTS: Partial<Record<BlockId, number>> = {
  [BlockId.GRASS]: 0x62a03c,
  [BlockId.DIRT]: 0x7c5436,
  [BlockId.STONE]: 0x7d7a76,
  [BlockId.ROCK_ORANGE]: 0xc07648,
  [BlockId.ROCK_TAN]: 0xb2926e,
  [BlockId.ROCK_RED]: 0xa4563e,
  [BlockId.SAND]: 0xd6c696,
  [BlockId.GRAVEL]: 0x827e78,
  [BlockId.LOG_OAK]: 0x6a4a2c,
  [BlockId.LEAVES_OAK]: 0x3b762a,
  [BlockId.LOG_SPRUCE]: 0x4a3220,
  [BlockId.LEAVES_SPRUCE]: 0x2c5c3a,
  [BlockId.COBBLE]: 0x7e7c78,
  [BlockId.PLANK]: 0xa87e4c,
  [BlockId.CHARRED]: 0x282222,
};

/**
 * Bombers' Canyon voxel explosion VFX (flying block cubes, rising smoke puffs,
 * flashes, water splashes, arrow trails) + Cinder Island sparks and laser tracers.
 */
export class ExplosionFX {
  readonly group = new THREE.Group();
  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly debrisPool: DebrisItem[] = [];
  private readonly smokePool: SmokeItem[] = [];
  private readonly flashes: FlashItem[] = [];
  private readonly tracers: TracerItem[] = [];
  private readonly flashGeo = new THREE.SphereGeometry(1, 10, 8);
  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private debrisCursor = 0;
  private smokeCursor = 0;

  constructor() {
    this.group.name = 'ExplosionFX';
    const debrisGeo = new THREE.BoxGeometry(0.4, 0.4, 0.4);
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_DEBRIS);
    this.debrisMesh.frustumCulled = false;

    const smokeGeo = new THREE.BoxGeometry(0.9, 0.9, 0.9);
    this.smokeMesh = new THREE.InstancedMesh(
      smokeGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 }),
      MAX_SMOKE,
    );
    this.smokeMesh.frustumCulled = false;

    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.debrisPool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        rotVel: new THREE.Vector3(),
        age: 0,
        maxAge: 2.0,
        floorY: 2,
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
      this.debrisMesh.setColorAt(i, this.tmpColor.setHex(0xffffff));
    }
    for (let i = 0; i < MAX_SMOKE; i++) {
      this.smokePool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: 0,
        maxScale: 1,
        age: 0,
        maxAge: 3.0,
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
      this.smokeMesh.setColorAt(i, this.tmpColor.setHex(0x606060));
    }
    this.group.add(this.debrisMesh, this.smokeMesh);
  }

  spawnExplosion(impact: Vec3, removed: readonly RemovedVoxel[], scale = 1): void {
    const flash = new THREE.Mesh(
      this.flashGeo,
      new THREE.MeshBasicMaterial({ color: 0xffb833, transparent: true, opacity: 0.9 }),
    );
    flash.position.set(impact.x, impact.y, impact.z);
    flash.scale.setScalar(1.1 * scale);
    this.group.add(flash);
    this.flashes.push({ mesh: flash, age: 0, maxAge: 0.34 });

    const step = Math.max(1, Math.floor(removed.length / 50));
    let spawned = 0;
    for (let i = 0; i < removed.length && spawned < 50; i += step) {
      const rv = removed[i];
      this.spawnDebrisCube(rv.x + 0.5, rv.y + 0.5, rv.z + 0.5, impact, BLOCK_TINTS[rv.block] ?? 0x908070);
      spawned++;
    }
    // Guarantee visible block burst even on water/boat hits
    while (spawned < 16) {
      this.spawnDebrisCube(impact.x, impact.y, impact.z, impact, spawned % 2 === 0 ? 0xff7a1a : 0x6a4a2c);
      spawned++;
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < 24; i++) {
      const idx = this.smokeCursor;
      this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
      const s = this.smokePool[idx];
      s.active = true;
      s.pos.set(impact.x + (Math.random() - 0.5) * 4.5, impact.y + Math.random() * 1.5, impact.z + (Math.random() - 0.5) * 4.5);
      s.vel.set((Math.random() - 0.5) * 1.8, 3.2 + Math.random() * 4.0, (Math.random() - 0.5) * 1.8);
      s.scale = 0.9 * scale;
      s.maxScale = (2.6 + Math.random() * 2.0) * scale;
      s.age = 0;
      s.maxAge = 2.6 + Math.random() * 1.2;
      this.smokeMesh.setColorAt(idx, this.tmpColor.setHex(i < 5 ? 0x6b3f23 : 0x3b3d42));
    }
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  private spawnDebrisCube(x: number, y: number, z: number, impact: Vec3, tint: number): void {
    const idx = this.debrisCursor;
    this.debrisCursor = (this.debrisCursor + 1) % MAX_DEBRIS;
    const item = this.debrisPool[idx];
    item.active = true;
    item.pos.set(x, y, z);
    const ox = x - impact.x;
    const oz = z - impact.z;
    const len = Math.hypot(ox, oz) || 1;
    const spd = 4 + Math.random() * 10;
    item.vel.set((ox / len) * spd + (Math.random() - 0.5) * 4, 6 + Math.random() * 10, (oz / len) * spd + (Math.random() - 0.5) * 4);
    item.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    item.rotVel.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    item.age = 0;
    item.maxAge = 1.5 + Math.random() * 0.8;
    item.floorY = Math.max(4, impact.y - 6);
    this.debrisMesh.setColorAt(idx, this.tmpColor.setHex(tint));
  }

  spawnSplash(impact: Vec3): void {
    for (let i = 0; i < 16; i++) {
      const idx = this.smokeCursor;
      this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
      const s = this.smokePool[idx];
      s.active = true;
      s.pos.set(impact.x + (Math.random() - 0.5) * 1.8, impact.y + 0.3, impact.z + (Math.random() - 0.5) * 1.8);
      s.vel.set((Math.random() - 0.5) * 3.8, 3.8 + Math.random() * 4.5, (Math.random() - 0.5) * 3.8);
      s.scale = 0.5;
      s.maxScale = 1.6 + Math.random() * 0.8;
      s.age = 0;
      s.maxAge = 0.9 + Math.random() * 0.4;
      this.smokeMesh.setColorAt(idx, this.tmpColor.setHex(0xcbe8f8));
    }
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  spawnTrailPuff(pos: Vec3): void {
    const idx = this.smokeCursor;
    this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
    const s = this.smokePool[idx];
    s.active = true;
    s.pos.set(pos.x, pos.y, pos.z);
    s.vel.set((Math.random() - 0.5) * 0.4, 0.7, (Math.random() - 0.5) * 0.4);
    s.scale = 0.3;
    s.maxScale = 0.9;
    s.age = 0;
    s.maxAge = 0.65;
    this.smokeMesh.setColorAt(idx, this.tmpColor.setHex(0xd8d2c8));
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  spawnSparkBurst(pos: THREE.Vector3, colorHex = 0xfde047, count = 12): void {
    for (let i = 0; i < count; i++) {
      this.spawnDebrisCube(pos.x, pos.y, pos.z, { x: pos.x + (Math.random() - 0.5), y: pos.y, z: pos.z + (Math.random() - 0.5) }, colorHex);
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  spawnLaserTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95 });
    const line = new THREE.Line(geo, mat);
    this.group.add(line);
    this.tracers.push({ line, age: 0, maxAge: 0.32 });
  }

  update(dt: number): void {
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.age += dt;
      const t = f.age / f.maxAge;
      if (t >= 1) {
        this.group.remove(f.mesh);
        (f.mesh.material as THREE.Material).dispose();
        this.flashes.splice(i, 1);
      } else {
        f.mesh.scale.setScalar(1.4 + t * 6.5);
        (f.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
      }
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      if (tr.age >= tr.maxAge) {
        this.group.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (tr.line.material as THREE.LineBasicMaterial).opacity = 1 - tr.age / tr.maxAge;
      }
    }

    let debrisDirty = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debrisPool[i];
      if (!d.active) continue;
      debrisDirty = true;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      d.vel.y -= GRAVITY * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < d.floorY) {
        d.pos.y = d.floorY;
        d.vel.y = Math.abs(d.vel.y) * 0.35;
        d.vel.x *= 0.7;
        d.vel.z *= 0.7;
      }
      d.rot.x += d.rotVel.x * dt;
      d.rot.y += d.rotVel.y * dt;
      d.rot.z += d.rotVel.z * dt;
      this.dummy.position.copy(d.pos);
      this.dummy.rotation.copy(d.rot);
      this.dummy.scale.setScalar(Math.max(0.01, 1 - Math.pow(d.age / d.maxAge, 2)));
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (debrisDirty) this.debrisMesh.instanceMatrix.needsUpdate = true;

    let smokeDirty = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const s = this.smokePool[i];
      if (!s.active) continue;
      smokeDirty = true;
      s.age += dt;
      const t = s.age / s.maxAge;
      if (t >= 1) {
        s.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      s.pos.addScaledVector(s.vel, dt);
      s.vel.y *= 0.985;
      const sc = t < 0.75 ? THREE.MathUtils.lerp(s.scale, s.maxScale, t / 0.75) : THREE.MathUtils.lerp(s.maxScale, 0.01, (t - 0.75) / 0.25);
      this.dummy.position.copy(s.pos);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (smokeDirty) this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    for (const d of this.debrisPool) d.active = false;
    for (const s of this.smokePool) s.active = false;
    for (const f of this.flashes) {
      this.group.remove(f.mesh);
      (f.mesh.material as THREE.Material).dispose();
    }
    this.flashes.length = 0;
    for (const tr of this.tracers) {
      this.group.remove(tr.line);
      tr.line.geometry.dispose();
      (tr.line.material as THREE.Material).dispose();
    }
    this.tracers.length = 0;
  }
}
