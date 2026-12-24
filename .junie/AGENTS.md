# SkyPulse C9 — JetBrains Junie Agent Architecture & Engineering Playbook

## Project Mission
`SkyPulse C9` is an offline-first, 60-FPS browser esports event booth mini-game built for **Category 3 (Event Mini-Games)** of the **Cloud9 x JetBrains: Sky's The Limit Hackathon**.

## Architectural Invariants Enforced by Junie & Qodana
1. **Deterministic Fixed-Timestep Simulation (`src/engine/`)**:
   - All physics, target spawning, hitscan raycasts, EMP shockwave collisions, and scoring live in pure, DOM-free ES modules (`src/engine/*.js`) so `npm test` (`node --test`) deterministically verifies every game phase without a browser.
   - Use `createSeededRng(seedString)` (`Mulberry32` + `FNV-1a` seed hash) for all target trajectories. Given identical seed + inputs, two booth stations MUST produce identical target sequences.
2. **Booth Line Throughput & Clean Between-Player Reset**:
   - Sessions must complete in `75s` (Standard Booth Combine) or `30s` (Lightning Queue-Mover) with zero tutorial required.
   - `KioskSessionManager.resetForNextPlayer()` and `runSustainedBoothEnduranceBenchmark(500)` must clear all transient entity arrays, particles, impact rings, active shockwaves, combo state, and per-player Ghost/telemetry buffers with zero memory leak across 500+ consecutive convention-booth sessions.
   - Results screens render a pure-JS offline ISO/IEC 18004 QR code (`src/ui/qrcode.js` -> `?c=<signed-token>`) for air-gapped phone scorecard handoff and automatically return to `ATTRACT` mode after `38s` of inactivity so unattended booth stations self-heal.
3. **Zero-Wi-Fi Offline Operation & Dual-Monitor Spectator Broadcast**:
   - Persist leaderboard, daily booth counters, and tournament seeds locally in `localStorage` (`skypulse_c9_booth_store_v1`) with schema validation and corrupt-payload recovery.
   - Sync live match state (`20 Hz` throttled snapshots) and leaderboard updates to a second booth monitor (`?mode=spectator`) via `BroadcastChannel('skypulse_c9_live_booth')` and `storage` events — requiring zero internet or external WebSocket servers.
4. **Strict Brand, IP & Audio Compliance**:
   - Use 100% original procedural vector graphics and WebAudio synthesis (`src/audio/synth.js`).
   - Never include Riot Games characters, ability icons, map names, or copyrighted audio/assets.
   - Always render the independent hackathon entry disclaimer in both Kiosk and Spectator views.

## Verification Commands
- Run deterministic engine, telemetry, and kiosk persistence tests:
  ```bash
  npm test
  ```
- Launch local offline-capable booth kiosk server:
  ```bash
  npm start
  ```
