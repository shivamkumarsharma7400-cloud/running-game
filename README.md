# Shinobi Trail — Forest Coin Quest (3D Android Game)

A 3D forest coin-collection runner and lobby showcase built with **Three.js**, **TypeScript**, **Vite**, and **Capacitor Android**, featuring **Tanjiro Kamado** (`Tanjiro_Training_Rig.blend` exported to optimized `.glb` with 5 skeletal animations).

## Features

- **Interactive 3D Lobby Screen**
  - Live 3D Tanjiro Kamado character standing on a forest shrine pedestal with `Idle` & `Victory` animations — drag 360° to inspect.
  - Persistent **Total Collected Coins** wallet, level star ratings (`1–3★`), and **Shinobi Armory** upgrades (*Chakra Magnet*, *Water Breathing Guard*, *Hinokami Fortune*, *Shinobi Gale Boots*).
  - **Settings** for SFX, forest synth ambience, haptic feedback, on-screen touch buttons, and graphics quality (`High` / `Balanced`).
- **10 Escalating Forest Levels**
  - Progresses across distinct atmospheric biomes (*Misty Dawn Woods*, *Sunlit Cedar Grove*, *Emerald Bamboo Path*, *Torii Twilight*, *Crimson Autumn Thicket*, *Mist Ravine*, *Moonlit Shadow Forest*, *Ancient Ruin Canopy*).
  - Introduces increasingly complex mechanics: fallen logs (jump), overhanging branches (slide), giant boulders (lane switch), moving spiked rollers, root spikes, and broken bridge chasms.
  - **Collectibles & Power-ups**: Gold Coins, +5 Chakra Coins, Magnet Orb, Chakra Shield, and 2x Coin Scroll.
- **GitHub Actions APK Pipeline**
  - Push to `main` (or trigger `workflow_dispatch` in Actions) to automatically run tests, build the production bundle, sync Capacitor Android, and upload `shinobi-trail-debug.apk` as a downloadable artifact.

## Controls

- **Mobile / Touch**: Swipe Left/Right to switch trails, Swipe Up to Jump, Swipe Down to Slide (optional on-screen buttons also included).
- **Desktop / Keyboard**: `A`/`D` or `◀`/`▶` to switch lanes, `W`/`▲`/`Space` to Jump, `S`/`▼` to Slide, `P`/`Esc` to Pause.

## Scripts

- `npm run dev` — Start local Vite dev server
- `npm test` — Run Vitest game logic & progression tests
- `npm run build` — Typecheck (`tsc --noEmit`) and build production `dist/`
- `npm run export:character` — Re-export `public/models/tanjiro.glb` from `Tanjiro_Training_Rig.blend` using Blender
- `npm run cap:sync` — Sync built web bundle into Capacitor Android project
