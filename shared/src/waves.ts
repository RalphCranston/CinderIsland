export interface WaveConfig {
  wave: number;
  boats: number;
  skeletonsPerBoat: number;
  boatHp: number;
  skeletonHp: number;
  captainHp: number;
  boatSpeed: number;
  skeletonSpeed: number;
  cannonCooldownSec: number;
  cannonSpreadMeters: number;
  disembarkIntervalSec: number;
  windMin: number;
  windMax: number;
  meleeDamage: number;
  captainMeleeDamage: number;
}

export function getWaveConfig(waveNumber: number): WaveConfig {
  const w = Math.max(1, Math.floor(waveNumber));
  const extra = w - 1;
  return {
    wave: w,
    boats: Math.min(7, 2 + Math.floor(extra * 0.75)),
    skeletonsPerBoat: Math.min(6, 2 + Math.floor(extra * 0.6)),
    boatHp: Math.round(60 + extra * 18),
    skeletonHp: Math.round(40 + extra * 14),
    captainHp: Math.round(80 + extra * 28),
    boatSpeed: Math.min(9.5, 4.5 + extra * 0.45),
    skeletonSpeed: Math.min(5.2, 2.75 + extra * 0.18),
    cannonCooldownSec: Math.max(4.5, 9.0 - extra * 0.55),
    cannonSpreadMeters: Math.max(4.0, 11.0 - extra * 0.7),
    disembarkIntervalSec: Math.max(1.25, 2.2 - extra * 0.1),
    windMin: Math.min(5.5, 1.0 + extra * 0.55),
    windMax: Math.min(11.5, 4.0 + extra * 1.1),
    meleeDamage: Math.round(10 + extra * 2),
    captainMeleeDamage: Math.round(18 + extra * 4),
  };
}
