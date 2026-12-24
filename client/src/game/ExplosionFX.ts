import * as THREE from 'three';

interface Particle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  color: THREE.Color;
}

interface Flash {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface Tracer {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

export class ExplosionFX {
  readonly group = new THREE.Group();
  private readonly maxParticles = 280;
  private readonly particles: Particle[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();
  private readonly flashes: Flash[] = [];
  private readonly tracers: Tracer[] = [];
  private readonly flashGeo = new THREE.SphereGeometry(1, 12, 10);

  constructor() {
    this.group.name = 'ExplosionFX';
    const geo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.maxParticles);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxParticles; i++) {
      this.mesh.setMatrixAt(i, zero);
      this.mesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.mesh);
  }

  private spawnParticle(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    size: number,
    maxLife: number,
    gravity: number,
    colorHex: number,
  ): void {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    this.particles.push({
      pos: origin.clone(),
      vel,
      life: maxLife,
      maxLife,
      size,
      gravity,
      color: new THREE.Color(colorHex),
    });
  }

  spawnExplosion(pos: THREE.Vector3, scale = 1, isWater = false): void {
    const count = Math.round(18 + scale * 16);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const spd = (3 + Math.random() * 14) * scale;
      const up = (5 + Math.random() * 14) * scale;
      const vel = new THREE.Vector3(Math.cos(theta) * spd, up, Math.sin(theta) * spd);
      let col = 0xff7a1a;
      let grav = 16;
      if (isWater) {
        col = i % 3 === 0 ? 0xe0f2fe : 0x38bdf8;
        grav = 18;
      } else if (i % 4 === 0) {
        col = 0xfef08a;
        grav = 6;
      } else if (i % 3 === 0) {
        col = 0x44403c;
        grav = -1.5; // smoke drifts up
      }
      this.spawnParticle(
        pos,
        vel,
        (0.45 + Math.random() * 0.75) * scale,
        0.55 + Math.random() * 0.75,
        grav,
        col,
      );
    }

    const mat = new THREE.MeshBasicMaterial({
      color: isWater ? 0xbae6fd : 0xffb74d,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const flash = new THREE.Mesh(this.flashGeo, mat);
    flash.position.copy(pos);
    this.group.add(flash);
    this.flashes.push({
      mesh: flash,
      life: 0.28,
      maxLife: 0.28,
      maxScale: 3.4 * scale,
    });
  }

  spawnSparkBurst(pos: THREE.Vector3, colorHex = 0xfde047, count = 12): void {
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.3) * Math.PI;
      const spd = 4 + Math.random() * 9;
      this.spawnParticle(
        pos,
        new THREE.Vector3(Math.cos(theta) * Math.cos(phi) * spd, Math.sin(phi) * spd + 3, Math.sin(theta) * Math.cos(phi) * spd),
        0.22,
        0.35 + Math.random() * 0.2,
        12,
        colorHex,
      );
    }
  }

  spawnLaserTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const mat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.Line(geo, mat);
    this.group.add(line);
    this.tracers.push({ line, life: 0.32, maxLife: 0.32 });
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
    }

    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxParticles; i++) {
      if (i < this.particles.length) {
        const p = this.particles[i];
        const s = p.size * (p.life / p.maxLife);
        this.dummy.position.copy(p.pos);
        this.dummy.scale.set(s, s, s);
        this.dummy.rotation.set(p.life * 3, p.life * 2, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        this.mesh.setColorAt(i, p.color);
      } else {
        this.mesh.setMatrixAt(i, zero);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.group.remove(f.mesh);
        (f.mesh.material as THREE.Material).dispose();
        this.flashes.splice(i, 1);
        continue;
      }
      const t = 1 - f.life / f.maxLife;
      const s = 0.4 + t * f.maxScale;
      f.mesh.scale.set(s, s, s);
      (f.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.group.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
        continue;
      }
      (tr.line.material as THREE.LineBasicMaterial).opacity = tr.life / tr.maxLife;
    }
  }

  clear(): void {
    this.particles.length = 0;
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
