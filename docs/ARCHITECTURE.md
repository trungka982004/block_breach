# BLOCKREACH v2.0 — Studio Architecture

## Overview
BLOCKREACH v2.0 is a **TypeScript monorepo** engineered with a **shared deterministic simulation core**, an **authoritative Node.js + WebSocket game server**, and a **hybrid web client** that seamlessly connects to the authoritative server for Solo & 4-Player Co-op play while automatically falling back to local 60Hz simulation when played offline (OpenGame Jam #1 compliant).

```
block_breach/
├── shared/src/         # Pure deterministic TS core (zero DOM, zero Node-only APIs)
│   ├── types.ts        # Shared entity, snapshot, event, and leaderboard interfaces
│   ├── constants.ts    # Cyberpunk weapons, sectors, pillar layouts, balance configs
│   ├── protocol.ts     # Versioned WS protocol + strict anti-cheat payload validator
│   ├── physics.ts      # Circle-AABB obstacle resolution & arena bounds
│   ├── simulation.ts   # Fixed-timestep 60Hz GameSimulation (1–4 players)
│   └── index.ts        # Clean barrel exports
├── server/src/         # Authoritative Node.js + TypeScript server
│   ├── config.ts       # Env-driven server config (PORT, tick/snapshot rates, limits)
│   ├── logger.ts       # Structured JSON logger
│   ├── storage/        # Atomic file-backed LeaderboardRepository (data/leaderboard.json)
│   ├── net/            # WebSocket server (/ws) + per-client token-bucket RateLimiter
│   ├── rooms/          # GameRoom (60Hz sim / 20Hz snapshot) & RoomManager (4-char codes)
│   └── index.ts        # HTTP API (/health, /api/leaderboard, /api/stats) + static dist/
├── client/src/         # Hybrid Web Client (Canvas2D + WebAudio + Cyberpunk HUD)
│   ├── net/            # WebSocket transport (1200ms offline fallback) & SnapshotInterpolator
│   ├── engine/         # Unified GameController, Input, WebAudio synth, Cyberpunk Renderer
│   ├── ui/             # Non-overlapping HUD, Screens (Lobby/Shop/Over), Cyberpunk CSS
│   └── main.ts         # Entry point
├── tests/              # Node built-in test runner (node:test + tsx)
├── dist/               # Static client bundle (dist/index.html)
└── server-dist/        # Compiled Node.js server output
```

## Key Architectural Pillars

### 1. Shared Deterministic Core (`shared/src/`)
- Single source of truth for all combat rules, physics, weapons, enemies, barrels, pickups, and shop upgrades.
- Runs identically on the Node.js authoritative server and in the browser during offline fallback.
- Pure fixed-timestep `step(dt)` emits `SimEvent[]` so rendering and audio stay cleanly decoupled from simulation state.

### 2. Authoritative 60Hz Server & 20Hz Snapshots (`server/src/`)
- Each `GameRoom` steps its `GameSimulation` at **60Hz** with an accumulator clamp, and broadcasts compressed `WorldSnapshot` frames + `SimEvent[]` + per-player `ackSeq` at **20Hz**.
- Clients never mutate HP, cash, ammo, or kills directly; they send `InputCommand`, `shop_buy`, and `upgrade_weapon` intents that the server validates and executes.
- Completed runs are recorded server-side into `data/leaderboard.json` via atomic temp-file + rename writes.

### 3. Protocol Validation & Anti-Cheat (`shared/src/protocol.ts`, `server/src/net/rateLimiter.ts`)
- Every incoming WebSocket frame is checked for byte size (`<= 4096`), valid JSON, protocol version (`v = 1`), finite numbers, valid enums, and clamped movement vectors (`[-1, 1]`).
- Per-connection token-bucket rate limiting protects against input flooding and DoS.

### 4. Co-op Room Codes & Guest Access
- Zero login walls or account requirements: players optionally pick a callsign and receive a session guest `playerId`.
- `RoomManager` issues unique 4-character uppercase room codes (e.g. `K7M2`) for up to 4-player Co-op, scaling enemy counts and Boss HP with squad size.

### 5. Offline Jam Fallback & Static Build
- `npm run build:client` produces a self-contained static `dist/index.html` bundle.
- On launch, `client/src/net/transport.ts` attempts to connect to `/ws` with a `1200ms` timeout. If no server is reachable, the client transparently runs `GameSimulation` locally at 60Hz with zero error popups.

### 6. v2.2–v3.0 Studio Enhancements
- **Client Prediction & Auto-Reconnect**: Local input prediction with `ackSeq` server reconciliation and automatic WebSocket reconnect/rejoin for smooth online responsiveness.
- **3 Cyber-Rigs & Co-op Field Revive**: Playable `EDGERUNNER`, `VANGUARD`, and `NETRUNNER` rigs with distinct stat profiles, plus 2.5s proximity field-revive zones for downed Co-op squadmates.
- **Public Room Browser**: `GET /api/rooms` exposes open Co-op lobbies for 1-click joining alongside 4-char private room codes.
- **Sector 10 APEX CORE & Dynamic Hazards**: Multi-phase final boss with 8-way spiral plasma volleys and pillar-occluded sweeping laser beams, plus Sector 04+ `overdrive_pad` and cycling `laser_gate` hazards.
- **Cyber-Lab Data Shards Meta-Progression**: Server-validated `MetaTalents` (`vitality`, `firepower`, `greed`, `surge`, clamped `0..5`) funded by persistent Data Shards earned each run.
- **Pluggable Storage Adapter & Adaptive BGM**: `LeaderboardRepository` supports both atomic JSON (`data/leaderboard.json`) and built-in Node 22 `node:sqlite` (`STORAGE_DRIVER=sqlite`), paired with a procedural WebAudio synthwave BGM sequencer scaling across `menu`, `combat`, `boss`, and `overdrive` intensities.
- **CI Pipeline**: `.github/workflows/ci.yml` runs `npm run typecheck`, `npm test`, and `npm run build` on Node 22 for every push and PR to `main`.

