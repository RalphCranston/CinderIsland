import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/examples/jsm/webxr/XRControllerModelFactory.js';
import { ISLAND_CX, ISLAND_CZ, PLAYER_EYE_HEIGHT, SUMMIT_Y } from '@cinder/shared';

export type Handedness = 'left' | 'right';

export interface PlayerRigCallbacks {
  onToggleMenu?: () => void;
  onToggleBinoculars?: () => void;
  onToggleBinoZoom?: () => void;
  onToggleWeapon?: () => void;
  onToggleArrow?: () => void;
  onToggleFps?: () => void;
  onSessionStart?: () => void;
  onSessionEnd?: () => void;
}

/**
 * Bombers' Canyon VR PlayerRig adapted for Cinder Island's tiny summit plateau.
 * Supports Quest 3/3S WebXR controllers with controller models & haptics,
 * plus desktop pointer-lock AND drag-to-look.
 */
export class PlayerRig {
  readonly group = new THREE.Group();
  readonly camera: THREE.PerspectiveCamera;

  private yaw = 0;
  private pitch = -0.32; // slightly downward so player immediately sees the cinder slope & beach
  private pointerLocked = false;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private inVr = false;

  private leftController: THREE.Group | null = null;
  private rightController: THREE.Group | null = null;
  private leftInputSource: XRInputSource | null = null;
  private rightInputSource: XRInputSource | null = null;

