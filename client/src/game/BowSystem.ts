import * as THREE from 'three';
import {
  type ArrowKind,
  GRAVITY,
  LASER_SPEED,
  MAX_DRAW_METERS,
  MIN_DRAW_METERS,
  type Vec3,
  drawToSpeed,
} from '@cinder/shared';
import type { SoundFX } from '../audio/SoundFX.js';
import type { PlayerRig } from '../xr/PlayerRig.js';
import { createBombArrowMesh } from './ProjectileManager.js';

const ARC_DOTS = 18;
const ARC_STEP_DT = 0.085;

/**
 * Bombers' Canyon two-handed VR recurve bow + desktop bow preview,
 * extended with `setArrowKind(kind)` for Cinder Island special arrows.
 */
export class BowSystem {
  readonly group = new THREE.Group();
  private readonly bowRoot = new THREE.Group();
  private readonly stringGeo: THREE.BufferGeometry;
  private readonly stringPos: Float32Array;
  private readonly nockedArrow: THREE.Group;
  private readonly arcMesh: THREE.InstancedMesh;
  private readonly dummy = new THREE.Object3D();

  private readonly playerRig: PlayerRig;
  private readonly soundFX: SoundFX;
  private readonly isMenuPointed: () => boolean;
  private readonly getWind: () => Vec3;
  private readonly onFire: (origin: THREE.Vector3, velocity: THREE.Vector3, kind: ArrowKind) => void;

  private drawing = false;
  private enabled = true;
  private drawMeters = MIN_DRAW_METERS;
  private lastCreakNotch = 0;
  private desktopMouseDown = false;
  private desktopKeyDown = false;
  private practiceArc = false;
  private activeKind: ArrowKind = 'bomb';

  private readonly tmpBowPos = new THREE.Vector3();
  private readonly tmpHandPos = new THREE.Vector3();
  private readonly tmpAimDir = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpNockPos = new THREE.Vector3();

