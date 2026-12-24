import type { ArrowKind } from '@cinder/shared';

export class SummitHud {
  private readonly waveEl = document.getElementById('hud-wave')!;
  private readonly enemiesEl = document.getElementById('hud-enemies')!;
  private readonly scoreEl = document.getElementById('hud-score')!;
  private readonly hpFill = document.getElementById('hud-hp-fill')!;
  private readonly hpText = document.getElementById('hud-hp-text')!;
  private readonly weaponEl = document.getElementById('hud-weapon')!;
  private readonly arrowEl = document.getElementById('hud-arrow')!;
  private readonly windEl = document.getElementById('hud-wind')!;
  private readonly bannerEl = document.getElementById('banner')!;
  private readonly flashEl = document.getElementById('damage-flash')!;
  private readonly rangeEl = document.getElementById('spyglass-range')!;
  private readonly gameoverEl = document.getElementById('gameover')!;
  private readonly gameoverStatsEl = document.getElementById('gameover-stats')!;
  private bannerTimer = 0;
  private flashTimer = 0;

  setStats(opts: {
    wave: number;
    enemies: number;
    score: number;
    hp: number;
    maxHp: number;
    weapon: 'bow' | 'melee';
    arrowKind: ArrowKind;
    specialCount: number;
    specialKind: ArrowKind | null;
    windSpeed: number;
  }): void {
    this.waveEl.textContent = `Wave ${opts.wave}`;
    this.enemiesEl.textContent = `Enemies: ${opts.enemies}`;
    this.scoreEl.textContent = `Score: ${opts.score}`;
    const pct = Math.max(0, Math.min(100, (opts.hp / opts.maxHp) * 100));
    this.hpFill.style.width = `${pct}%`;
    this.hpText.textContent = `${Math.ceil(opts.hp)}/${opts.maxHp}`;
    this.weaponEl.textContent = opts.weapon === 'bow' ? 'Bow' : 'Sword & Shield';
    if (opts.arrowKind === 'bomb') {
      const bonus = opts.specialKind && opts.specialCount > 0
        ? ` [${opts.specialKind.toUpperCase()}: ${opts.specialCount}]`
        : '';
      this.arrowEl.textContent = `Bomb (∞)${bonus}`;
    } else {
      this.arrowEl.textContent = `${opts.arrowKind.toUpperCase()} (${opts.specialCount})`;
    }
    this.windEl.textContent = `Wind: ${opts.windSpeed.toFixed(1)} m/s`;
  }

  showBanner(text: string, durationSec = 2.6): void {
    this.bannerEl.textContent = text;
    this.bannerEl.style.opacity = '1';
    this.bannerTimer = durationSec;
  }

  flashDamage(): void {
    this.flashEl.style.opacity = '1';
    this.flashTimer = 0.28;
  }

  setSpyglassRange(visible: boolean, zoom: 4 | 8, distanceM: number | null): void {
    if (!visible) {
      this.rangeEl.style.display = 'none';
      return;
    }
    this.rangeEl.style.display = 'block';
    this.rangeEl.textContent = distanceM !== null
      ? `${zoom}× · ${Math.round(distanceM)} m`
      : `${zoom}× · --- m`;
  }

  showGameOver(wave: number, score: number): void {
    this.gameoverStatsEl.textContent = `Reached Wave ${wave} · Score ${score}`;
    this.gameoverEl.style.display = 'flex';
  }

  hideGameOver(): void {
    this.gameoverEl.style.display = 'none';
  }

  update(dt: number): void {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerEl.style.opacity = '0';
      }
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashEl.style.opacity = '0';
      }
    }
  }
}
