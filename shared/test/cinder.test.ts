import { describe, expect, it } from 'vitest';
import alea from 'alea';
import {
  BlockId,
  ISLAND_CX,
  ISLAND_CZ,
  ISLAND_RADIUS,
  LASER_SPEED,
  SUMMIT_RADIUS,
  SUMMIT_Y,
  WATER_LEVEL,
  cannonballInterceptRadius,
  carveCrater,
  computeCannonballVelocity,
  drawToSpeed,
  generateCinderIslandWorld,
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

describe('voxel island & geometry', () => {
  it('has a very small flat summit plateau and slopes smoothly to WATER_LEVEL', () => {
    expect(SUMMIT_RADIUS).toBeLessThanOrEqual(3.5);
    expect(islandHeightAt(ISLAND_CX, ISLAND_CZ)).toBe(SUMMIT_Y);
    expect(islandHeightAt(ISLAND_CX + SUMMIT_RADIUS - 0.1, ISLAND_CZ)).toBe(SUMMIT_Y);
    const mid = islandHeightAt(ISLAND_CX + 22, ISLAND_CZ);
    expect(mid).toBeGreaterThan(WATER_LEVEL);
    expect(mid).toBeLessThan(SUMMIT_Y);
    expect(islandHeightAt(ISLAND_CX + ISLAND_RADIUS, ISLAND_CZ)).toBe(WATER_LEVEL);
  });

  it('generates a destructible voxel cinder cone with bedrock-protected summit', () => {
    const world = generateCinderIslandWorld('42');
    expect(world.get(ISLAND_CX, SUMMIT_Y, ISLAND_CZ)).toBe(BlockId.PLANK);
    expect(world.get(ISLAND_CX, SUMMIT_Y - 1, ISLAND_CZ)).toBe(BlockId.BEDROCK);
    expect(world.heightAt(ISLAND_CX + 24, ISLAND_CZ)).toBeGreaterThan(WATER_LEVEL);

    const slopeX = ISLAND_CX + 22;
    const slopeY = world.heightAt(slopeX, ISLAND_CZ);
    const crater = carveCrater(world, { x: slopeX + 0.5, y: slopeY + 0.5, z: ISLAND_CZ + 0.5 }, 4.5, 1);
    expect(crater.removed.length).toBeGreaterThan(10);
    expect(crater.dirtyChunks.length).toBeGreaterThan(0);

    // Crater centered on summit leaves player floor intact
    carveCrater(world, { x: ISLAND_CX + 0.5, y: SUMMIT_Y + 0.5, z: ISLAND_CZ + 0.5 }, 5.0, 2);
    expect(world.get(ISLAND_CX, SUMMIT_Y, ISLAND_CZ)).toBe(BlockId.PLANK);
  });
});

describe('ocean & wind coupling', () => {
  it('produces larger waves around WATER_LEVEL when wind is stronger', () => {
    const calm = windToWaveParams(makeWind(1, 0));
    const gale = windToWaveParams(makeWind(10, 0));
    expect(gale.amplitude).toBeGreaterThan(calm.amplitude * 2);
    const h = oceanHeightAt(ISLAND_CX + 90, ISLAND_CZ, 1.5, makeWind(8, 0.3));
    expect(Number.isFinite(h)).toBe(true);
    expect(Math.abs(h - WATER_LEVEL)).toBeLessThan(5);
  });
});

describe('ballistics', () => {
  it('laser arrow flies straight with no gravity or wind drift', () => {
    const wind = makeWind(12, Math.PI / 2);
    const start = { x: ISLAND_CX, y: SUMMIT_Y + 2, z: ISLAND_CZ };
    const vel = { x: 0, y: 0, z: -LASER_SPEED };
    const next = stepBallistic(start, vel, 0.5, wind, 'laser');
    expect(next.pos.x).toBeCloseTo(ISLAND_CX, 5);
    expect(next.pos.y).toBeCloseTo(SUMMIT_Y + 2, 5);
    expect(next.pos.z).toBeCloseTo(ISLAND_CZ - LASER_SPEED * 0.5, 5);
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
  });
});
