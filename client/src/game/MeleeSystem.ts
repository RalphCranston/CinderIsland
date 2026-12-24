import * as THREE from 'three';

/**
 * Blocky Minecraft-style iron cutlass (right hand) and wooden/iron shield (left hand).
 * Works both on desktop viewmodel and attached to VR controllers.
 */
export class MeleeSystem {
  readonly swordGroup = new THREE.Group();
  readonly shieldGroup = new THREE.Group();
  private swinging = false;
  private swingTimer = 0;
  private blocking = false;

  constructor() {
    this.swordGroup.name = 'MinecraftCutlass';
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.72, 0.1),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }),
    );
    blade.position.y = 0.44;
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(0.054, 0.68, 0.03),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 }),
    );
    edge.position.set(0, 0.44, -0.04);
    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.06, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xd9a13b }),
    );
    guard.position.y = 0.08;
    const hilt = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.18, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x4b2e1a }),
    );
    hilt.position.y = -0.03;
    this.swordGroup.add(blade, edge, guard, hilt);

    this.shieldGroup.name = 'MinecraftShield';
    const wood = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.62, 0.06),
      new THREE.MeshBasicMaterial({ color: 0x7c4d25 }),
    );
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.66, 0.045),
      new THREE.MeshBasicMaterial({ color: 0x64748b }),
    );
    const boss = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xd9a13b }),
    );
    boss.position.z = 0.02;
    this.shieldGroup.add(rim, wood, boss);
  }

  setVisible(on: boolean): void {
    this.swordGroup.visible = on;
    this.shieldGroup.visible = on;
  }

  setBlocking(on: boolean): void {
    this.blocking = on;
  }

  isBlocking(): boolean {
    return this.blocking;
  }

  triggerSlash(): boolean {
    if (this.swinging) return false;
    this.swinging = true;
    this.swingTimer = 0.28;
    return true;
  }

  update(dt: number, inVr: boolean): void {
    if (this.swinging) {
      this.swingTimer -= dt;
      const t = 1 - Math.max(0, this.swingTimer) / 0.28;
      this.swordGroup.rotation.x = -0.3 - Math.sin(t * Math.PI) * 1.45;
      this.swordGroup.rotation.z = -0.2 + Math.sin(t * Math.PI) * 0.65;
      if (this.swingTimer <= 0) this.swinging = false;
    } else if (!inVr) {
      this.swordGroup.rotation.x = THREE.MathUtils.lerp(this.swordGroup.rotation.x, -0.3, dt * 12);
      this.swordGroup.rotation.z = THREE.MathUtils.lerp(this.swordGroup.rotation.z, -0.2, dt * 12);
    }

    if (!inVr) {
      const shieldY = this.blocking ? 0.02 : -0.18;
      const shieldX = this.blocking ? -0.16 : -0.34;
      this.shieldGroup.position.x = THREE.MathUtils.lerp(this.shieldGroup.position.x, shieldX, dt * 12);
      this.shieldGroup.position.y = THREE.MathUtils.lerp(this.shieldGroup.position.y, shieldY, dt * 12);
    }
  }
}
