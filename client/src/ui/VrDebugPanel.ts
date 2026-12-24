import * as THREE from 'three';

/**
 * In-world debug HUD panel shown only when `?debug=1` is present.
 * Also mirrors live stats into `#debug` DOM element for desktop/browser checks.
 */
export class VrDebugPanel {
  readonly enabled: boolean;
  private readonly domEl: HTMLElement | null;
  private accum = 0;
  private frames = 0;
  private fps = 0;

  constructor(enabled: boolean) {
    this.enabled = enabled;
    this.domEl = document.getElementById('debug');
    if (this.domEl && enabled) {
      this.domEl.style.display = 'block';
    }
  }

  update(
    dt: number,
    renderer: THREE.WebGLRenderer,
    extra: { wave: number; boats: number; skeletons: number; cannonballs: number; wind: number; mode: string },
  ): void {
    if (!this.enabled || !this.domEl) return;
    this.frames++;
    this.accum += dt;
    if (this.accum >= 0.4) {
      this.fps = Math.round(this.frames / this.accum);
      this.frames = 0;
      this.accum = 0;
    }
    const info = renderer.info.render;
    this.domEl.textContent =
      `FPS: ${this.fps}\n` +
      `Draw calls: ${info.calls}\n` +
      `Triangles: ${info.triangles}\n` +
      `Wave: ${extra.wave} (${extra.mode})\n` +
      `Boats: ${extra.boats} | Skels: ${extra.skeletons} | CBs: ${extra.cannonballs}\n` +
      `Wind: ${extra.wind.toFixed(1)} m/s`;
  }
}
