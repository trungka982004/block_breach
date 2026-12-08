# Cubehead — Last Stand

A self-contained 2D arena survival shooter prototype built with HTML5 Canvas, Web Audio API, and Vite — designed with **Tournament (Sectors 01–05)** & **Endless** modes, **XP level-up progression**, **4 switchable weapons**, **incremental shop scaling**, and **post-run telemetry**.

## Product & Design Documentation

- **[Game Design & Balance Document (GDD)](docs/GDD.md)** — Core loop, weapon DPS & TTK math, Sector 01–05 economy curve, shop/level formulas, and mobile hybrid-casual teardown.
- **[Balance Sheet (CSV)](docs/balance_sheet.csv)** — Ready to import into Google Sheets / Excel for economy & DPS tuning.

## Key Features

- **2D Blocky Humanoid Visuals:** Animated Minecraft-style blocky survivor and zombie/mutant enemies with walk cycles and weapon models.
- **Two Game Modes:**
  - **Tournament (Sectors 01–05):** 5 escalating sectors (*Perimeter Breach* → *Command Deck*) with a victory screen on Sector 05 completion.
  - **Endless Survival:** Infinite scaling waves with best-wave tracking.
- **Level-Up & Incremental Shop:** Killing hostiles grants XP (`+15 Max HP` & `+15 Max Stamina` per level) and credits (`¢`). Stat upgrades scale in both effect and cost (`baseCost × 1.45^tier`) after each purchase.
- **Weapon Arsenal & Carry-Over Stats:** Unlock and switch between **Bare Hands `[1]`**, **Service Pistol `[2]`**, **Scattergun `[3]`**, and **Pulse Rifle `[4]`** while retaining all global damage and fire-rate upgrades.
- **Post-Run Telemetry:** Displays run duration, level/kills, shot accuracy, effective DPS, damage dealt/taken, and credits earned/spent.

## Run Locally

```sh
npm install
npm run start
```

## Controls

- **WASD / Arrow Keys** — Move
- **Mouse** — Aim
- **Hold Left Click** — Fire equipped weapon (or melee when unarmed)
- **1–4 / Q / Scroll / Click HUD Card** — Switch unlocked weapons
- **Space / Shift** — Dash with brief invulnerability (`35` stamina)
- **Esc / P** — Pause
- **Enter** — Start or continue after clearing a sector
