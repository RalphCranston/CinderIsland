import * as THREE from 'three';
import alea from 'alea';
import {
  type ArrowKind,
  type SinglePlayerSlotResult,
  type WindState,
  generateCinderIslandWorld,
  getWaveConfig,
  makeWind,
} from '@cinder/shared';
import { ChunkManager } from './voxel/ChunkManager.js';
import { createVoxelMaterials } from './render/VoxelMaterial.js';
import { OceanMesh } from './render/OceanMesh.js';
import { setupSky } from './render/Sky.js';
import { WindFlag } from './render/WindFlag.js';
import { SoundFX } from './audio/SoundFX.js';
import { ExplosionFX } from './game/ExplosionFX.js';
import { Binoculars } from './game/Binoculars.js';
import { EnemyManager } from './game/EnemyManager.js';
import { ProjectileManager } from './game/ProjectileManager.js';
import { BowSystem } from './game/BowSystem.js';
import { MeleeSystem } from './game/MeleeSystem.js';
import { SlotMachine } from './game/SlotMachine.js';
import { SummitHud } from './ui/SummitHud.js';
import { VrDebugPanel } from './ui/VrDebugPanel.js';
import { VrMenuPanel } from './ui/VrMenuPanel.js';
import { PlayerRig } from './xr/PlayerRig.js';

