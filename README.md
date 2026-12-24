# Cinder Island

A WebXR + Three.js VR wave-defense game for Meta Quest 3 / 3S (no developer account required — runs in Quest Browser as an installable PWA via GitHub Pages).

## Features (Milestone 1 — Single-Player)
- 360° volcanic cinder-cone island surrounded by a wind-driven ocean (wind speed scales wave height and arrow drift).
- Waves of pirate boats carrying skeleton crews and a larger **Skeleton Captain** per boat; boats fire shootable cannonballs with random aim.
- **Brass Spyglass** (`4×` / `8×` zoom with live rangefinder).
- **Bow & Bomb Arrows** (unlimited standard bomb arrows) plus wave-end **Slot Machine** (triggered by shooting the target button below it) awarding:
  - **Jumbo** arrows (huge blast radius)
  - **Triple** arrows (split mid-flight into 3)
  - **Laser** arrows (straight zero-arc, zero-wind beam shot)
  - **Mine** arrows (stick in water or slope and detonate near enemies)
  - Plus arrow count (`5`, `10`, `15`, `20`) and health bonus (`+25%`, `+50%`, `+75%`, `+100%`).
- **Sword & Shield** melee combat for skeletons that reach the summit (block, parry during red wind-up, slash).
- Architected in `shared/` with multiplayer-ready slot machine & wave types for **Milestone 2 (Co-op & 1v1 Multiplayer)**.

## Controls
### Desktop Preview
- **Drag mouse**: Look around (360°)
- **Left Click (hold & release)**: Draw and fire bow (or slash sword in melee mode)
- **Right Click**: Raise shield (melee mode) or toggle spyglass
- **Tab / Q**: Toggle Bow / Sword & Shield
- **E**: Swap Standard Bomb / Special Arrow
- **S**: Toggle Spyglass (`Z` cycles `4×` / `8×` zoom)

### Meta Quest 3 / 3S (VR)
- **Right Trigger**: Draw & fire bow (two-handed aim with left hand) / Swing sword
- **Left Trigger / Grip**: Raise shield (melee) / Toggle spyglass
- **Right Grip**: Toggle Bow / Sword & Shield
- **A Button**: Swap Standard Bomb / Special Arrow
- **B Button**: Cycle Spyglass zoom (`4×` / `8×`)

## Development
```bash
npm install
npm run test
npm run typecheck
npm run dev:http     # http://localhost:5174 (desktop testing)
npm run dev          # https://localhost:5173 (local LAN WebXR)
npm run build:pages  # outputs static PWA to ./docs
```