  private leftStickWasPressed = false;
  private menuBtnWasPressed = false;
  private binoBtnWasPressed = false;
  private arrowBtnWasPressed = false;
  private weaponBtnWasPressed = false;
  private stickZoomCooldown = 0;
  private rightTriggerNow = false;
  private rightTriggerPrev = false;
  private leftTriggerNow = false;
  private leftGripNow = false;
  private rightGripNow = false;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly callbacks: PlayerRigCallbacks,
    private readonly vrBtn: HTMLButtonElement | null,
    private readonly crosshairEl: HTMLElement | null,
  ) {
    this.group.name = 'PlayerRig';
    this.group.position.set(ISLAND_CX, SUMMIT_Y + 1, ISLAND_CZ);

    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.rotation.order = 'YXZ';
    this.resetDesktopCamera();
    this.group.add(this.camera);

    const modelFactory = new XRControllerModelFactory();
    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      this.group.add(controller);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.add(modelFactory.createControllerModel(grip));
      this.group.add(grip);

      controller.addEventListener('connected', (ev) => {
        const source = ev.data as XRInputSource;
        if (source.handedness === 'left') {
          this.leftController = controller;
          this.leftInputSource = source;
        } else if (source.handedness === 'right') {
          this.rightController = controller;
          this.rightInputSource = source;
        }
      });

      controller.addEventListener('disconnected', (ev) => {
        const source = ev.data as XRInputSource | undefined;
        if (source?.handedness === 'left') {
          this.leftController = null;
          this.leftInputSource = null;
        } else if (source?.handedness === 'right') {
          this.rightController = null;
          this.rightInputSource = null;
        }
      });
    }

    this.setupVrButton();
    this.setupDesktopInput();
  }

  get isInVr(): boolean {
    return this.inVr;
  }

  get isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  getLeftController(): THREE.Group | null {
    return this.leftController;
  }

  getRightController(): THREE.Group | null {
    return this.rightController;
  }

  isTriggerPressed(hand: Handedness): boolean {
    if (hand === 'right') return this.rightTriggerNow;
    return this.leftTriggerNow;
  }

  isTriggerJustPressed(hand: Handedness): boolean {
    if (hand === 'right') return this.rightTriggerNow && !this.rightTriggerPrev;
    return false;
  }

  isGripPressed(hand: Handedness): boolean {
    return hand === 'left' ? this.leftGripNow : this.rightGripNow;
  }

  pulseHaptics(hand: Handedness, intensity: number, durationMs: number): void {
    const src = hand === 'left' ? this.leftInputSource : this.rightInputSource;
    const actuator = src?.gamepad?.hapticActuators?.[0] as
      | { pulse?: (value: number, duration: number) => Promise<boolean> }
      | undefined;
    if (actuator?.pulse) {
      actuator.pulse(Math.max(0, Math.min(1, intensity)), durationMs).catch(() => {});
    }
  }

  getWorldPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return this.camera.getWorldPosition(target);
  }

  getForwardDirection(target = new THREE.Vector3()): THREE.Vector3 {
    return this.camera.getWorldDirection(target).normalize();
  }

  private resetDesktopCamera(): void {
    this.yaw = 0;
    this.pitch = -0.32;
    this.camera.position.set(0, PLAYER_EYE_HEIGHT, 0);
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
        this.camera.position.set(0, 0, 0);
        this.camera.rotation.set(0, 0, 0);
        this.group.position.set(ISLAND_CX, SUMMIT_Y + 1, ISLAND_CZ);
        this.vrBtn!.style.display = 'none';
        this.callbacks.onSessionStart?.();
        session.addEventListener('end', () => {
          this.inVr = false;
          this.leftController = null;
          this.rightController = null;
          this.leftInputSource = null;
          this.rightInputSource = null;
          this.resetDesktopCamera();
          if (this.vrBtn) this.vrBtn.style.display = 'block';
          this.callbacks.onSessionEnd?.();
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
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (this.inVr) return;
      if (this.pointerLocked) {
        this.yaw -= e.movementX * 0.0024;
        this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * 0.0024, -1.25, 0.9);
      } else if (this.dragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.yaw -= dx * 0.0045;
        this.pitch = THREE.MathUtils.clamp(this.pitch - dy * 0.0045, -1.25, 0.9);
      } else {
        return;
      }
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch;
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 0) this.dragging = false;
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === dom;
      if (this.crosshairEl) this.crosshairEl.style.display = 'block';
    });

    window.addEventListener('keydown', (e) => {
      if (e.repeat || this.inVr) return;
      switch (e.code) {
        case 'KeyB':
        case 'KeyS':
          this.callbacks.onToggleBinoculars?.();
          break;
        case 'KeyZ':
          this.callbacks.onToggleBinoZoom?.();
          break;
        case 'Tab':
        case 'KeyQ':
          e.preventDefault();
          this.callbacks.onToggleWeapon?.();
          break;
        case 'KeyE':
          this.callbacks.onToggleArrow?.();
          break;
        case 'KeyM':
          this.callbacks.onToggleMenu?.();
          break;
      }
    });
  }

  update(dt: number): void {
    if (!this.inVr) return;
    const session = this.renderer.xr.getSession();
    if (!session) return;

    this.rightTriggerPrev = this.rightTriggerNow;
    this.rightTriggerNow = false;
    this.leftTriggerNow = false;
    this.leftGripNow = false;
    this.rightGripNow = false;
    if (this.stickZoomCooldown > 0) this.stickZoomCooldown -= dt;

    for (const source of session.inputSources) {
      const gp = source.gamepad;
      if (!gp) continue;
      if (source.handedness === 'left') {
        this.leftInputSource = source;
        this.leftTriggerNow = Boolean(gp.buttons[0]?.pressed);
        this.leftGripNow = Boolean(gp.buttons[1]?.pressed);

        const stickPressed = Boolean(gp.buttons[3]?.pressed);
        if (stickPressed && !this.leftStickWasPressed) this.callbacks.onToggleFps?.();
        this.leftStickWasPressed = stickPressed;

        const menuPressed = Boolean(gp.buttons[5]?.pressed || gp.buttons[4]?.pressed);
        if (menuPressed && !this.menuBtnWasPressed) this.callbacks.onToggleMenu?.();
        this.menuBtnWasPressed = menuPressed;
      } else if (source.handedness === 'right') {
        this.rightInputSource = source;
        this.rightTriggerNow = Boolean(gp.buttons[0]?.pressed);
        this.rightGripNow = Boolean(gp.buttons[1]?.pressed);

        if (this.rightGripNow && !this.weaponBtnWasPressed) this.callbacks.onToggleWeapon?.();
        this.weaponBtnWasPressed = this.rightGripNow;

        const bPressed = Boolean(gp.buttons[5]?.pressed);
        if (bPressed && !this.binoBtnWasPressed) this.callbacks.onToggleBinoculars?.();
        this.binoBtnWasPressed = bPressed;

        const aPressed = Boolean(gp.buttons[4]?.pressed);
        if (aPressed && !this.arrowBtnWasPressed) this.callbacks.onToggleArrow?.();
        this.arrowBtnWasPressed = aPressed;

        const stickY = gp.axes[3] ?? 0;
        if (Math.abs(stickY) > 0.65 && this.stickZoomCooldown <= 0) {
          this.stickZoomCooldown = 0.35;
          this.callbacks.onToggleBinoZoom?.();
        }
      }
    }
  }
}
