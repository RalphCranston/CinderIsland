import * as THREE from 'three';

/**
 * First-person pirate cutlass (right) and round buckler shield (left).
 * Supports slash, block, and parry during skeleton red wind-up.
 */
export class MeleeSystem {
  readonly swordGroup = new THREE.Group();
  readonly shieldGroup = new THREE.Group();
  private swinging = false;
  private swingTimer = 0;
  private blocking = false;

  constructor() {
    this.swordGroup.name = 'PirateCutlass';
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.72, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 }),
    );
    blade.position.y = 0.42;
    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.045, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xd9a13b, metalness: 0.8, roughness: 0.3 }),
    );
    guard.position.y = 0.06;
    const hilt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.028, 0.18, 6),
      new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.9 }),
    );
    hilt.position.y = -0.04;
    this.swordGroup.add(blade, guard, hilt);

    this.shieldGroup.name = 'BucklerShield';
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.28, 0.05, 16),
      new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.8 }),
    );
    disc.rotation.x = Math.PI * 0.5;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.028, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 0.8, roughness: 0.32 }),
    );
    const boss = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xd9a13b, metalness: 0.85, roughness: 0.25 }),
    );
    boss.position.z = 0.03;
    this.shieldGroup.add(disc, rim, boss);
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

  update(dt: number): void {
    if (this.swinging) {
      this.swingTimer -= dt;
      const t = 1 - Math.max(0, this.swingTimer) / 0.28;
      this.swordGroup.rotation.x = -0.3 - Math.sin(t * Math.PI) * 1.45;
      this.swordGroup.rotation.z = -0.2 + Math.sin(t * Math.PI) * 0.65;
      if (this.swingTimer <= 0) {
        this.swinging = false;
      }
    } else {
      this.swordGroup.rotation.x = THREE.MathUtils.lerp(this.swordGroup.rotation.x, -0.3, dt * 12);
      this.swordGroup.rotation.z = THREE.MathUtils.lerp(this.swordGroup.rotation.z, -0.2, dt * 12);
    }

    const shieldY = this.blocking ? 0.02 : -0.18;
    const shieldX = this.blocking ? -0.16 : -0.34;
    this.shieldGroup.position.x = THREE.MathUtils.lerp(this.shieldGroup.position.x, shieldX, dt * 12);
    this.shieldGroup.position.y = THREE.MathUtils.lerp(this.shieldGroup.position.y, shieldY, dt * 12);
  }
}
