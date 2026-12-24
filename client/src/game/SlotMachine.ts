import * as THREE from 'three';
import {
  SLOT_COUNTS,
  SLOT_HEALTH_BONUSES,
  SPECIAL_ARROW_KINDS,
  SUMMIT_Y,
  type SinglePlayerSlotResult,
  spinSinglePlayerSlot,
} from '@cinder/shared';

export interface SlotMachineCallbacks {
  onTick: () => void;
  onComplete: (result: SinglePlayerSlotResult) => void;
}

/**
 * Unobtrusive ground-mounted stone & brass slot machine on the summit rim.
 * Rises between waves and is triggered by shooting the red/gold target button underneath.
 */
export class SlotMachine {
  readonly group = new THREE.Group();
  private readonly buttonWorldPos = new THREE.Vector3();
  private readonly buttonMesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly screenTex: THREE.CanvasTexture;

  private shown = false;
  private riseT = 0;
  private spinning = false;
  private spinTimer = 0;
  private readonly spinDuration = 1.8;
  private tickAccum = 0;
  private pendingResult: SinglePlayerSlotResult | null = null;
  private displayArrow = 'JUMBO';
  private displayCount = '10';
  private displayHp = '+50%';
  private resultHoldTimer = 0;

  constructor(private readonly callbacks: SlotMachineCallbacks) {
    this.group.name = 'SlotMachine';
    this.group.position.set(0, SUMMIT_Y - 3.6, -4.4);

    // Stone pedestal casing
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 2.2, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x63574e, roughness: 0.85, flatShading: true }),
    );
    body.position.y = 1.3;
    this.group.add(body);

    // Brass frame trim
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(2.74, 1.35, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xc89b3c, metalness: 0.78, roughness: 0.3 }),
    );
    frame.position.set(0, 1.55, 0.43);
    this.group.add(frame);

    // 3-reel CanvasTexture display
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 224;
    this.ctx = this.canvas.getContext('2d')!;
    this.screenTex = new THREE.CanvasTexture(this.canvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.45, 1.08),
      new THREE.MeshBasicMaterial({ map: this.screenTex }),
    );
    screen.position.set(0, 1.55, 0.51);
    this.group.add(screen);

    // Shootable red & gold target button below the reels
    this.buttonMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.46, 0.22, 16),
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.65,
        roughness: 0.35,
      }),
    );
    this.buttonMesh.rotation.x = Math.PI * 0.5;
    this.buttonMesh.position.set(0, 0.52, 0.52);
    this.group.add(this.buttonMesh);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.44, 0.055, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 }),
    );
    rim.position.set(0, 0.52, 0.58);
    this.group.add(rim);

    this.drawScreen('SHOOT BUTTON TO SPIN');
  }

  private drawScreen(subtitle: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 224);

    // Header
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(subtitle, 256, 32);

    const labels = [
      { title: 'ARROW', value: this.displayArrow, x: 92, color: '#38bdf8' },
      { title: 'COUNT', value: this.displayCount, x: 256, color: '#facc15' },
      { title: 'HEALTH', value: this.displayHp, x: 420, color: '#4ade80' },
    ];

    for (const reel of labels) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(reel.x - 72, 52, 144, 144);
      ctx.strokeStyle = '#c89b3c';
      ctx.lineWidth = 4;
      ctx.strokeRect(reel.x - 72, 52, 144, 144);

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(reel.title, reel.x, 82);

      ctx.fillStyle = reel.color;
      ctx.font = 'bold 34px system-ui, sans-serif';
      ctx.fillText(reel.value, reel.x, 144);
    }

    this.screenTex.needsUpdate = true;
  }

  isVisibleAndIdle(): boolean {
    return this.shown && !this.spinning && this.resultHoldTimer <= 0;
  }

  show(): void {
    this.shown = true;
    this.spinning = false;
    this.resultHoldTimer = 0;
    this.drawScreen('SHOOT BUTTON TO SPIN');
  }

  hide(): void {
    this.shown = false;
    this.spinning = false;
    this.resultHoldTimer = 0;
  }

  triggerSpin(rng: () => number = Math.random): void {
    if (!this.shown || this.spinning || this.resultHoldTimer > 0) return;
    this.spinning = true;
    this.spinTimer = this.spinDuration;
    this.tickAccum = 0;
    this.pendingResult = spinSinglePlayerSlot(rng);
  }

  checkButtonHit(pos: THREE.Vector3, extraRadius = 0.6): boolean {
    if (!this.isVisibleAndIdle()) return false;
    this.buttonMesh.getWorldPosition(this.buttonWorldPos);
    return this.buttonWorldPos.distanceTo(pos) <= 0.65 + extraRadius;
  }

  update(dt: number): void {
    const targetT = this.shown ? 1 : 0;
    this.riseT = THREE.MathUtils.lerp(this.riseT, targetT, Math.min(1, dt * 3.5));
    this.group.position.y = THREE.MathUtils.lerp(SUMMIT_Y - 3.6, SUMMIT_Y, this.riseT);
    this.group.visible = this.riseT > 0.02;

    if (this.spinning && this.pendingResult) {
      this.spinTimer -= dt;
      this.tickAccum += dt;
      if (this.tickAccum >= 0.09) {
        this.tickAccum = 0;
        this.callbacks.onTick();
        if (this.spinTimer > 0.85) {
          this.displayArrow = SPECIAL_ARROW_KINDS[Math.floor(Math.random() * SPECIAL_ARROW_KINDS.length)].toUpperCase();
        } else {
          this.displayArrow = this.pendingResult.arrowKind.toUpperCase();
        }
        if (this.spinTimer > 0.45) {
          this.displayCount = String(SLOT_COUNTS[Math.floor(Math.random() * SLOT_COUNTS.length)]);
        } else {
          this.displayCount = String(this.pendingResult.count);
        }
        this.displayHp = `+${SLOT_HEALTH_BONUSES[Math.floor(Math.random() * SLOT_HEALTH_BONUSES.length)]}%`;
        this.drawScreen('SPINNING...');
      }

      if (this.spinTimer <= 0) {
        this.spinning = false;
        const res = this.pendingResult;
        this.pendingResult = null;
        this.displayArrow = res.arrowKind.toUpperCase();
        this.displayCount = String(res.count);
        this.displayHp = `+${res.healthBonusPct}%`;
        this.drawScreen('REWARD GRANTED!');
        this.resultHoldTimer = 1.6;
        this.callbacks.onComplete(res);
      }
    } else if (this.resultHoldTimer > 0) {
      this.resultHoldTimer -= dt;
    }
  }
}
