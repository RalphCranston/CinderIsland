import * as THREE from 'three';

export interface VrMenuCallbacks {
  onToggleWeapon: () => void;
  onToggleBinoculars: () => void;
  onTogglePracticeArc: () => void;
  onToggleFps: () => void;
  onNewGame: () => void;
}

export interface VrMenuState {
  wave: number;
  hp: number;
  enemies: number;
  weapon: 'bow' | 'melee';
  binocularsOn: boolean;
  practiceArcOn: boolean;
  fpsOn: boolean;
}

interface BtnRect {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

/**
 * Diegetic Bombers' Canyon floating VR Menu Panel (laser pointer + trigger).
 */
export class VrMenuPanel {
  readonly mesh: THREE.Mesh;
  readonly laserLine: THREE.Line;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly raycaster = new THREE.Raycaster();
  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly laserPos = new Float32Array([0, 0, 0, 0, 0, -1]);
  private readonly laserGeo = new THREE.BufferGeometry();
  private hoveredId: string | null = null;
  private pointed = false;
  private state: VrMenuState = {
    wave: 1,
    hp: 100,
    enemies: 0,
    weapon: 'bow',
    binocularsOn: false,
    practiceArcOn: false,
    fpsOn: false,
  };

  constructor(private readonly callbacks: VrMenuCallbacks) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 384;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.85, 0.64),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true }),
    );
    this.mesh.position.set(-1.1, 1.35, -1.2);
    this.mesh.rotation.y = 0.55;
    this.mesh.visible = false;

    this.laserGeo.setAttribute('position', new THREE.BufferAttribute(this.laserPos, 3));
    this.laserLine = new THREE.Line(this.laserGeo, new THREE.LineBasicMaterial({ color: 0x38bdf8 }));
    this.laserLine.frustumCulled = false;
    this.laserLine.visible = false;
    this.redraw();
  }

  get visible(): boolean {
    return this.mesh.visible;
  }

  get isPointed(): boolean {
    return this.pointed;
  }

  toggle(): void {
    this.mesh.visible = !this.mesh.visible;
    if (!this.mesh.visible) {
      this.pointed = false;
      this.hoveredId = null;
      this.laserLine.visible = false;
    } else {
      this.redraw();
    }
  }

  setState(next: VrMenuState): void {
    this.state = next;
    if (this.mesh.visible) this.redraw();
  }

  private buttons(): BtnRect[] {
    return [
      {
        id: 'weapon',
        label: this.state.weapon === 'bow' ? 'Switch to Sword & Shield' : 'Switch to Bow',
        x: 32,
        y: 112,
        w: 448,
        h: 48,
        onClick: () => this.callbacks.onToggleWeapon(),
      },
      {
        id: 'bino',
        label: `Binoculars: ${this.state.binocularsOn ? 'ON' : 'OFF'}`,
        x: 32,
        y: 170,
        w: 448,
        h: 46,
        onClick: () => this.callbacks.onToggleBinoculars(),
      },
      {
        id: 'arc',
        label: `Practice Arc: ${this.state.practiceArcOn ? 'ON' : 'OFF'}`,
        x: 32,
        y: 226,
        w: 448,
        h: 46,
        onClick: () => this.callbacks.onTogglePracticeArc(),
      },
      {
        id: 'fps',
        label: `FPS Debug: ${this.state.fpsOn ? 'ON' : 'OFF'}`,
        x: 32,
        y: 282,
        w: 216,
        h: 48,
        onClick: () => this.callbacks.onToggleFps(),
      },
      {
        id: 'newgame',
        label: 'New Game',
        x: 264,
        y: 282,
        w: 216,
        h: 48,
        onClick: () => this.callbacks.onNewGame(),
      },
    ];
  }

  private redraw(): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10, 16, 28, 0.9)';
    ctx.fillRect(0, 0, 512, 384);
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 376);

    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CINDER ISLAND', 256, 48);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '18px monospace';
    ctx.fillText(`Wave ${this.state.wave}  |  HP ${Math.ceil(this.state.hp)}  |  Enemies ${this.state.enemies}`, 256, 86);

    for (const b of this.buttons()) {
      ctx.fillStyle = this.hoveredId === b.id ? '#ea580c' : '#1e293b';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = this.hoveredId === b.id ? '#fde047' : '#64748b';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(b.label, b.x + b.w * 0.5, b.y + b.h * 0.65);
    }
    this.texture.needsUpdate = true;
  }

  updateRaycast(controller: THREE.Group | null, triggerJustPressed: boolean): void {
    if (!this.mesh.visible || !controller) {
      this.pointed = false;
      this.laserLine.visible = false;
      return;
    }
    controller.getWorldPosition(this.tmpOrigin);
    controller.getWorldQuaternion(this.tmpQuat);
    this.tmpDir.set(0, 0, -1).applyQuaternion(this.tmpQuat).normalize();
    this.raycaster.set(this.tmpOrigin, this.tmpDir);

    const hits = this.raycaster.intersectObject(this.mesh);
    this.pointed = hits.length > 0;
    this.laserLine.visible = this.pointed;

    if (hits.length > 0 && hits[0].uv) {
      const hit = hits[0];
      this.laserPos[0] = this.tmpOrigin.x;
      this.laserPos[1] = this.tmpOrigin.y;
      this.laserPos[2] = this.tmpOrigin.z;
      this.laserPos[3] = hit.point.x;
      this.laserPos[4] = hit.point.y;
      this.laserPos[5] = hit.point.z;
      (this.laserGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      const uv = hit.uv;
      if (!uv) return;
      const px = uv.x * 512;
      const py = (1 - uv.y) * 384;
      let hitBtn: BtnRect | null = null;
      for (const b of this.buttons()) {
        if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) hitBtn = b;
      }
      const nextId = hitBtn?.id ?? null;
      if (nextId !== this.hoveredId) {
        this.hoveredId = nextId;
        this.redraw();
      }
      if (hitBtn && triggerJustPressed) hitBtn.onClick();
    } else if (this.hoveredId !== null) {
      this.hoveredId = null;
      this.redraw();
    }
  }
}
