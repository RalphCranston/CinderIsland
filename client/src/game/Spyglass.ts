import * as THREE from 'three';

/**
 * Single-circle brass pirate spyglass with 4x / 8x zoom and live rangefinder.
 * Renders the world into a 512x512 WebGLRenderTarget with `renderer.xr.enabled = false`
 * so secondary RT rendering works cleanly both on desktop and in Quest WebXR.
 */
export class Spyglass {
  readonly overlay = new THREE.Group();
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly zoomCam: THREE.PerspectiveCamera;
  private readonly lensMat: THREE.MeshBasicMaterial;
  private readonly maskPlane: THREE.Mesh;
  private readonly reticle: THREE.Mesh;
  private active = false;
  private zoomFactor: 4 | 8 = 4;
  private readonly baseFov = 70;

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    this.overlay.name = 'SpyglassOverlay';
    this.overlay.visible = false;

    this.rt = new THREE.WebGLRenderTarget(512, 512, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });

    this.zoomCam = new THREE.PerspectiveCamera(this.baseFov / this.zoomFactor, 1, 0.5, 900);

    // Full-viewport dark surround with circular brass-rimmed cutout sized for 70deg FOV at z=-0.35
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(512, 256, 178, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    // Brass ring border
    ctx.strokeStyle = '#d4a644';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(512, 256, 182, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#6b4e16';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(512, 256, 192, 0, Math.PI * 2);
    ctx.stroke();

    // Brass rivets
    ctx.fillStyle = '#fde68a';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(512 + Math.cos(a) * 182, 256 + Math.sin(a) * 182, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const maskTex = new THREE.CanvasTexture(canvas);
    maskTex.colorSpace = THREE.SRGBColorSpace;

    // Circular zoomed image behind mask (matches 178/512 * 0.56 height = 0.195 radius)
    this.lensMat = new THREE.MeshBasicMaterial({ map: this.rt.texture, depthTest: false, depthWrite: false });
    const lensMesh = new THREE.Mesh(new THREE.CircleGeometry(0.198, 48), this.lensMat);
    lensMesh.position.set(0, 0, -0.351);
    lensMesh.renderOrder = 998;
    this.overlay.add(lensMesh);

    // Full-viewport surround mask (1.12 x 0.56 at z = -0.35 covers 2:1 ultrawide down to 16:9)
    this.maskPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.12, 0.56),
      new THREE.MeshBasicMaterial({ map: maskTex, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.maskPlane.position.set(0, 0, -0.35);
    this.maskPlane.renderOrder = 999;
    this.overlay.add(this.maskPlane);

    // Reticle crosshair lines
    const retCanvas = document.createElement('canvas');
    retCanvas.width = 256;
    retCanvas.height = 256;
    const rctx = retCanvas.getContext('2d')!;
    rctx.strokeStyle = 'rgba(255, 240, 180, 0.85)';
    rctx.lineWidth = 2;
    rctx.beginPath();
    rctx.moveTo(128, 70);
    rctx.lineTo(128, 118);
    rctx.moveTo(128, 138);
    rctx.lineTo(128, 186);
    rctx.moveTo(70, 128);
    rctx.lineTo(118, 128);
    rctx.moveTo(138, 128);
    rctx.lineTo(186, 128);
    rctx.stroke();
    const retTex = new THREE.CanvasTexture(retCanvas);
    this.reticle = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.32),
      new THREE.MeshBasicMaterial({ map: retTex, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.reticle.position.set(0, 0, -0.349);
    this.reticle.renderOrder = 1000;
    this.overlay.add(this.reticle);

    this.camera.add(this.overlay);
  }

  isActive(): boolean {
    return this.active;
  }

  getZoom(): 4 | 8 {
    return this.zoomFactor;
  }

  setActive(on: boolean): void {
    this.active = on;
    this.overlay.visible = on;
  }

  toggle(): boolean {
    this.setActive(!this.active);
    return this.active;
  }

  cycleZoom(): 4 | 8 {
    this.zoomFactor = this.zoomFactor === 4 ? 8 : 4;
    this.zoomCam.fov = this.baseFov / this.zoomFactor;
    this.zoomCam.updateProjectionMatrix();
    return this.zoomFactor;
  }

  renderToLens(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    hideDuringCapture: THREE.Object3D[],
  ): void {
    if (!this.active) return;

    this.zoomCam.fov = this.baseFov / this.zoomFactor;
    this.zoomCam.updateProjectionMatrix();
    this.camera.getWorldPosition(this.zoomCam.position);
    this.camera.getWorldQuaternion(this.zoomCam.quaternion);

    const prevVis = hideDuringCapture.map((o) => o.visible);
    for (const o of hideDuringCapture) o.visible = false;
    this.overlay.visible = false;

    const prevXr = renderer.xr.enabled;
    const prevTarget = renderer.getRenderTarget();
    renderer.xr.enabled = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, this.zoomCam);
    renderer.setRenderTarget(prevTarget);
    renderer.xr.enabled = prevXr;

    for (let i = 0; i < hideDuringCapture.length; i++) {
      hideDuringCapture[i].visible = prevVis[i];
    }
    this.overlay.visible = true;
  }

  dispose(): void {
    this.rt.dispose();
  }
}
