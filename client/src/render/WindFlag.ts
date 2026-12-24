import * as THREE from 'three';
import { SUMMIT_Y, type WindState } from '@cinder/shared';

export class WindFlag {
  readonly group = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly pennant: THREE.Mesh;
  private windSpeed = 0;

  constructor() {
    this.group.name = 'WindFlag';
    this.group.position.set(3.8, SUMMIT_Y, -3.5);

    const poleGeo = new THREE.CylinderGeometry(0.05, 0.065, 3.6, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.9 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 1.8;
    this.group.add(pole);

    const finial = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xd9a13b, metalness: 0.8, roughness: 0.3 }),
    );
    finial.position.y = 3.62;
    this.group.add(finial);

    const pennantGeo = new THREE.ConeGeometry(0.28, 1.35, 4);
    pennantGeo.rotateX(Math.PI * 0.5);
    pennantGeo.translate(0, 0, 0.68);
    const pennantMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.7 });
    this.pennant = new THREE.Mesh(pennantGeo, pennantMat);

    this.pivot.position.set(0, 3.35, 0);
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
