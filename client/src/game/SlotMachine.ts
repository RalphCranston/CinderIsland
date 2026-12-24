import * as THREE from 'three';
import {
  ISLAND_CX,
  SLOT_COUNTS,
  SLOT_HEALTH_BONUSES,
  SLOT_Z,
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
 * Unobtrusive blocky stone & brass 3-reel slot machine embedded in the ground
 * at (ISLAND_CX, SUMMIT_Y - 3, SLOT_Z). Triggered by shooting the red/gold button below it.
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
    this.group.position.set(ISLAND_CX, SUMMIT_Y - 4, SLOT_Z);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 2.4, 1.0),
      new THREE.MeshBasicMaterial({ color: 0x5c534a }),
    );
    body.position.y = 1.3;
    this.group.add(body);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(2.94, 1.4, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xc89b3c }),
    );
    frame.position.set(0, 1.58, 0.48);
    this.group.add(frame);

    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 224;
    this.ctx = this.canvas.getContext('2d')!;
    this.screenTex = new THREE.CanvasTexture(this.canvas);
    this.screenTex.colorSpace = THREE.SRGBColorSpace;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.65, 1.14),
      new THREE.MeshBasicMaterial({ map: this.screenTex }),
    );
    screen.position.set(0, 1.58, 0.56);
    this.group.add(screen);

    this.buttonMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.92, 0.24),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    this.buttonMesh.position.set(0, 0.5, 0.56);
    this.group.add(this.buttonMesh);

    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 1.06, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 }),
    );
    rim.position.set(0, 0.5, 0.54);
    this.group.add(rim);

    this.drawScreen('SHOOT BUTTON TO SPIN');
  }

  private drawScreen(subtitle: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 224);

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
    return this.buttonWorldPos.distanceTo(pos) <= 0.72 + extraRadius;
  }

  update(dt: number): void {
    const targetT = this.shown ? 1 : 0;
    this.riseT = THREE.MathUtils.lerp(this.riseT, targetT, Math.min(1, dt * 3.5));
    this.group.position.y = THREE.MathUtils.lerp(SUMMIT_Y - 3.6, SUMMIT_Y + 0.5, this.riseT);
    this.group.visible = this.riseT > 0.02;

    if (this.spinning && this.pendingResult) {
      this.spinTimer -= dt;
      this.tickAccum += dt;
      if (this.tickAccum >= 0.09) {
        this.tickAccum = 0;
        this.callbacks.onTick();
        this.displayArrow =
          this.spinTimer > 0.85
            ? SPECIAL_ARROW_KINDS[Math.floor(Math.random() * SPECIAL_ARROW_KINDS.length)].toUpperCase()
            : this.pendingResult.arrowKind.toUpperCase();
        this.displayCount =
          this.spinTimer > 0.45
            ? String(SLOT_COUNTS[Math.floor(Math.random() * SLOT_COUNTS.length)])
            : String(this.pendingResult.count);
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
