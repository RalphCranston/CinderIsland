import * as THREE from 'three';
import { ISLAND_CX, ISLAND_CZ, SUMMIT_Y, type WindState } from '@cinder/shared';

export class WindFlag {
  readonly group = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly pennant: THREE.Mesh;
  private windSpeed = 0;

  constructor() {
    this.group.name = 'WindFlag';
    // Placed on the outer corner of the tiny summit, out of downward sightlines
    this.group.position.set(ISLAND_CX + 2.4, SUMMIT_Y + 1, ISLAND_CZ - 2.0);

    const poleGeo = new THREE.BoxGeometry(0.1, 3.2, 0.1);
    const poleMat = new THREE.MeshBasicMaterial({ color: 0x5c4028 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 1.6;
    this.group.add(pole);

    const pennantGeo = new THREE.ConeGeometry(0.24, 1.15, 4);
    pennantGeo.rotateX(Math.PI * 0.5);
    pennantGeo.translate(0, 0, 0.58);
    const pennantMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.pennant = new THREE.Mesh(pennantGeo, pennantMat);

    this.pivot.position.set(0, 3.05, 0);
    this.pivot.add(this.pennant);
    this.group.add(this.pivot);
  }

  setWind(wind: WindState): void {
    this.windSpeed = wind.speed;
    if (this.windSpeed > 0.05) {
      this.pivot.rotation.y = Math.atan2(wind.x, wind.z);
    }
  }

  update(timeSec: number): void {
    const t = Math.min(1, this.windSpeed / 10);
    const droop = THREE.MathUtils.lerp(-0.95, 0.0, t);
    const flutter = Math.sin(timeSec * (4 + t * 10)) * (0.04 + t * 0.16);
    this.pennant.rotation.x = droop + flutter * 0.45;
    this.pennant.rotation.y = flutter;
  }
}
