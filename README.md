# SkyPulse C9 — Offline-First 60-FPS Esports Event Booth Mini-Game

[![CI & GitHub Pages](https://github.com/mrabhigyan/skypulse-c9/actions/workflows/ci.yml/badge.svg)](https://github.com/mrabhigyan/skypulse-c9/actions/workflows/ci.yml)
[![JetBrains Qodana](https://github.com/mrabhigyan/skypulse-c9/actions/workflows/qodana_code_quality.yml/badge.svg)](https://github.com/mrabhigyan/skypulse-c9/actions/workflows/qodana_code_quality.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-00AEEF.svg)](./LICENSE)

> **Live Playable Booth Kiosk (Zero Install):** **https://mrabhigyan.github.io/skypulse-c9/**  
> **Live 2nd-Monitor Spectator TV View:** **https://mrabhigyan.github.io/skypulse-c9/?mode=spectator**  
> **\$1,000 Bonus AI Workflow Case Study:** **[`AI_SHOWCASE.md`](./AI_SHOWCASE.md)**

**SkyPulse C9** is an offline-first, 60-FPS browser esports event booth reflex and tactical aim mini-game built for **Category 3 (Event Mini-Games)** of the **Cloud9 x JetBrains: Sky's The Limit Hackathon**.

---

## Why SkyPulse C9 Is Built for Real Cloud9 x JetBrains Event Booths

Convention-center esports booths (DreamHack, VCT, LCS Fan Fest, GDC) face three operational realities: **long fan queues**, **congested or dead venue Wi-Fi**, and **zero time for tutorials**. SkyPulse C9 solves all three:

1. **Fast Queue Throughput (Under 90 Seconds per Fan, 3 Tailored Queue Modes):**
   - **`75s Booth Combine (3 Phases)`** (`~40 fans/hour/station`):
     - *Phase 1 (`0–25s` — Sky Flick & Micro-Adjust)*: Snap to Cloud9 Sky-Blue drones, hit `2x` inner bullseye cores, and hold fire on shape-coded crimson hazard decoys.
     - *Phase 2 (`25–50s` — Strafe Track & EMP Dodge)*: Lock a continuous tracking beam onto evasive armored strafe shields while `Right-Click` / `Spacebar` **Sky-Dashing** through expanding amber EMP shock-rings.
     - *Phase 3 (`50–75s` — Clutch Overtime: Stratos Boss & 0-Day Glitch Frenzy)*: Squash orbiting JetBrains-inspired **`0-Day Glitch` Bug Diamonds** and shatter the **Stratos Nexus Core**; chaining 3 rapid clears within `0.95s` activates **`2.5x SKY-SURGE OVERDRIVE`**.
   - **`45s Pro Clutch Blitz (Hard)`** (`~65 fans/hour/station`): Express high-intensity challenge for experienced esports fans.
   - **`30s Lightning Line-Mover`** (`~95 fans/hour/station`): Peak convention rush-hour queue mode.

2. **100% Zero-Wi-Fi Offline Operation + Dual-Monitor Live Spectator TV (`BroadcastChannel`):**
   - Caches the entire application locally via `sw.js` (Offline PWA Service Worker) and persists Top-25 rankings + daily booth counters in `localStorage` with automatic corrupt-storage self-healing.
   - Clicking **`2ND-MONITOR TV`** opens `?mode=spectator` for an overhead 65" booth display. It streams **live 15–20 Hz match telemetry, mini-arena radar, combo multipliers, and Top-10 podium updates** directly across screens over the browser's local `BroadcastChannel` API — **zero internet or external WebSocket server required**.

3. **Bulletproof Kiosk Reset & Multi-Station Day-End Podium Merger:**
   - **Autonomous AI Attract Loop** plays live on screen whenever the station is idle.
   - **1-Key Clean Between-Player Reset (`SPACE`)** + **35-second auto-idle self-reset** ensures unattended stations automatically recover for the next fan in line with zero memory leaks (verified across 250 consecutive simulated sessions in CI).
   - **Multi-Station Offline Audit CLI (`tools/booth_telemetry_validator.py`)**: Merges exported JSON score snapshots across multiple air-gapped booth laptops, filters `< 90 ms` hardware-macro anomalies, verifies locked tournament seeds, and generates a Day-End Markdown Podium Report.

4. **Pro Esports Biomechanics Scorecard & Offline PNG Player Card:**
   - Benchmarks every fan's **Median Time-to-Damage (`ms`)**, **Flick Accuracy (`%`)**, **Strafe-Tracking Lock (`%`)**, **EMP Dodge Rate**, and **Clutch Composure** on a **5-Axis Skill Radar** against open-access Tier-1 esports combine baselines (`195 ms` pro reaction norm, `88%` flick precision), awarding a **`SkyRating (SR)`** tier (`C9 CHAMPIONSHIP ROSTER` -> `CHALLENGER` -> `ACADEMY` -> `VARSITY` -> `ROOKIE`) and a 1-click offline **PNG Scorecard download**.

---

## Architecture

```mermaid
flowchart LR
  subgraph Kiosk["Kiosk Player Station (index.html)"]
    UI["60-FPS Vector Canvas & HUD\n(src/ui/renderer.js, app.js)"]
    ENG["Deterministic 120Hz Arena Engine\n(src/engine/arena.js, prng.js)"]
    TEL["5-Axis Esports Biomechanics\n(src/engine/telemetry.js)"]
    SYN["Procedural WebAudio Synth\n(src/audio/synth.js)"]
  end

  subgraph Offline["Zero-Wi-Fi Booth Persistence"]
    SW["PWA Service Worker\n(sw.js)"]
    LS["Validated Local Store\n(src/engine/kiosk.js)"]
    BC["BroadcastChannel Bus\n(skypulse_c9_live_booth)"]
  end

  subgraph BigTV["Overhead Booth TV (?mode=spectator)"]
    SPEC["Live 20Hz Match Radar &\nTop-10 Podium Broadcast"]
  end

  subgraph Ops["Multi-Laptop Booth Staff CLI"]
    PY["Python Podium Merger & Anti-Cheat\n(tools/booth_telemetry_validator.py)"]
  end

  UI --> ENG --> TEL
  ENG --> SYN
  ENG --> LS --> BC --> SPEC
  SW --> UI
  LS -->|Export JSON| PY
```

---

## JetBrains Tooling Integration

SkyPulse C9 is engineered and verified with **JetBrains developer and AI workflow tooling** (committed directly in this repository):

- **JetBrains Junie Agent Playbook & Guidelines ([`.junie/AGENTS.md`](./.junie/AGENTS.md), [`.junie/guidelines.md`](./.junie/guidelines.md)):** Codifies deterministic PRNG seed invariants, `dt <= 0.05s` physics clamping, zero-allocation particle caps (`<= 220`), 250-session between-player reset guarantees, and strict Riot/Cloud9 IP compliance rules.
- **JetBrains IDE Workspace & Run Configurations ([`.idea/`](./.idea)):** Ready-to-run WebStorm / IntelliJ IDEA / PyCharm / Rider project configuration including 1-click run profiles for `Node Engine Tests`, `Booth Kiosk Server`, and `Booth Multi-Station Audit Tests`, plus JavaScript/ES6 static inspection profiles.
- **JetBrains Qodana Static Analysis ([`qodana.yaml`](./qodana.yaml), [`.github/workflows/qodana_code_quality.yml`](./.github/workflows/qodana_code_quality.yml)):** Runs official `JetBrains/qodana-action` (`jetbrains/qodana-python-community`) automatically on every push and pull request with a zero-critical / zero-high defect gate.
- **Full AI-Powered Workflow Case Study:** Read **[`AI_SHOWCASE.md`](./AI_SHOWCASE.md)** for the complete architectural breakdown submitted for the *Best AI-Powered Workflow Story* bonus category.

---

## Quick Start & Automated Verification (Windows / macOS / Linux)

Zero external npm or pip packages are required (`Node.js >= 20`, optional `Python >= 3.10` for multi-station audit tool):

```bash
# 1. Run deterministic physics, biomechanics telemetry, and 250-session kiosk reset tests
npm test

# 2. Run multi-station offline booth JSON validator & anti-cheat tests
python -m unittest discover -s tests -p "test_*.py" -v

# 3. Start local offline-capable Booth Kiosk Server on http://127.0.0.1:4179
npm start
```

- **Player Kiosk Station:** `http://127.0.0.1:4179/`
- **2nd-Monitor Spectator TV:** `http://127.0.0.1:4179/?mode=spectator`

---

## Brand, Asset & Data Disclosure

- **Independent Hackathon Entry:** Created by **Abhigyan Singh ([Indratos](https://indratos.com))** for the *Cloud9 x JetBrains: Sky's The Limit Hackathon*. Not owned or officially endorsed by Cloud9, JetBrains, or Riot Games.
- **100% Original Assets & Audio:** All target geometry, HUD vector graphics, and WebAudio synthesizer sound effects (`src/audio/synth.js`) are 100% original procedural code with zero Riot Games assets, character names, or third-party copyrighted material.
- **Benchmark Data Disclosure:** Pro reaction-time (`195 ms` median Time-to-Damage) and accuracy (`88%` flick / `82%` tracking) reference lines in `src/engine/telemetry.js` are synthetic open-access esports biomechanics norms compiled from published peer-reviewed human-computer interaction and FPS aim-kinematics literature.

## License

Released under the [MIT License](./LICENSE).
