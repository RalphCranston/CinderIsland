import * as THREE from 'three';
import { type ArrowKind, LASER_SPEED, drawToSpeed } from '@cinder/shared';

const TIP_COLORS: Record<ArrowKind, number> = {
  bomb: 0xf97316,
  jumbo: 0xef4444,
  triple: 0xfacc15,
  laser: 0x38bdf8,
  mine: 0xa855f7,
};

/**
 * First-person bow preview (desktop viewmodel + VR left-hand attachment).
 * Colors the nocked arrow tip to match the active arrow type.
 */
export class BowSystem {
  readonly group = new THREE.Group();
  private readonly arrowGroup = new THREE.Group();
  private readonly tipMat: THREE.MeshBasicMaterial;
  private drawing = false;
  private drawAmount = 0; // 0..1

  constructor() {
    this.group.name = 'BowSystem';

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b3e1f, roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 0.75, roughness: 0.35 });

    // Curved bow limbs
    const limbGeo = new THREE.BoxGeometry(0.045, 0.55, 0.05);
    const upper = new THREE.Mesh(limbGeo, woodMat);
    upper.position.set(0, 0.28, 0.06);
    upper.rotation.x = 0.24;
    const lower = new THREE.Mesh(limbGeo, woodMat);
    lower.position.set(0, -0.28, 0.06);
    lower.rotation.x = -0.24;

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.22, 8), trimMat);
    this.group.add(upper, lower, grip);

    // String
    const stringGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.54, 0.14),
      new THREE.Vector3(0, 0, 0.14),
      new THREE.Vector3(0, -0.54, 0.14),
    ]);
    const stringLine = new THREE.Line(
      stringGeo,
      new THREE.LineBasicMaterial({ color: 0xe7e5e4 }),
    );
    stringLine.name = 'BowString';
    this.group.add(stringLine);

    // Nocked arrow preview
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.78, 6),
      new THREE.MeshBasicMaterial({ color: 0x9c6b3b }),
    );
    shaft.rotation.x = Math.PI * 0.5;
    shaft.position.z = -0.18;
    this.tipMat = new THREE.MeshBasicMaterial({ color: TIP_COLORS.bomb });
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), this.tipMat);
    tip.position.z = -0.58;
    this.arrowGroup.add(shaft, tip);
    this.group.add(this.arrowGroup);
  }

  setArrowKind(kind: ArrowKind): void {
    this.tipMat.color.setHex(TIP_COLORS[kind]);
  }

  setDrawing(on: boolean): void {
    this.drawing = on;
  }

  isDrawing(): boolean {
    return this.drawing;
  }

  getDrawAmount(): number {
    return this.drawAmount;
  }

  update(dt: number): void {
    const target = this.drawing ? 1 : 0;
    this.drawAmount = THREE.MathUtils.lerp(this.drawAmount, target, Math.min(1, dt * (this.drawing ? 2.4 : 14)));
    this.arrowGroup.position.z = this.drawAmount * 0.28;
    const str = this.group.getObjectByName('BowString') as THREE.Line | undefined;
    if (str) {
      const pos = str.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setZ(1, 0.14 + this.drawAmount * 0.28);
      pos.needsUpdate = true;
    }
  }

  releaseLaunchSpeed(kind: ArrowKind): number {
    const drawMeters = 0.08 + this.drawAmount * 0.52;
    this.drawing = false;
    this.drawAmount = 0;
    return kind === 'laser' ? LASER_SPEED : drawToSpeed(drawMeters);
  }
}
