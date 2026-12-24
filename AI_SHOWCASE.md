# AI-Powered Workflow Story: Engineering an Air-Gapped 60-FPS Esports Booth Arena with JetBrains Junie, IDE Run Profiles, and Qodana

> **Project:** [SkyPulse C9](https://mrabhigyan.github.io/skypulse-c9/) (`https://github.com/mrabhigyan/skypulse-c9`)  
> **Hackathon Track:** Category 3 — Event Mini-Games + Bonus Award: Best AI-Powered Workflow Story  
> **Author:** Abhigyan Singh (`@mrabhigyan`, Founder at [Indratos](https://indratos.com))

---

## 1. The Real Engineering Problem: Why Most Hackathon Games Fail at a Live Esports Booth

Building a mini-game that looks good on a developer's home fiber connection is easy. Deploying that same game onto **three side-by-side Cloud9 booth laptops inside a convention center** (DreamHack, VCT, LCS Fan Fest, or GDC) exposes four brutal failure modes:

1. **Dead or Saturated Venue Wi-Fi:** Cloud-backed Firebase/WebSocket leaderboards freeze mid-event, breaking the overhead booth TV scoreboard.
2. **Booth Queue Bottlenecks:** Any game requiring a 45-second tutorial or lasting 5+ minutes stalls the physical fan line.
3. **Unattended Kiosk State Drift & Memory Leaks:** When a fan walks away on the score screen or plays 250 back-to-back rounds, particle arrays, WebAudio oscillators, and stale player callsigns leak unless between-player resets are deterministic.
4. **Unfair Random Spawns:** If Fan A gets slow center spawns and Fan B gets fast edge spawns, the booth tournament feels rigged.

To solve all four systematically instead of vibe-coding a fragile prototype, we structured our entire AI-assisted build around **JetBrains Junie guidelines (`.junie/AGENTS.md` & `.junie/guidelines.md`)**, **JetBrains IDE workspace configurations (`.idea/`)**, and **JetBrains Qodana CI inspections (`qodana.yaml`)**.

---

## 2. Our JetBrains + AI Workflow Pipeline

```mermaid
flowchart TD
  A["1. Codify Invariants in .junie/AGENTS.md & guidelines.md\n(Deterministic PRNG, dt <= 0.05s clamp, zero-Wi-Fi sync, IP rules)"] --> B["2. Generate Pure Headless Engine First\n(src/engine/prng.js, arena.js, telemetry.js, kiosk.js)"]
  B --> C["3. Verify via .idea Run Configurations\n(Node_Engine_Tests.xml: 250-session reset & seeded determinism)"]
  C --> D["4. Layer 60-FPS Vector Canvas + Procedural WebAudio\n(src/ui/renderer.js, app.js, src/audio/synth.js)"]
  D --> E["5. Multi-Station Python Audit CLI + JetBrains Qodana Gate\n(tools/booth_telemetry_validator.py + JetBrains/qodana-action)"]
```

### Step 1 — Constraint-Driven Agent Playbooks (`.junie/AGENTS.md` & `.junie/guidelines.md`)
Instead of prompting an AI agent with *"make an aim trainer game,"* we first authored [`.junie/AGENTS.md`](./.junie/AGENTS.md) and [`.junie/guidelines.md`](./.junie/guidelines.md) — the native project specification discovered automatically by **JetBrains Junie**.

Those guidelines locked four non-negotiable architectural constraints before a single UI pixel was drawn:
- **Zero DOM imports inside `src/engine/*.js`** so every frame of physics, hitscan collision, EMP Sky-Dash invulnerability, and `SkyRating` biomechanics math runs headlessly under `node --test`.
- **Seeded `Mulberry32` + `FNV-1a` PRNG (`src/engine/prng.js`)** tied to a Booth Staff Tournament Seed (`C9-BOOTH-YYYYMMDD`), guaranteeing identical target trajectories across every challenger.
- **Hard delta-time clamping (`dt <= 0.05s`) and particle ring-buffer capping (`<= 220` sparks)** so switching browser tabs or running 8 hours straight on a booth laptop never causes physics tunneling or frame drops.
- **100% procedural vector geometry and WebAudio synthesis**, guaranteeing zero Riot Games IP overlap and zero third-party audio copyright issues.

### Step 2 — Catching Three Subtle Gameplay & Biomechanics Bugs Through Deterministic Simulation
Running our `.idea/runConfigurations/Node_Engine_Tests.xml` suite and headless 60-FPS simulations against `src/engine/arena.js` immediately exposed three subtle edge cases that naive prototypes miss:

1. **Inter-Target Flick Latency vs. Multi-Target Queue Age:**  
   When 4 targets exist simultaneously on screen, measuring reaction time as `hitTime - target.spawnedAt` falsely reports `~1,000 ms` latency for targets 3 and 4 simply because they waited on screen while the player cleared targets 1 and 2 in `185 ms` each.  
   - *Fix in `SkyPulseArena`:* Measured true esports **Inter-Target Flick Latency** from `Math.max(target.spawnedAtSec, this.lastEngageSec)`, yielding accurate `175–280 ms` pro Time-to-Damage readings even during dense multi-target waves.

2. **Boss Hull Occluding Orbiting `0-Day Glitch` Diamonds:**  
   In Phase 3 (*Clutch Overtime*), three golden `0-Day Glitch` nodes orbit the central `STRATOS NEXUS` boss. When an orbiting node passed over the boss's outer `54px` hull radius, naive front-to-back distance sorting occasionally awarded a boss chip-hit instead of squashing the `0-Day Glitch` node.  
   - *Fix in `SkyPulseArena.fireShot`:* Prioritized non-boss orbital nodes whenever hitscan rays intersect both radii simultaneously, making Phase 3 bug-squashing feel razor-sharp.

3. **Punishing Casual Booth Fans on EMP Shockwaves:**  
   Early rules ended the round or wiped 100% of combo on an EMP ring graze. For a casual fan stepping up to a Cloud9 booth with zero tutorial, abrupt game-overs kill excitement.  
   - *Fix in `SkyPulseArena.#updateShockwaves`:* Converted un-dashed EMP contact into a non-lethal **EMP Shield Graze** (halving current combo with an on-screen `RIGHT-CLICK TO DASH` micro-hint) while rewarding active `Sky-Dash` phase blinks (`0.48s` i-frames) with `+160 x Multiplier` bonus points and electric cyan afterimages.

### Step 3 — Solving the Dual-Monitor & Multi-Laptop Convention Booth Problem
The official Category 3 brief highlighted that displaying a live high-score list on a second booth monitor **without Wi-Fi** is a *"massive plus."*

Using AI-assisted rapid prototyping guided by our `.junie` spec, we engineered a **two-tier offline sync architecture**:
1. **Real-Time Dual-Monitor Spectator Broadcast (`src/engine/kiosk.js` + `?mode=spectator`):**  
   The Kiosk Player Station streams `15 Hz` live match snapshots (player callsign, score, combo, phase, live target coordinates, and cursor reticle) over the browser's zero-network `BroadcastChannel('skypulse_c9_live_booth')` bus. Opening `?mode=spectator` on an overhead 65" booth TV renders a live esports broadcast dashboard and Top-10 Podium with **zero internet connection**.
2. **Multi-Laptop Day-End Merger (`tools/booth_telemetry_validator.py` + JetBrains Qodana):**  
   When Cloud9 runs multiple air-gapped kiosk laptops side-by-side, booth staff export each station's JSON backup and run `tools/booth_telemetry_validator.py`. It screens out `< 90 ms` hardware-macro outliers, enforces tournament seed locks, and outputs a unified Markdown Podium Report.

### Step 4 — Enforcing Code Quality with JetBrains Qodana in CI
We configured [`qodana.yaml`](./qodana.yaml) and [`.github/workflows/qodana_code_quality.yml`](./.github/workflows/qodana_code_quality.yml) using official **`JetBrains/qodana-action`** (`jetbrains/qodana-python-community`) with `critical: 0` and `high: 0` failure thresholds alongside `.idea/inspectionProfiles/Project_Default.xml`. Every push runs both our deterministic Node + Python test suites and JetBrains Qodana static analysis automatically.

---

## 3. Measurable Outcomes

| Engineering Metric | Result in `SkyPulse C9` |
| :--- | :--- |
| **External Runtime Dependencies** | **`0`** (100% self-contained ES2023 + offline PWA Service Worker) |
| **Automated Test Suite Speed** | **`~110 ms`** for all Node physics, BroadcastChannel, 250-reset endurance, & Python audit tests |
| **Booth Throughput Capacity** | **`40–95 fans/hour/station`** across `75s Combine`, `45s Pro Clutch`, and `30s Lightning` modes |
| **Wi-Fi / Cloud Dependency** | **`Zero`** (`sw.js` + `localStorage` self-healing + `BroadcastChannel` dual-screen TV + Python USB merger) |
| **JetBrains Artifacts in Repo** | `.junie/AGENTS.md`, `.junie/guidelines.md`, `.idea/` project & Run Configurations, `qodana.yaml`, & `JetBrains/qodana-action` CI |
