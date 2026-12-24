import { describe, expect, it } from 'vitest';
import alea from 'alea';
import {
  ISLAND_RADIUS,
  LASER_SPEED,
  SUMMIT_RADIUS,
  SUMMIT_Y,
  cannonballInterceptRadius,
  computeCannonballVelocity,
  drawToSpeed,
  getWaveConfig,
  islandHeightAt,
  makeWind,
  oceanHeightAt,
  spinAttackForceSlot,
  spinMultiplayerArrowSlot,
  spinSinglePlayerSlot,
  stepBallistic,
  windToWaveParams,
} from '../src/index.js';

describe('island geometry', () => {
  it('has a flat summit plateau and slopes smoothly to sea level', () => {
    expect(islandHeightAt(0, 0)).toBe(SUMMIT_Y);
    expect(islandHeightAt(SUMMIT_RADIUS - 0.1, 0)).toBe(SUMMIT_Y);
    const mid = islandHeightAt(28, 0);
    expect(mid).toBeGreaterThan(2);
    expect(mid).toBeLessThan(SUMMIT_Y);
    expect(islandHeightAt(ISLAND_RADIUS, 0)).toBe(0);
    expect(islandHeightAt(ISLAND_RADIUS + 20, 0)).toBeLessThan(0);
  });
});

describe('ocean & wind coupling', () => {
  it('produces larger waves when wind is stronger', () => {
    const calm = windToWaveParams(makeWind(1, 0));
    const gale = windToWaveParams(makeWind(10, 0));
    expect(gale.amplitude).toBeGreaterThan(calm.amplitude * 2);
    const h = oceanHeightAt(120, 0, 1.5, makeWind(8, 0.3));
    expect(Number.isFinite(h)).toBe(true);
  });
});

describe('ballistics', () => {
  it('laser arrow flies straight with no gravity or wind drift', () => {
    const wind = makeWind(12, Math.PI / 2);
    const start = { x: 0, y: 27, z: 0 };
    const vel = { x: 0, y: 0, z: -LASER_SPEED };
    const next = stepBallistic(start, vel, 0.5, wind, 'laser');
    expect(next.pos.x).toBeCloseTo(0, 5);
    expect(next.pos.y).toBeCloseTo(27, 5);
    expect(next.pos.z).toBeCloseTo(-LASER_SPEED * 0.5, 5);
  });

  it('standard bomb arrow arcs down and drifts with wind', () => {
    const wind = makeWind(8, 0);
    const next = stepBallistic({ x: 0, y: 27, z: 0 }, { x: 0, y: 10, z: -30 }, 0.5, wind, 'bomb');
    expect(next.pos.x).toBeGreaterThan(0);
    expect(next.vel.y).toBeLessThan(10);
  });

  it('cannonball velocity hits target when spread is zero', () => {
    const v = computeCannonballVelocity(
      { x: 100, y: 1, z: 0 },
      { x: 0, y: 27, z: 0 },
      4,
      0,
      () => 0.5,
    );
    expect(v.x * 4).toBeCloseTo(-100, 4);
    expect(v.y * 4 - 0.5 * 9.81 * 16).toBeCloseTo(26, 4);
  });

  it('cannonball intercept radius grows closer to the player', () => {
    expect(cannonballInterceptRadius(2)).toBeGreaterThan(cannonballInterceptRadius(50));
    expect(drawToSpeed(0.6)).toBeGreaterThan(drawToSpeed(0.1));
  });
});

describe('slot machine & waves', () => {
  it('returns valid single-player and multiplayer slot results', () => {
    const rng = alea('cinder-test');
    for (let i = 0; i < 30; i++) {
      const sp = spinSinglePlayerSlot(rng);
      expect(['jumbo', 'triple', 'laser', 'mine']).toContain(sp.arrowKind);
      expect([5, 10, 15, 20]).toContain(sp.count);
      expect([25, 50, 75, 100]).toContain(sp.healthBonusPct);

      const mp = spinMultiplayerArrowSlot(rng);
      expect(['weak', 'strong', 'super']).toContain(mp.strength);

      const af = spinAttackForceSlot(rng);
      expect(af.boats).toBeGreaterThanOrEqual(1);
      expect(af.boats).toBeLessThanOrEqual(4);
    }
  });

  it('scales waves progressively', () => {
    const w1 = getWaveConfig(1);
    const w5 = getWaveConfig(5);
    expect(w1.boats).toBe(2);
    expect(w1.skeletonsPerBoat).toBe(2);
    expect(w1.captainHp).toBeGreaterThan(w1.skeletonHp);
    expect(w5.boats).toBeGreaterThan(w1.boats);
    expect(w5.boatHp).toBeGreaterThan(w1.boatHp);
    expect(w5.skeletonHp).toBeGreaterThan(w1.skeletonHp);
    expect(w5.cannonCooldownSec).toBeLessThan(w1.cannonCooldownSec);
  });
});
