import * as THREE from 'three';
import { PLAYER_EYE_HEIGHT, SUMMIT_Y } from '@cinder/shared';

export interface RigActions {
  onFireStart: () => void;
  onFireRelease: () => void;
  onToggleWeapon: () => void;
  onToggleArrow: () => void;
  onToggleSpyglass: () => void;
  onCycleZoom: () => void;
  onBlockChange: (blocking: boolean) => void;
  onSlash: () => void;
}

/**
 * Manages the player rig on the summit plateau for both desktop mouse-look
 * and Meta Quest 3 / 3S WebXR controllers (direct navigator.xr session management,
 * no VRButton pill injected on desktop).
 */
export class PlayerRig {
  readonly rig = new THREE.Group();
  readonly camera: THREE.PerspectiveCamera;
  readonly leftController: THREE.XRTargetRaySpace;
  readonly rightController: THREE.XRTargetRaySpace;
  private yaw = 0;
  private pitch = -0.18;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private inVr = false;
  private xrPrevButtons: Record<string, boolean> = {};
  private weaponMode: 'bow' | 'melee' = 'bow';

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly actions: RigActions,
    private readonly vrBtn: HTMLButtonElement | null,
  ) {
    this.rig.name = 'PlayerRig';
    this.rig.position.set(0, SUMMIT_Y, 0);

    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.position.set(0, PLAYER_EYE_HEIGHT, 0);
    this.rig.add(this.camera);

    this.leftController = renderer.xr.getController(0);
    this.rightController = renderer.xr.getController(1);
    this.rig.add(this.leftController, this.rightController);

    this.setupVrButton();
    this.setupDesktopInput();
    this.applyDesktopLook();
  }

  setWeaponMode(mode: 'bow' | 'melee'): void {
    this.weaponMode = mode;
  }

  isInVr(): boolean {
    return this.inVr;
  }

  getWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return this.camera.getWorldPosition(target);
  }

  getForwardDirection(target = new THREE.Vector3()): THREE.Vector3 {
    return this.camera.getWorldDirection(target).normalize();
  }

  private applyDesktopLook(): void {
    if (this.inVr) return;
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
  }

  private setupVrButton(): void {
    if (!this.vrBtn || !('xr' in navigator) || !navigator.xr) return;
    void navigator.xr.isSessionSupported('immersive-vr').then((supported) => {
      if (supported && this.vrBtn) {
        this.vrBtn.style.display = 'block';
      }
    });

    this.vrBtn.addEventListener('click', async () => {
      if (!navigator.xr) return;
      try {
        const session = await navigator.xr.requestSession('immersive-vr', {
          optionalFeatures: ['local-floor', 'bounded-floor'],
        });
        await this.renderer.xr.setSession(session);
        this.inVr = true;
        this.vrBtn!.style.display = 'none';
        session.addEventListener('end', () => {
          this.inVr = false;
          if (this.vrBtn) this.vrBtn.style.display = 'block';
        });
      } catch (err) {
        console.warn('WebXR session failed:', err);
      }
    });
  }

  private setupDesktopInput(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('pointerdown', (e) => {
      if (this.inVr) return;
      if (e.button === 0) {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        if (this.weaponMode === 'bow') {
          this.actions.onFireStart();
        } else {
          this.actions.onSlash();
        }
      } else if (e.button === 2) {
        if (this.weaponMode === 'melee') {
          this.actions.onBlockChange(true);
        } else {
          this.actions.onToggleSpyglass();
        }
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.inVr || !this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw -= dx * 0.0045;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0045, -1.05, 0.9);
      this.applyDesktopLook();
    });

    window.addEventListener('pointerup', (e) => {
      if (this.inVr) return;
      if (e.button === 0 && this.dragging) {
        this.dragging = false;
        if (this.weaponMode === 'bow') {
          this.actions.onFireRelease();
        }
      } else if (e.button === 2 && this.weaponMode === 'melee') {
        this.actions.onBlockChange(false);
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      switch (e.code) {
        case 'Tab':
        case 'KeyQ':
          e.preventDefault();
          this.actions.onToggleWeapon();
          break;
        case 'KeyE':
          this.actions.onToggleArrow();
          break;
        case 'KeyS':
          this.actions.onToggleSpyglass();
          break;
        case 'KeyZ':
          this.actions.onCycleZoom();
          break;
        case 'Space':
          if (this.weaponMode === 'bow') this.actions.onFireStart();
          else this.actions.onSlash();
          break;
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && this.weaponMode === 'bow') {
        this.actions.onFireRelease();
      }
    });
  }

  pollXrInputs(): void {
    if (!this.inVr) return;
    const session = this.renderer.xr.getSession();
    if (!session) return;

    const pressed = (key: string, val: boolean): boolean => {
      const prev = this.xrPrevButtons[key] ?? false;
      this.xrPrevButtons[key] = val;
      return val && !prev;
    };

    const released = (key: string, val: boolean): boolean => {
      const prev = this.xrPrevButtons[key] ?? false;
      this.xrPrevButtons[key] = val;
      return !val && prev;
    };

    for (const src of session.inputSources) {
      const gp = src.gamepad;
      if (!gp) continue;
      const trig = gp.buttons[0]?.pressed ?? false;
      const grip = gp.buttons[1]?.pressed ?? false;
      const btnA = gp.buttons[4]?.pressed ?? false;
      const btnB = gp.buttons[5]?.pressed ?? false;

      if (src.handedness === 'right') {
        if (this.weaponMode === 'bow') {
          if (pressed('rTrigStart', trig)) this.actions.onFireStart();
          if (released('rTrigEnd', trig)) this.actions.onFireRelease();
        } else {
          if (pressed('rSlash', trig)) this.actions.onSlash();
        }
        if (pressed('rGrip', grip)) this.actions.onToggleWeapon();
        if (pressed('rA', btnA)) this.actions.onToggleArrow();
        if (pressed('rB', btnB)) this.actions.onCycleZoom();
      } else if (src.handedness === 'left') {
        if (this.weaponMode === 'melee') {
          this.actions.onBlockChange(trig || grip);
        } else {
          if (pressed('lGrip', grip)) this.actions.onToggleSpyglass();
        }
      }
    }
  }
}