async function main(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const initialSeed = params.get('seed') ?? String(Date.now());
  const debugEnabled = params.get('debug') === '1';
  const startSlot = params.get('slot') === '1';
  const startBino = params.get('bino') === '1' || params.get('spyglass') === '1';
  const startSword = params.get('sword') === '1';
  const startArc = params.get('arc') === '1';

  let rng = alea(initialSeed);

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

  // Voxel material (exact Bombers' Canyon DataArrayTexture + GLSL3 shader)
  const voxelMats = await createVoxelMaterials(sky.horizonColor);

  // Build destructible Minecraft voxel cinder cone island
  let world = generateCinderIslandWorld(initialSeed);
  let chunkManager = new ChunkManager(world, voxelMats.opaque, voxelMats.water, 2);
  chunkManager.enqueueDirty();
  scene.add(chunkManager.group);

  // Animated Minecraft pixelated ocean + wind flag
  const ocean = new OceanMesh(sky.horizonColor);
  scene.add(ocean.mesh);
  const windFlag = new WindFlag();
  scene.add(windFlag.group);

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

  const binoculars = new Binoculars();
  if (startBino) binoculars.setActive(true);

  const melee = new MeleeSystem();
  const vrMenu = new VrMenuPanel({
    onToggleWeapon: () => {
      sound.playClick();
      toggleWeaponMode();
    },
    onToggleBinoculars: () => {
      sound.playClick();
      binoculars.toggle();
    },
    onTogglePracticeArc: () => {
      sound.playClick();
      bow.togglePracticeArc();
    },
    onToggleFps: () => {
      sound.playClick();
      const el = document.getElementById('debug');
      if (el) el.style.display = el.style.display === 'block' ? 'none' : 'block';
    },
    onNewGame: () => {
      sound.playClick();
      restartGame();
    },
  });

  const playerRig = new PlayerRig(
    renderer,
    {
      onToggleMenu: () => vrMenu.toggle(),
      onToggleBinoculars: () => {
        sound.unlock();
        binoculars.toggle();
      },
      onToggleBinoZoom: () => {
        const z = binoculars.toggleZoom();
        hud.showBanner(`Binoculars ${z}×`, 1.0);
      },
      onToggleWeapon: () => {
        sound.unlock();
        toggleWeaponMode();
      },
      onToggleArrow: () => {
        sound.unlock();
        if (specialKind && specialCount > 0) {
          activeArrow = activeArrow === 'bomb' ? specialKind : 'bomb';
          bow.setArrowKind(activeArrow);
          hud.showBanner(
            activeArrow === 'bomb' ? 'Standard Bomb Arrows' : `${activeArrow.toUpperCase()} (${specialCount})`,
            1.4,
          );
        }
      },
      onToggleFps: () => {
        const el = document.getElementById('debug');
        if (el) el.style.display = el.style.display === 'block' ? 'none' : 'block';
      },
      onSessionStart: () => {
        vrMenu.mesh.visible = false;
      },
    },
    document.getElementById('vr-btn') as HTMLButtonElement | null,
    document.getElementById('crosshair'),
  );
  scene.add(playerRig.group);
  playerRig.camera.add(binoculars.group);
  playerRig.group.add(vrMenu.mesh);
  scene.add(vrMenu.laserLine);

  const bow = new BowSystem({
    playerRig,
    soundFX: sound,
    isMenuPointed: () => vrMenu.isPointed,
    getWind: () => ({ x: wind.x, y: 0, z: wind.z }),
    onFire: (origin, velocity, kind) => {
      if (phase === 'gameover' || weaponMode !== 'bow') return;
      const fireKind = activeArrow !== 'bomb' && specialCount > 0 ? activeArrow : kind;
      projectiles.spawnArrow(origin, velocity, fireKind, 'normal');
      if (fireKind !== 'bomb') {
        specialCount = Math.max(0, specialCount - 1);
        if (specialCount === 0) {
          activeArrow = 'bomb';
          specialKind = null;
          bow.setArrowKind('bomb');
        }
      }
    },
  });
  if (startArc) bow.togglePracticeArc();
  scene.add(bow.group);

  // Desktop melee viewmodels
  melee.swordGroup.position.set(0.38, -0.26, -0.58);
  melee.swordGroup.rotation.set(-0.3, 0.2, -0.2);
  melee.shieldGroup.position.set(-0.34, -0.18, -0.52);
  playerRig.camera.add(melee.swordGroup, melee.shieldGroup);

  const toggleWeaponMode = (): void => {
    weaponMode = weaponMode === 'bow' ? 'melee' : 'bow';
    applyWeaponMode();
  };

  const applyWeaponMode = (): void => {
    const showBow = weaponMode === 'bow' && !binoculars.isActive;
    const showMelee = weaponMode === 'melee' && !binoculars.isActive;
    bow.setEnabled(showBow);
    melee.setVisible(showMelee);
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

  const performSlash = (): void => {
    if (phase === 'gameover' || weaponMode !== 'melee') return;
    if (!melee.triggerSlash()) return;
    sound.playSwordSwing();
    const pPos = playerRig.getWorldPosition();
    const fwd = playerRig.getForwardDirection();
    for (const s of enemies.skeletons) {
      if (s.dead) continue;
      const to = s.mesh.position.clone().sub(pPos);
      to.y = 0;
      const dist = to.length();
      if (dist <= 4.1 && (dist < 0.2 || to.normalize().dot(new THREE.Vector3(fwd.x, 0, fwd.z).normalize()) > 0.12)) {
        const isParry = s.state === 'windup';
        enemies.damageSkeleton(s, isParry ? 52 : 28, isParry);
        fx.spawnSparkBurst(
          s.mesh.position.clone().add(new THREE.Vector3(0, 1.3, 0)),
          isParry ? 0x38bdf8 : 0xfde047,
          isParry ? 18 : 10,
        );
        if (isParry) {
          sound.playShieldBlock(true);
          hud.showBanner('PARRY!', 0.9);
        }
      }
    }
  };

  window.addEventListener('pointerdown', (e) => {
    if (playerRig.isInVr) return;
    if (e.button === 0 && weaponMode === 'melee') {
      sound.unlock();
      performSlash();
    } else if (e.button === 2) {
      if (weaponMode === 'melee') melee.setBlocking(true);
      else binoculars.toggle();
    }
  });
  window.addEventListener('pointerup', (e) => {
    if (e.button === 2 && weaponMode === 'melee') melee.setBlocking(false);
  });

  const enemies = new EnemyManager({
    onCannonFire: () => sound.playCannon(),
    onCannonHitPlayer: (dmg) => applyPlayerDamage(dmg),
    onCannonExplode: (pos, isWater) => {
      const dist = pos.distanceTo(playerRig.getWorldPosition());
      if (isWater) {
        fx.spawnSplash(pos);
        sound.playSplash(dist);
      } else {
        fx.spawnExplosion(pos, [], 0.85);
        sound.playExplosion(dist, 0.75);
      }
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
      fx.spawnExplosion(pos.clone().add(new THREE.Vector3(0, 2, 0)), [], 1.5);
      sound.playExplosion(pos.distanceTo(playerRig.getWorldPosition()), 1.3);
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

  const projectiles = new ProjectileManager(world, chunkManager, enemies, fx, {
    onExplosion: (pos, radius, isWater) => {
      const dist = pos.distanceTo(playerRig.getWorldPosition());
      if (isWater) sound.playSplash(dist);
      else sound.playExplosion(dist, Math.min(1.6, radius / 6.2));
    },
    onIntercept: (pos) => {
      score += 40;
      sound.playIntercept();
      fx.spawnSparkBurst(pos, 0x38bdf8, 16);
      hud.showBanner('CANNONBALL INTERCEPTED! +40', 1.2);
    },
    onMineBeep: () => sound.playMineBeep(),
    onSlotButtonHit: () => slotMachine.triggerSpin(rng),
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

  const restartGame = (): void => {
    const newSeed = String(Date.now());
    rng = alea(newSeed);
    scene.remove(chunkManager.group);
    chunkManager.dispose();
    world = generateCinderIslandWorld(newSeed);
    chunkManager = new ChunkManager(world, voxelMats.opaque, voxelMats.water, 2);
    chunkManager.enqueueDirty();
    scene.add(chunkManager.group);
    projectiles.setWorld(world, chunkManager);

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
  };

  document.getElementById('restart-btn')?.addEventListener('click', restartGame);

  if (startSlot) {
    phase = 'slot';
    ocean.setWind(wind);
    windFlag.setWind(wind);
    slotMachine.show();
    hud.showBanner('SHOOT THE BUTTON TO SPIN', 3.0);
  } else {
    startWave(1);
    if (startSword) {
      const cfg = getWaveConfig(1);
      const sk = enemies.spawnSkeleton(-Math.PI * 0.5, 2.7, true, cfg, world);
      sk.state = 'windup';
      sk.stateTimer = 2.0;
    }
  }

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

    playerRig.update(dt);
    vrMenu.updateRaycast(playerRig.getRightController(), playerRig.isTriggerJustPressed('right'));

    if (playerRig.isInVr && weaponMode === 'melee') {
      melee.setBlocking(playerRig.isGripPressed('left') || playerRig.isTriggerPressed('left'));
      if (playerRig.isTriggerJustPressed('right')) performSlash();
    }

    const playerWorldPos = playerRig.getWorldPosition();

    applyWeaponMode();
    ocean.update(timeSec);
    windFlag.update(timeSec);
    bow.update(dt);
    melee.update(dt, playerRig.isInVr);
    slotMachine.update(dt);
    fx.update(dt);
    hud.update(dt);

    if (phase === 'wave') {
      enemies.update(dt, timeSec, wind, world, playerRig.camera, playerWorldPos, rng);
      projectiles.update(dt, timeSec, wind, playerWorldPos, slotMachine);

      if (enemies.remainingCount() === 0) {
        phase = 'slot';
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

    if (binoculars.isActive) {
      const dist = enemies.findNearestTargetDistance(playerWorldPos, playerRig.getForwardDirection());
      binoculars.renderView(renderer, scene, playerRig.camera, world, [bow.group, melee.swordGroup, melee.shieldGroup], dist);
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
    vrMenu.setState({
      wave: waveNumber,
      hp: playerHp,
      enemies: enemies.remainingCount(),
      weapon: weaponMode,
      binocularsOn: binoculars.isActive,
      practiceArcOn: bow.practiceArcEnabled,
      fpsOn: debugPanel.enabled,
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