  constructor(opts: {
    playerRig: PlayerRig;
    soundFX: SoundFX;
    isMenuPointed: () => boolean;
    getWind: () => Vec3;
    onFire: (origin: THREE.Vector3, velocity: THREE.Vector3, kind: ArrowKind) => void;
  }) {
    this.playerRig = opts.playerRig;
    this.soundFX = opts.soundFX;
    this.isMenuPointed = opts.isMenuPointed;
    this.getWind = opts.getWind;
    this.onFire = opts.onFire;
    this.group.name = 'BowSystem';

    // Exact Bombers' Canyon recurve bow geometry
    const woodMat = new THREE.MeshBasicMaterial({ color: 0x7c4d25 });
    const gripMat = new THREE.MeshBasicMaterial({ color: 0x3b2818 });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xd6c696 });

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.055), gripMat);
    this.bowRoot.add(handle);

    const upperLimb = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.36, 0.03), woodMat);
    upperLimb.position.set(0, 0.26, 0.04);
    upperLimb.rotation.x = 0.24;
    this.bowRoot.add(upperLimb);

    const lowerLimb = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.36, 0.03), woodMat);
    lowerLimb.position.set(0, -0.26, 0.04);
    lowerLimb.rotation.x = -0.24;
    this.bowRoot.add(lowerLimb);

    const upperTip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.14, 0.025), tipMat);
    upperTip.position.set(0, 0.45, 0.12);
    upperTip.rotation.x = 0.48;
    this.bowRoot.add(upperTip);

    const lowerTip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.14, 0.025), tipMat);
    lowerTip.position.set(0, -0.45, 0.12);
    lowerTip.rotation.x = -0.48;
    this.bowRoot.add(lowerTip);

    this.stringPos = new Float32Array([
      0, 0.49, 0.16,
      0, 0.0, 0.16,
      0, -0.49, 0.16,
    ]);
    this.stringGeo = new THREE.BufferGeometry();
    this.stringGeo.setAttribute('position', new THREE.BufferAttribute(this.stringPos, 3));
    const stringLine = new THREE.Line(
      this.stringGeo,
      new THREE.LineBasicMaterial({ color: 0xf1ede4 }),
    );
    this.bowRoot.add(stringLine);

    this.nockedArrow = createBombArrowMesh('bomb');
    this.nockedArrow.visible = false;
    this.bowRoot.add(this.nockedArrow);
    this.group.add(this.bowRoot);

    const dotGeo = new THREE.SphereGeometry(0.09, 6, 6);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
    });
    this.arcMesh = new THREE.InstancedMesh(dotGeo, dotMat, ARC_DOTS);
    this.arcMesh.frustumCulled = false;
    this.arcMesh.visible = false;
    this.group.add(this.arcMesh);

    window.addEventListener('mousedown', (ev) => {
      if (ev.button === 0 && !this.playerRig.isInVr) {
        this.soundFX.unlock();
        this.desktopMouseDown = true;
      }
    });
    window.addEventListener('mouseup', (ev) => {
      if (ev.button === 0) this.desktopMouseDown = false;
    });
    window.addEventListener('keydown', (ev) => {
      if ((ev.code === 'KeyF' || ev.code === 'Space') && !this.playerRig.isInVr) {
        this.soundFX.unlock();
        this.desktopKeyDown = true;
      }
    });
    window.addEventListener('keyup', (ev) => {
      if (ev.code === 'KeyF' || ev.code === 'Space') this.desktopKeyDown = false;
    });
  }

  setArrowKind(kind: ArrowKind): void {
    this.activeKind = kind;
    const tipColor =
      kind === 'jumbo'
        ? 0xef4444
        : kind === 'triple'
          ? 0xfacc15
          : kind === 'laser'
            ? 0x38bdf8
            : kind === 'mine'
              ? 0xa855f7
              : 0xff8800;
    const fuse = this.nockedArrow.getObjectByName('Fuse') as THREE.Mesh | undefined;
    if (fuse) (fuse.material as THREE.MeshBasicMaterial).color.setHex(tipColor);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.drawing = false;
      this.updateVisualPull(0);
      this.arcMesh.visible = false;
    }
  }

  get practiceArcEnabled(): boolean {
    return this.practiceArc;
  }

  togglePracticeArc(): boolean {
    this.practiceArc = !this.practiceArc;
    if (!this.practiceArc) this.arcMesh.visible = false;
    return this.practiceArc;
  }

  get drawProgress(): number {
    if (!this.drawing) return 0;
    return (this.drawMeters - MIN_DRAW_METERS) / (MAX_DRAW_METERS - MIN_DRAW_METERS);
  }

  update(dt: number): void {
    if (!this.enabled) {
      this.bowRoot.visible = false;
      this.arcMesh.visible = false;
      return;
    }
    if (this.playerRig.isInVr) this.updateVr();
    else this.updateDesktop(dt);
  }

  private updateVr(): void {
    const leftCtrl = this.playerRig.getLeftController();
    const rightCtrl = this.playerRig.getRightController();

    if (!leftCtrl) {
      this.bowRoot.visible = false;
      this.arcMesh.visible = false;
      return;
    }

    this.bowRoot.visible = true;
    this.bowRoot.scale.setScalar(1);
    leftCtrl.getWorldPosition(this.tmpBowPos);

    const rightPressed = this.playerRig.isTriggerPressed('right');
    if (!this.drawing) {
      leftCtrl.getWorldQuaternion(this.tmpQuat);
      this.bowRoot.position.copy(this.tmpBowPos);
      this.bowRoot.quaternion.copy(this.tmpQuat);
      this.bowRoot.rotateX(0.25);

      if (rightPressed && rightCtrl && !this.isMenuPointed()) {
        rightCtrl.getWorldPosition(this.tmpHandPos);
        this.tmpNockPos.set(0, 0, 0.16).applyMatrix4(this.bowRoot.matrixWorld);
        if (this.tmpHandPos.distanceTo(this.tmpNockPos) <= 0.45) {
          this.drawing = true;
          this.drawMeters = MIN_DRAW_METERS;
          this.lastCreakNotch = 0;
          this.soundFX.unlock();
        }
      }
      this.updateVisualPull(0);
      this.arcMesh.visible = false;
      return;
    }

    if (rightCtrl) {
      rightCtrl.getWorldPosition(this.tmpHandPos);
      this.tmpAimDir.subVectors(this.tmpBowPos, this.tmpHandPos);
      const dist = this.tmpAimDir.length();
      if (dist > 0.02) this.tmpAimDir.divideScalar(dist);
      else this.tmpAimDir.set(0, 0, -1);
      this.drawMeters = Math.max(MIN_DRAW_METERS, Math.min(MAX_DRAW_METERS, dist));
    }

    this.bowRoot.position.copy(this.tmpBowPos);
    const lookTarget = this.tmpNockPos.copy(this.tmpBowPos).add(this.tmpAimDir);
    this.tmpMat.lookAt(this.tmpBowPos, lookTarget, this.tmpUp);
    this.bowRoot.quaternion.setFromRotationMatrix(this.tmpMat);

    const notch = Math.floor((this.drawMeters - MIN_DRAW_METERS) / 0.08);
    if (notch > this.lastCreakNotch) {
      this.lastCreakNotch = notch;
      this.soundFX.playCreak(this.drawProgress);
      this.playerRig.pulseHaptics('right', 0.25, 25);
      this.playerRig.pulseHaptics('left', 0.15, 20);
    }

    this.updateVisualPull(Math.min(0.5, this.drawMeters));
    const launchOrigin = this.tmpBowPos.clone().addScaledVector(this.tmpAimDir, 0.3);
    const speed = this.activeKind === 'laser' ? LASER_SPEED : drawToSpeed(this.drawMeters);
    const launchVel = this.tmpAimDir.clone().multiplyScalar(speed);

    if (!rightPressed) {
      this.fireShot(launchOrigin, launchVel);
      this.playerRig.pulseHaptics('right', 0.65, 65);
      this.playerRig.pulseHaptics('left', 0.55, 55);
      this.drawing = false;
      this.updateVisualPull(0);
      this.arcMesh.visible = false;
      return;
    }

    this.updatePracticeArc(launchOrigin, launchVel);
  }

  private updateDesktop(dt: number): void {
    const cam = this.playerRig.camera;
    cam.updateMatrixWorld(true);

    this.bowRoot.visible = true;
    this.bowRoot.scale.setScalar(0.55);
    const localOffset = new THREE.Vector3(0.36, -0.25, -0.55);
    this.bowRoot.position.copy(localOffset.applyMatrix4(cam.matrixWorld));
    this.bowRoot.quaternion.copy(cam.getWorldQuaternion(this.tmpQuat));
    this.bowRoot.rotateZ(0.22);

    const wantDraw = this.desktopMouseDown || this.desktopKeyDown;
    if (wantDraw) {
      if (!this.drawing) {
        this.drawing = true;
        this.drawMeters = MIN_DRAW_METERS;
        this.lastCreakNotch = 0;
      } else {
        this.drawMeters = Math.min(MAX_DRAW_METERS, this.drawMeters + dt * 0.5);
      }

      const notch = Math.floor((this.drawMeters - MIN_DRAW_METERS) / 0.08);
      if (notch > this.lastCreakNotch) {
        this.lastCreakNotch = notch;
        this.soundFX.playCreak(this.drawProgress);
      }

      this.updateVisualPull(Math.min(0.45, this.drawMeters * 0.75));
      cam.getWorldDirection(this.tmpAimDir);
      cam.getWorldPosition(this.tmpBowPos);
      const launchOrigin = this.tmpBowPos.clone().addScaledVector(this.tmpAimDir, 0.8);
      const speed = this.activeKind === 'laser' ? LASER_SPEED : drawToSpeed(this.drawMeters);
      this.updatePracticeArc(launchOrigin, this.tmpAimDir.clone().multiplyScalar(speed));
    } else if (this.drawing) {
      cam.getWorldDirection(this.tmpAimDir);
      cam.getWorldPosition(this.tmpBowPos);
      const launchOrigin = this.tmpBowPos.clone().addScaledVector(this.tmpAimDir, 0.8);
      const speed = this.activeKind === 'laser' ? LASER_SPEED : drawToSpeed(this.drawMeters);
      this.fireShot(launchOrigin, this.tmpAimDir.clone().multiplyScalar(speed));
      this.drawing = false;
      this.updateVisualPull(0);
      this.arcMesh.visible = false;
    } else {
      this.updateVisualPull(0);
      this.arcMesh.visible = false;
    }
  }

  private updateVisualPull(pullZ: number): void {
    this.stringPos[5] = 0.16 + pullZ;
    (this.stringGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.nockedArrow.visible = this.drawing;
    if (this.drawing) this.nockedArrow.position.set(0, 0, pullZ - 0.18);
  }

  private fireShot(origin: THREE.Vector3, velocity: THREE.Vector3): void {
    if (this.activeKind === 'laser') this.soundFX.playLaser();
    else this.soundFX.playTwang(this.drawProgress);
    this.onFire(origin, velocity, this.activeKind);
  }

  private updatePracticeArc(origin: THREE.Vector3, vel: THREE.Vector3): void {
    if (!this.practiceArc) {
      this.arcMesh.visible = false;
      return;
    }
    this.arcMesh.visible = true;
    const wind = this.activeKind === 'laser' ? { x: 0, z: 0 } : this.getWind();
    const g = this.activeKind === 'laser' ? 0 : GRAVITY;
    for (let i = 0; i < ARC_DOTS; i++) {
      const t = (i + 1) * ARC_STEP_DT;
      this.dummy.position.set(
        origin.x + vel.x * t + 0.5 * wind.x * 0.65 * t * t,
        origin.y + vel.y * t - 0.5 * g * t * t,
        origin.z + vel.z * t + 0.5 * wind.z * 0.65 * t * t,
      );
      this.dummy.scale.setScalar(1 - i * 0.025);
      this.dummy.updateMatrix();
      this.arcMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.arcMesh.instanceMatrix.needsUpdate = true;
  }
}
