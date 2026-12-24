import * as THREE from 'three';
import { BLOCK_LIST, BlockId, WORLD_X, WORLD_Y, WORLD_Z, type VoxelWorld } from '@cinder/shared';

/**
 * Exact Bombers' Canyon dual-lens copper/brass binoculars (4x / 8x zoom + rangefinder HUD).
 * Extended to also rangefind approaching pirate boats and climbing skeletons.
 */
export class Binoculars {
  readonly group = new THREE.Group();
  private readonly binoCamera = new THREE.PerspectiveCamera(9, 1, 0.5, 550);
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly maskMesh: THREE.Mesh;
  private readonly hudCanvas: HTMLCanvasElement;
  private readonly hudCtx: CanvasRenderingContext2D;
  private readonly hudTex: THREE.CanvasTexture;
  private readonly hudMesh: THREE.Mesh;

  private active = false;
  private zoomLevel: 4 | 8 = 8;
  private lastLabel = '';
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpDir = new THREE.Vector3();

  constructor() {
    this.group.name = 'BinocularsOverlay';
    this.group.visible = false;

    this.rt = new THREE.WebGLRenderTarget(512, 512, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });

    const maskMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      uniforms: {
        uTex: { value: this.rt.texture },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        varying vec2 vUv;
        void main() {
          vec2 p = vec2((vUv.x - 0.5) * 3.8, (vUv.y - 0.5) * 2.85);
          float dLeft = length(p - vec2(-0.34, 0.0));
          float dRight = length(p - vec2(0.34, 0.0));
          float d = min(dLeft, dRight);

          float innerR = 0.415;
          float rimOuter = 0.46;

          if (d > rimOuter) {
            gl_FragColor = vec4(0.02, 0.02, 0.03, 0.98);
            return;
          }
          if (d > innerR) {
            float rimT = (d - innerR) / (rimOuter - innerR);
            vec3 brass = mix(vec3(0.45, 0.26, 0.14), vec3(0.72, 0.45, 0.24), sin(rimT * 3.14159));
            gl_FragColor = vec4(brass, 1.0);
            return;
          }

          vec2 sampleUv = clamp(vec2(0.5 + p.x * 0.52, 0.5 + p.y * 0.85), 0.002, 0.998);
          vec3 col = texture2D(uTex, sampleUv).rgb;

          float vig = smoothstep(innerR, innerR - 0.08, d);
          col *= mix(0.72, 1.0, vig);

          float crossX = step(abs(p.x), 0.004) * step(abs(p.y), 0.035);
          float crossY = step(abs(p.y), 0.004) * step(abs(p.x), 0.035);
          float cross = max(crossX, crossY);
          col = mix(col, vec3(0.98, 0.98, 0.95), cross * 0.75);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.maskMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.2), maskMat);
    this.maskMesh.position.set(0, 0, -0.35);
    this.maskMesh.renderOrder = 500;
    this.group.add(this.maskMesh);

    this.hudCanvas = document.createElement('canvas');
    this.hudCanvas.width = 384;
    this.hudCanvas.height = 64;
    this.hudCtx = this.hudCanvas.getContext('2d')!;
    this.hudTex = new THREE.CanvasTexture(this.hudCanvas);
    this.hudTex.colorSpace = THREE.SRGBColorSpace;
    this.hudMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.26, 0.044),
      new THREE.MeshBasicMaterial({ map: this.hudTex, transparent: true, depthTest: false }),
    );
    this.hudMesh.position.set(0, 0.22, -0.348);
    this.hudMesh.renderOrder = 501;
    this.group.add(this.hudMesh);
  }

  get isActive(): boolean {
    return this.active;
  }

  setActive(active: boolean): boolean {
    this.active = active;
    this.group.visible = active;
    return this.active;
  }

  toggle(): boolean {
    return this.setActive(!this.active);
  }

  toggleZoom(): 4 | 8 {
    this.zoomLevel = this.zoomLevel === 8 ? 4 : 8;
    this.binoCamera.fov = this.zoomLevel === 8 ? 9 : 18;
    this.binoCamera.updateProjectionMatrix();
    return this.zoomLevel;
  }

  renderView(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.Camera,
    world: VoxelWorld,
    hideNodes: readonly THREE.Object3D[],
    enemyDistance?: number | null,
  ): void {
    if (!this.active) return;

    mainCamera.getWorldPosition(this.tmpPos);
    mainCamera.getWorldQuaternion(this.tmpQuat);
    this.tmpDir.set(0, 0, -1).applyQuaternion(this.tmpQuat).normalize();

    this.binoCamera.position.copy(this.tmpPos);
    this.binoCamera.quaternion.copy(this.tmpQuat);

    let dist = enemyDistance ?? null;
    if (dist === null) dist = this.raycastRange(world, this.tmpPos, this.tmpDir);
    const label = dist !== null ? `${this.zoomLevel}× ZOOM • ${Math.round(dist)}m` : `${this.zoomLevel}× ZOOM • ---`;
    if (label !== this.lastLabel) {
      this.lastLabel = label;
      this.redrawHud(label);
    }

    const prevStates = hideNodes.map((n) => n.visible);
    hideNodes.forEach((n) => {
      n.visible = false;
    });
    this.group.visible = false;

    const prevXr = renderer.xr.enabled;
    const prevTarget = renderer.getRenderTarget();
    renderer.xr.enabled = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, this.binoCamera);
    renderer.setRenderTarget(prevTarget);
    renderer.xr.enabled = prevXr;

    this.group.visible = true;
    hideNodes.forEach((n, i) => {
      n.visible = prevStates[i];
    });
  }

  private raycastRange(world: VoxelWorld, origin: THREE.Vector3, dir: THREE.Vector3): number | null {
    for (let d = 2; d <= 220; d += 0.9) {
      const wx = origin.x + dir.x * d;
      const wy = origin.y + dir.y * d;
      const wz = origin.z + dir.z * d;
      if (wx < 0 || wx >= WORLD_X || wy < 0 || wz < 0 || wz >= WORLD_Z) continue;
      if (wy >= WORLD_Y) continue;
      const b = world.get(Math.floor(wx), Math.floor(wy), Math.floor(wz));
      if (b === BlockId.WATER || BLOCK_LIST[b].solid) return d;
    }
    return null;
  }

  private redrawHud(label: string): void {
    const { hudCtx: ctx, hudCanvas: c } = this;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
    ctx.beginPath();
    ctx.roundRect(12, 8, c.width - 24, c.height - 16, 12);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px monospace';
    const w = ctx.measureText(label).width;
    ctx.fillText(label, (c.width - w) * 0.5, 42);
    this.hudTex.needsUpdate = true;
  }
}
