import * as THREE from 'three';
import alea from 'alea';
import {
  type ArrowKind,
  type SinglePlayerSlotResult,
  type WindState,
  getWaveConfig,
  makeWind,
} from '@cinder/shared';
import { buildIslandMesh } from './render/IslandMesh.js';
import { OceanMesh } from './render/OceanMesh.js';
import { setupSky } from './render/Sky.js';
import { WindFlag } from './render/WindFlag.js';
import { SoundFX } from './audio/SoundFX.js';
import { ExplosionFX } from './game/ExplosionFX.js';
import { Spyglass } from './game/Spyglass.js';
import { EnemyManager } from './game/EnemyManager.js';
import { ProjectileManager } from './game/ProjectileManager.js';
import { BowSystem } from './game/BowSystem.js';
import { MeleeSystem } from './game/MeleeSystem.js';
import { SlotMachine } from './game/SlotMachine.js';
import { SummitHud } from './ui/SummitHud.js';
import { VrDebugPanel } from './ui/VrDebugPanel.js';
import { PlayerRig } from './xr/PlayerRig.js';

async function main(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const seed = params.get('seed') ?? String(Date.now());
  const debugEnabled = params.get('debug') === '1';
  const startSlot = params.get('slot') === '1';
  const startSpyglass = params.get('spyglass') === '1';
  const startSword = params.get('sword') === '1';

  let rng = alea(seed);

  const app = document.getElementById('app')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.xr.enabled = true;
  app.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const sky = await setupSky(scene);

  // Lighting
  const hemi = new THREE.HemisphereLight(0xeef6ff, 0x6e5a49, 1.45);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.3);
  sun.position.copy(sky.sunDir).multiplyScalar(180);
  scene.add(sun);

  // World
  scene.add(buildIslandMesh());
  const ocean = new OceanMesh(sky.horizonColor);
  scene.add(ocean.mesh);
  const windFlag = new WindFlag();
  scene.add(windFlag.group);

  // Subtle horizon fog (keeps ocean vivid and pirate boats crisp)
  scene.fog = new THREE.Fog(sky.horizonColor, 185, 420);

  // Systems
  const sound = new SoundFX();
  const fx = new ExplosionFX();
  scene.add(fx.group);
  const hud = new SummitHud();
  const debugPanel = new VrDebugPanel(debugEnabled);

  // Game state
  let phase: 'wave' | 'slot' | 'gameover' = 'wave';
  let waveNumber = 1;
  let score = 0;
  let playerHp = 100;
  const maxHp = 100;
  let wind: WindState = makeWind(2.8, rng() * Math.PI * 2);
  let weaponMode: 'bow' | 'melee' = startSword ? 'melee' : 'bow';
  let activeArrow: ArrowKind = 'bomb';
  let specialKind: Exclude<ArrowKind, 'bomb'> | null = null;
  let specialCount = 0;
  let timeSec = 0;

  const bow = new BowSystem();
  const melee = new MeleeSystem();

  const playerRig = new PlayerRig(
    renderer,
    {
      onFireStart: () => {
        sound.unlock();
        if (phase === 'gameover') return;
        bow.setDrawing(true);
      },
      onFireRelease: () => {
        sound.unlock();
        if (phase === 'gameover' || !bow.isDrawing()) return;
        const kind = activeArrow !== 'bomb' && specialCount > 0 ? activeArrow : 'bomb';
        const speed = bow.releaseLaunchSpeed(kind);
        const origin = playerRig.getWorldPosition();
        const dir = playerRig.getForwardDirection();
        origin.addScaledVector(dir, 0.85);
        projectiles.spawnArrow(origin, dir.multiplyScalar(speed), kind, 'normal');

        if (kind === 'laser') sound.playLaser();
        else sound.playBowRelease();

        if (kind !== 'bomb') {
          specialCount = Math.max(0, specialCount - 1);
          if (specialCount === 0) {
            activeArrow = 'bomb';
            specialKind = null;
            bow.setArrowKind('bomb');
          }
        }
      },
      onToggleWeapon: () => {
        sound.unlock();
        weaponMode = weaponMode === 'bow' ? 'melee' : 'bow';
        applyWeaponMode();
      },
      onToggleArrow: () => {
        sound.unlock();
        if (specialKind && specialCount > 0) {
          activeArrow = activeArrow === 'bomb' ? specialKind : 'bomb';
          bow.setArrowKind(activeArrow);
          hud.showBanner(
            activeArrow === 'bomb' ? 'Standard Bomb Arrows' : `${activeArrow.toUpperCase()} Arrows (${specialCount})`,
            1.4,
          );
        }
      },
      onToggleSpyglass: () => {
        sound.unlock();
        spyglass.toggle();
      },
      onCycleZoom: () => {
        sound.unlock();
        const z = spyglass.cycleZoom();
        hud.showBanner(`Spyglass ${z}×`, 1.0);
      },
      onBlockChange: (blocking) => {
        melee.setBlocking(blocking);
      },
      onSlash: () => {
        sound.unlock();
        if (phase === 'gameover') return;
        if (!melee.triggerSlash()) return;
        sound.playSwordSwing();
        const pPos = playerRig.getWorldPosition();
        const fwd = playerRig.getForwardDirection();
        for (const s of enemies.skeletons) {
          if (s.dead) continue;
          const to = s.mesh.position.clone().sub(pPos);
          to.y = 0;
          const dist = to.length();
          if (dist <= 3.9 && (dist < 0.2 || to.normalize().dot(new THREE.Vector3(fwd.x, 0, fwd.z).normalize()) > 0.15)) {
            const isParry = s.state === 'windup';
            const dmg = isParry ? 52 : 28;
            enemies.damageSkeleton(s, dmg, isParry);
            fx.spawnSparkBurst(s.mesh.position.clone().add(new THREE.Vector3(0, 1.3, 0)), isParry ? 0x38bdf8 : 0xfde047, isParry ? 18 : 10);
            if (isParry) {
              sound.playShieldBlock(true);
              hud.showBanner('PARRY!', 0.9);
            }
          }
        }
      },
    },
    document.getElementById('vr-btn') as HTMLButtonElement | null,
  );
  scene.add(playerRig.rig);

  // Attach viewmodels to camera
  bow.group.position.set(0.32, -0.22, -0.58);
  bow.group.rotation.y = 0.08;
  playerRig.camera.add(bow.group);

  melee.swordGroup.position.set(0.38, -0.26, -0.58);
  melee.swordGroup.rotation.set(-0.3, 0.2, -0.2);
  melee.shieldGroup.position.set(-0.34, -0.18, -0.52);
  playerRig.camera.add(melee.swordGroup, melee.shieldGroup);

  const spyglass = new Spyglass(playerRig.camera);
  if (startSpyglass) spyglass.setActive(true);

  const applyWeaponMode = (): void => {
    playerRig.setWeaponMode(weaponMode);
    bow.group.visible = weaponMode === 'bow';
    melee.setVisible(weaponMode === 'melee');
  };
  applyWeaponMode();

  const applyPlayerDamage = (amount: number): void => {
    if (phase === 'gameover') return;
    playerHp = Math.max(0, playerHp - amount);
    sound.playHurt();
    hud.flashDamage();
    if (playerHp <= 0) {
      phase = 'gameover';
      hud.showGameOver(waveNumber, score);
    }
  };

  const enemies = new EnemyManager({
    onCannonFire: () => sound.playCannon(),
    onCannonHitPlayer: (dmg) => applyPlayerDamage(dmg),
    onCannonExplode: (pos, isWater) => {
      fx.spawnExplosion(pos, 0.85, isWater);
      if (isWater) sound.playSplash();
      else sound.playExplosion(0.75);
    },
    onSkeletonStrike: (skel) => {
      if (weaponMode === 'melee' && melee.isBlocking()) {
        sound.playShieldBlock(false);
        fx.spawnSparkBurst(skel.mesh.position.clone().add(new THREE.Vector3(0, 1.4, 0)), 0xfde047, 10);
        return;
      }
      applyPlayerDamage(skel.damage);
    },
    onBoatDestroyed: (pos) => {
      score += 150;
      fx.spawnExplosion(pos.clone().add(new THREE.Vector3(0, 2, 0)), 1.6, true);
      sound.playExplosion(1.4);
    },
    onSkeletonKilled: (pos, isCaptain) => {
      score += isCaptain ? 120 : 50;
      fx.spawnSparkBurst(pos.clone().add(new THREE.Vector3(0, 1.2, 0)), isCaptain ? 0xfacc15 : 0xe7dfd1, 14);
    },
  });
  scene.add(enemies.group);

  const slotMachine = new SlotMachine({
    onTick: () => sound.playSlotTick(),
    onComplete: (res: SinglePlayerSlotResult) => {
      sound.playSlotFanfare();
      specialKind = res.arrowKind;
      specialCount = res.count;
      activeArrow = res.arrowKind;
      bow.setArrowKind(activeArrow);
      playerHp = Math.min(maxHp, playerHp + Math.round((res.healthBonusPct / 100) * maxHp));
      hud.showBanner(`+${res.count} ${res.arrowKind.toUpperCase()} · +${res.healthBonusPct}% HP`, 2.8);
      window.setTimeout(() => {
        if (phase === 'slot') {
          slotMachine.hide();
          startWave(waveNumber + 1);
        }
      }, 2100);
    },
  });
  scene.add(slotMachine.group);

  const projectiles = new ProjectileManager(enemies, fx, {
    onExplosion: (pos, radius, isWater) => {
      fx.spawnExplosion(pos, radius / 6.2, isWater);
      if (isWater) sound.playSplash();
      else sound.playExplosion(Math.min(1.8, radius / 6.2));
    },
    onIntercept: (pos) => {
      score += 40;
      sound.playIntercept();
      fx.spawnSparkBurst(pos, 0x38bdf8, 16);
      hud.showBanner('CANNONBALL INTERCEPTED! +40', 1.2);
    },
    onMineBeep: () => sound.playMineBeep(),
    onSlotButtonHit: () => {
      slotMachine.triggerSpin(rng);
    },
  });
  scene.add(projectiles.group);

  const startWave = (num: number): void => {
    waveNumber = num;
    phase = 'wave';
    const cfg = getWaveConfig(num);
    const windSpeed = cfg.windMin + rng() * (cfg.windMax - cfg.windMin);
    wind = makeWind(windSpeed, rng() * Math.PI * 2);
    ocean.setWind(wind);
    windFlag.setWind(wind);
    enemies.spawnWave(cfg, rng);
    hud.showBanner(`WAVE ${num}`, 2.4);
  };

  // In-place restart (never reload page inside Quest WebXR)
  document.getElementById('restart-btn')?.addEventListener('click', () => {
    rng = alea(String(Date.now()));
    score = 0;
    playerHp = maxHp;
    specialKind = null;
    specialCount = 0;
    activeArrow = 'bomb';
    bow.setArrowKind('bomb');
    enemies.clear();
    projectiles.clear();
    fx.clear();
    slotMachine.hide();
    hud.hideGameOver();
    startWave(1);
  });

  // Start initial state (supports ?slot=1, ?sword=1, ?spyglass=1 preview flags)
  if (startSlot) {
    phase = 'slot';
    ocean.setWind(wind);
    windFlag.setWind(wind);
    slotMachine.show();
    hud.showBanner('SHOOT THE BUTTON TO SPIN', 3.0);
  } else {
    startWave(1);
    if (startSword) {
      // Spawn a close skeleton captain for immediate melee showcase
      const cfg = getWaveConfig(1);
      const sk = enemies.spawnSkeleton(-Math.PI * 0.5, 3.0, true, cfg);
      sk.state = 'windup';
      sk.stateTimer = 2.0;
    }
  }

  // Register PWA service worker
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    void navigator.serviceWorker.register('./sw.js');
  }

  window.addEventListener('resize', () => {
    playerRig.camera.aspect = window.innerWidth / window.innerHeight;
    playerRig.camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  let lastTime = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    timeSec += dt;

    playerRig.pollXrInputs();
    const playerWorldPos = playerRig.getWorldPosition();

    ocean.update(timeSec);
    windFlag.update(timeSec);
    bow.update(dt);
    melee.update(dt);
    slotMachine.update(dt);
    fx.update(dt);
    hud.update(dt);

    if (phase === 'wave') {
      enemies.update(dt, timeSec, wind, playerRig.camera, playerWorldPos, rng);
      projectiles.update(dt, timeSec, wind, playerWorldPos, slotMachine);

      if (enemies.remainingCount() === 0) {
        phase = 'slot';
        // Special arrows reset at wave end until slot machine spins again
        specialKind = null;
        specialCount = 0;
        activeArrow = 'bomb';
        bow.setArrowKind('bomb');
        slotMachine.show();
        hud.showBanner(`WAVE ${waveNumber} CLEARED! SHOOT SLOT BUTTON`, 3.5);
      }
    } else if (phase === 'slot') {
      projectiles.update(dt, timeSec, wind, playerWorldPos, slotMachine);
    }

    // Spyglass secondary render pass + live rangefinder
    if (spyglass.isActive()) {
      bow.group.visible = false;
      melee.setVisible(false);
      const dist = enemies.findNearestTargetDistance(playerWorldPos, playerRig.getForwardDirection());
      hud.setSpyglassRange(true, spyglass.getZoom(), dist);
      spyglass.renderToLens(renderer, scene, [bow.group, melee.swordGroup, melee.shieldGroup]);
    } else {
      applyWeaponMode();
      hud.setSpyglassRange(false, spyglass.getZoom(), null);
    }

    hud.setStats({
      wave: waveNumber,
      enemies: enemies.remainingCount(),
      score,
      hp: playerHp,
      maxHp,
      weapon: weaponMode,
      arrowKind: activeArrow,
      specialCount,
      specialKind,
      windSpeed: wind.speed,
    });

    renderer.render(scene, playerRig.camera);

    debugPanel.update(dt, renderer, {
      wave: waveNumber,
      boats: enemies.boats.length,
      skeletons: enemies.skeletons.length,
      cannonballs: enemies.cannonballs.length,
      wind: wind.speed,
      mode: phase,
    });
  });
}

void main();
