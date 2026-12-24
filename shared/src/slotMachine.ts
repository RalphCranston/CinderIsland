import type { ArrowKind, ArrowStrength } from './ballistics.js';

export const SPECIAL_ARROW_KINDS: readonly Exclude<ArrowKind, 'bomb'>[] = [
  'jumbo',
  'triple',
  'laser',
  'mine',
];

export const SLOT_COUNTS = [5, 10, 15, 20] as const;
export const SLOT_HEALTH_BONUSES = [25, 50, 75, 100] as const;
export const SLOT_STRENGTHS: readonly ArrowStrength[] = ['weak', 'strong', 'super'];
export const ATTACK_BOAT_COUNTS = [1, 2, 3, 4] as const;
export const ATTACK_SKELETONS_PER_BOAT = [1, 2, 3, 4] as const;
export const ATTACK_BOAT_SPEEDS = ['slow', 'medium', 'fast', 'fastest'] as const;

export type AttackBoatSpeed = (typeof ATTACK_BOAT_SPEEDS)[number];

export interface SinglePlayerSlotResult {
  arrowKind: Exclude<ArrowKind, 'bomb'>;
  count: (typeof SLOT_COUNTS)[number];
  healthBonusPct: (typeof SLOT_HEALTH_BONUSES)[number];
}

export interface MultiplayerArrowSlotResult {
  arrowKind: Exclude<ArrowKind, 'bomb'>;
  count: (typeof SLOT_COUNTS)[number];
  strength: ArrowStrength;
}

export interface AttackForceSlotResult {
  boats: (typeof ATTACK_BOAT_COUNTS)[number];
  skeletonsPerBoat: (typeof ATTACK_SKELETONS_PER_BOAT)[number];
  boatSpeed: AttackBoatSpeed;
}

function pick<T>(arr: readonly T[], rng: () => number): T {
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * arr.length);
  return arr[idx];
}

export function spinSinglePlayerSlot(rng: () => number = Math.random): SinglePlayerSlotResult {
  return {
    arrowKind: pick(SPECIAL_ARROW_KINDS, rng),
    count: pick(SLOT_COUNTS, rng),
    healthBonusPct: pick(SLOT_HEALTH_BONUSES, rng),
  };
}

/** M2-ready: multiplayer arrow slot omits health bonus and adds arrow strength. */
export function spinMultiplayerArrowSlot(
  rng: () => number = Math.random,
): MultiplayerArrowSlotResult {
  return {
    arrowKind: pick(SPECIAL_ARROW_KINDS, rng),
    count: pick(SLOT_COUNTS, rng),
    strength: pick(SLOT_STRENGTHS, rng),
  };
}

/** M2-ready: attack force slot spawns boats toward the opposing island. */
export function spinAttackForceSlot(rng: () => number = Math.random): AttackForceSlotResult {
  return {
    boats: pick(ATTACK_BOAT_COUNTS, rng),
    skeletonsPerBoat: pick(ATTACK_SKELETONS_PER_BOAT, rng),
    boatSpeed: pick(ATTACK_BOAT_SPEEDS, rng),
  };
}
