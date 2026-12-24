# AI-Powered Workflow Story: Engineering an Air-Gapped 60-FPS Esports Booth Arena with JetBrains Junie CLI, IDE Run Profiles, and Qodana

> **Project:** [SkyPulse C9](https://mrabhigyan.github.io/skypulse-c9/) (`https://github.com/mrabhigyan/skypulse-c9`)  
> **Narrated 1080p Demo Video:** https://youtu.be/FdtxvnEGEsU  
> **Hackathon Track:** Category 3 — Event Mini-Games + Bonus Award: Best AI-Powered Workflow Story  
> **Author:** Abhigyan Singh (`@mrabhigyan`, Founder at [Indratos](https://indratos.com))

---

## 1. Designing for Physical Convention Reality, Not Demo-Day Fiber Wi-Fi

Most hackathon games assume fast home fiber, single-player laptop play, and infinite patience for instructions. Deploying an esports mini-game onto **Cloud9 x JetBrains convention booths** (DreamHack, VCT, LCS Fan Fest, or GDC) flips every assumption upside down:

1. **Venue Wi-Fi Is Dead or Saturated:** Cloud leaderboards and external QR image APIs fail mid-tournament, breaking both the overhead booth TV and take-home scorecards.
2. **Booth Queues Demand `< 90s` Rounds & Zero Tutorial:** Fans stepping up in line must grasp the mechanics within 2 seconds.
3. **8-Hour Sustained Kiosk Operation:** If a game leaks particle buffers, audio nodes, or stale player state across 500 consecutive visitors, the station stutters or crashes by afternoon.
4. **Crowd Spectacle Matters:** Watching a solo player shoot static circles is quiet; watching two friends race a **live `#1 Champion Golden Ghost Cursor`** with a ticking `+2,450 ▲` split bar makes a booth crowd erupt.

To engineer all four systematically with **zero external runtime dependencies**, we structured our build around **JetBrains Junie CLI (`v4327.12`)** project guidelines ([`.junie/AGENTS.md`](./.junie/AGENTS.md) & [`.junie/guidelines.md`](./.junie/guidelines.md)), **JetBrains IDE workspace profiles ([`.idea/`](./.idea))**, and **JetBrains Qodana CI static analysis ([`qodana.yaml`](./qodana.yaml))**.

---

## 2. Our JetBrains + AI Engineering Workflow

```mermaid
flowchart TD
  A["1. Codify Invariants in .junie/AGENTS.md & guidelines.md\n(Deterministic PRNG, 500-reset zero-leak rule, air-gapped sync, IP compliance)"] --> B["2. Build Pure DOM-Free Simulation Core\n(src/engine/prng.js, arena.js, ghost.js, telemetry.js, kiosk.js)"]
  B --> C["3. Verify via .idea Run Configurations\n(Node_Engine_Tests.xml: 11 headless physics, Ghost, Cover & QR tests)"]
  C --> D["4. Layer 60-FPS Vector Canvas, Air-Gapped ISO QR & Stereo WebAudio\n(src/ui/renderer.js, qrcode.js, app.js, src/audio/synth.js)"]
  D --> E["5. Multi-Station Python Audit CLI + JetBrains Qodana Gate\n(tools/booth_telemetry_validator.py + JetBrains/qodana-action)"]
```

### Breakthrough #1 — Constraint-First Junie Playbooks (`.junie/AGENTS.md`)
Before writing UI rendering code, we defined persistent architectural rules in [`.junie/AGENTS.md`](./.junie/AGENTS.md) and [`.junie/guidelines.md`](./.junie/guidelines.md) for **JetBrains Junie**:
- **Strict Engine/DOM Separation:** `src/engine/*.js` imports zero browser globals, enabling deterministic Node simulation of full 75-second matches and 500-player kiosk resets in milliseconds.
- **Same-Seed Tournament Fairness (`src/engine/prng.js`):** Every target trajectory derives from `FNV-1a + Mulberry32` seeded by the Booth Tournament Seed (`C9-BOOTH-YYYYMMDD`), making `1v1 Friend Booth Duels` and `#1 Ghost` races mathematically fair.
- **Hard Frame-Budget Guardrails:** Physics steps clamp `dt <= 0.05s` to eliminate tab-blur tunneling, particle pools cap at `220` items, and WebAudio routes through a master `DynamicsCompressorNode`.

### Breakthrough #2 — Three Real Bugs Caught by Headless Simulation Before Shipping UI
Iterating rapidly against `.idea/runConfigurations/Node_Engine_Tests.xml` uncovered three subtle gameplay and biomechanics defects that visual playtesting alone misses:

1. **Inter-Target Flick Latency vs. Multi-Target Queue Age (`src/engine/arena.js`):**  
   When 4 targets coexist on screen, computing reaction latency as `hitTime - target.spawnedAt` falsely reports `~1,000 ms` on targets #3 and #4 simply because they waited on screen while the player snapped to targets #1 and #2 in `185 ms` each.  
   - *Solution:* Measured true esports **Inter-Target Flick Latency** from `Math.max(target.spawnedAtSec, target.lastUnoccludedAtSec, this.lastEngageSec)`, delivering authentic `175–280 ms` pro Time-to-Damage benchmarks even during dense waves and `tactical_45` cover peeks.

2. **Boss Hull Occluding Orbiting `0-Day Glitch` Diamonds:**  
   In Phase 3 (*Clutch Overtime*), three golden `0-Day Glitch` nodes orbit the `STRATOS NEXUS` boss. When an orbital node crossed the boss's `54 px` hull radius, naive distance sorting absorbed shots into boss armor instead of squashing the `0-Day Glitch` node.  
   - *Solution:* Prioritized non-boss orbital targets on overlapping hitscan intersections, making Overtime multi-kill `2.5x SKY-SURGE` chains feel razor-sharp.

3. **Wall-Shot Combo Punishment in Tactical Cover Drills (`tactical_45`):**  
   In our FPS angle-holding drill, targets strafe behind `A-PILLAR` and `B-BUNKER` barriers. Treating barrier grazes as missed shots unfairly wiped player combos.  
   - *Solution:* Added geometric barrier occlusion (`isPointOccludedByWalls`) that absorbs cover impacts cleanly while rewarding shots landed within `480 ms` of cover emergence with a **`1.35x PEEK SNAP`** bonus.

### Breakthrough #3 — Air-Gapped QR Phone Handoff & Zero-Wi-Fi Dual-Monitor Broadcast
How does a fan walk away from an **air-gapped convention laptop (zero Wi-Fi)** with a verified digital scorecard on their smartphone?
- Calling an external QR API fails offline, and bundling a massive third-party library bloats the offline PWA cache.
- Guided by our zero-dependency `.junie` specification, we implemented a self-contained **ISO/IEC 18004 Reed-Solomon (`GF(256)` `0x11D`) Byte-Mode QR Matrix Encoder** and **`FNV-1a` Tamper-Evident Card Token Codec** in [`src/ui/qrcode.js`](./src/ui/qrcode.js).
- The kiosk renders a crisp `37x37` (Version 5-L) QR code locally offline; when scanned by the fan's 5G phone, `https://mrabhigyan.github.io/skypulse-c9/?c=<token>` verifies the cryptographic signature, renders their 5-Axis Skill Radar, and offers a 1-tap **"Challenge This Exact Seed"** link.
- Simultaneously, [`src/engine/kiosk.js`](./src/engine/kiosk.js) broadcasts `15–20 Hz` live match radar, `#1 Ghost` split deltas, and `1v1 Duel` results to an overhead booth TV (`?mode=spectator`) over the browser's zero-network `BroadcastChannel` bus, while [`tools/booth_telemetry_validator.py`](./tools/booth_telemetry_validator.py) merges end-of-day JSON exports across multiple air-gapped booth laptops.

### Breakthrough #4 — Automated Quality Gates with JetBrains Qodana
Every commit runs both `.github/workflows/ci.yml` (11 deterministic Node engine/Ghost/Cover/QR/500-reset tests + Python multi-station anti-cheat tests) and `.github/workflows/qodana_code_quality.yml` powered by official **`JetBrains/qodana-action`** with zero critical or high severity findings permitted.

---

## 3. Verified Engineering Results

| Metric | Verified Result in `SkyPulse C9` |
| :--- | :--- |
| **Runtime Dependencies** | **`0`** (100% self-contained ES2023 + offline PWA Service Worker) |
| **Sustained Booth Endurance Benchmark** | **`500` consecutive player resets in `< 25 ms`** (`0` leaked entities) |
| **Automated Test Coverage** | **`15/15` passing** (Node physics, 3 Difficulty Tiers, Adaptive Heat I–V, Jukers/Snipers/1-2-3 Chains, Boss Armor Break, Ghost, Cover Peek, ISO QR, & Python merger) |
| **Offline / Air-Gapped Capabilities** | Offline PWA + `BroadcastChannel` 2nd-Monitor TV + Pure-JS ISO QR Phone Scorecard + Python USB Podium Merger |
| **Accessibility & Input Support** | Mouse/KB + Touchscreen Dash Pad + HTML5 Gamepad Haptics + Okabe-Ito `CVD` High-Contrast Palette + Spatial Stereo WebAudio |
| **JetBrains Tooling in Workflow & Repo** | `JetBrains Junie CLI v4327.12`, `.junie/AGENTS.md` & `guidelines.md`, `.idea/` IDE Run Profiles, `qodana.yaml`, & `JetBrains/qodana-action` CI |
