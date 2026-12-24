# SkyPulse C9 — Offline-First 60-FPS Esports Event Booth Mini-Game (v2 Championship Edition)

[![CI & GitHub Pages](https://github.com/mrabhigyan/skypulse-c9/actions/workflows/ci.yml/badge.svg)](https://github.com/mrabhigyan/skypulse-c9/actions/workflows/ci.yml)
[![JetBrains Qodana](https://github.com/mrabhigyan/skypulse-c9/actions/workflows/qodana_code_quality.yml/badge.svg)](https://github.com/mrabhigyan/skypulse-c9/actions/workflows/qodana_code_quality.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-00AEEF.svg)](./LICENSE)

> **Live Playable Booth Kiosk (Zero Install, Offline PWA):** **https://mrabhigyan.github.io/skypulse-c9/**  
> **Live 2nd-Monitor Zero-Wi-Fi Spectator TV View:** **https://mrabhigyan.github.io/skypulse-c9/?mode=spectator**  
> **Official Narrated 1080p YouTube Demo (`01:05`):** **https://youtu.be/FdtxvnEGEsU**  
> **\$1,000 Bonus AI Workflow Case Study:** **[`AI_SHOWCASE.md`](./AI_SHOWCASE.md)**

**SkyPulse C9** is an offline-first, 60-FPS browser esports event booth reflex and tactical aim mini-game built for **Category 3 (Event Mini-Games)** of the **Cloud9 x JetBrains: Sky's The Limit Hackathon**.

---

## Championship Booth Capabilities

Convention-center esports booths (DreamHack, VCT, LCS Fan Fest, GDC) suffer from **long fan queues**, **dead venue Wi-Fi**, and **zero time for tutorials**. SkyPulse C9 solves every operational reality out of the box:

1. **Live `#1 Booth Champion Ghost Cursor` & Real-Time Split Pace (`src/engine/ghost.js`):**
   - Every player's cursor trajectory and score curve are recorded in `< 3.5 KB` of quantized `10 Hz` keyframes.
   - Challengers race directly against the **translucent Golden Ghost Reticle** of the current `#1 Booth Leader` with a live **`VS #1: +2,450 ▲`** split ticker on the HUD — electrifying crowds watching behind the booth station.

2. **`1v1 Friend Booth Duel` (2-Player Back-to-Back Same-Seed Showdown):**
   - Two friends waiting in line together enter `PLAYER 1` and `PLAYER 2` tags. Player 1 sets the benchmark and Ghost track; Player 2 immediately races Player 1's live Golden Ghost on the **exact same tournament seed** to crown an instant **`1v1 BOOTH DUEL CHAMPION`**.

3. **3 Selectable Difficulty Tiers + Live Adaptive `HEAT I–V` Director (`src/engine/arena.js`):**
   - **`C9 Pro Roster (Hard · 1.35x — Default)`**: Tighter `0.86x` esports hitboxes, cursor-evading **Counter-Strafe `Juker` Drones**, tightening **Violet Lock-On `Threat Snipers`**, **`1 -> 2 -> 3` Tethered Flick Chains**, **Emerald `Splitter` Prisms**, and **Armored `Stratos Nexus` Boss Shield Breaks**!
   - **`Sky Nightmare (1.85x · 3-Hit Aegis Sudden Death)`**: Surgical `0.75x` hitboxes, `1.82x` velocity, dual overlapping EMP crossfires, 4-node Omega Boss, and **true 3-Hit Sudden Death Elimination** for hardcore pros!
   - **`Varsity Booth (Standard · 1.0x)`**: Smooth entry speed that dynamically ramps up via the **Live Adaptive `HEAT I -> HEAT V: SKY INFERNO` Director** as your streak climbs.
   - **Tactical Combat Depth**: **Dynamic Recoil Bloom Crosshair** (rewards crisp tap discipline), **3-Bar `Aegis Shield`** (`+15% Flawless Aegis` bonus), and chargeable **`SKY-NOVA [Key E / Q / MMB]`** Ultimate (`0.52x` Chronos Bullet-Time + arena threat detonation) across all 3 drills (`75s Pro Combine`, `45s Tactical Cover Peek`, `30s High-APM Blitz`).

4. **100% Air-Gapped QR Take-Home Scorecard (`src/ui/qrcode.js` + `?c=<signed-token>`):**
   - Even when the booth laptop has **zero Wi-Fi**, SkyPulse C9 encodes a compact `FNV-1a`-signed scorecard URL directly into a pure-JS **ISO/IEC 18004 QR Code** on the score screen (and inside the downloadable `1200x630` PNG card).
   - Fans scan the kiosk screen with their own smartphone camera to open their verified **Cloud9 x JetBrains Combine Player Card** (`?c=...`) and 1-tap **"Challenge This Exact Seed"** link.

5. **Zero-Wi-Fi Dual-Monitor Spectator TV + 500-Session Sustained Endurance Self-Test:**
   - Offline PWA Service Worker (`sw.js`) + `localStorage` self-healing + `BroadcastChannel` streams **20 Hz live match radar, Ghost split deltas, and Top-10 Podium rankings** to a second booth TV (`?mode=spectator`) without internet.
   - Built-in **500-Player Sustained Booth Reset Stress Benchmark** (accessible in `BOOTH STAFF` and verified in CI) proves `0` leaked entities across 500 consecutive player sessions in `< 25 ms`.
   - Multi-laptop day-end JSON merger & `< 90 ms` macro anti-cheat CLI (`tools/booth_telemetry_validator.py`).

6. **Universal Booth Hardware & Accessibility Support:**
   - Works seamlessly with **Mouse + Keyboard**, **Touchscreen Kiosks** (on-screen `SKY-DASH` button), and **Xbox / DualSense Esports Controllers** (HTML5 Gamepad API + dual-rumble haptics).
   - 1-click **Okabe-Ito Color-Vision-Deficiency (`CVD PALETTE`)** high-contrast mode + shape-coded geometric targets + spatial stereo-panned procedural WebAudio synthesizer (`StereoPannerNode`).

---

## Architecture

```mermaid
flowchart LR
  subgraph Kiosk["Kiosk Player Station (index.html)"]
    UI["60-FPS Vector Canvas, Ghost HUD & CVD Palette\n(src/ui/renderer.js, app.js)"]
    ENG["Deterministic Multi-Drill Arena + Cover Physics\n(src/engine/arena.js, ghost.js, prng.js)"]
    QR["Pure-JS ISO 18004 QR & Signed Card Codec\n(src/ui/qrcode.js -> ?c=token)"]
    SYN["Spatial Stereo WebAudio Synth\n(src/audio/synth.js)"]
  end

  subgraph Offline["Zero-Wi-Fi Booth Persistence"]
    SW["PWA Service Worker\n(sw.js)"]
    LS["Validated Local Store + #1 Ghost Vault\n(src/engine/kiosk.js)"]
    BC["BroadcastChannel Bus\n(skypulse_c9_live_booth)"]
  end

  subgraph BigTV["Overhead Booth TV (?mode=spectator)"]
    SPEC["Live 20Hz Match Radar, Ghost Delta &\nTop-10 Podium Broadcast"]
  end

  subgraph Ops["Multi-Laptop Booth Staff CLI"]
    PY["Python Podium Merger & Macro Anti-Cheat\n(tools/booth_telemetry_validator.py)"]
  end

  UI --> ENG --> QR
  ENG --> SYN
  ENG --> LS --> BC --> SPEC
  SW --> UI
  LS -->|Export JSON| PY
```

---

## JetBrains Tooling Integration

- **JetBrains Junie CLI (`v4327.12`) & Project Guidelines ([`.junie/AGENTS.md`](./.junie/AGENTS.md), [`.junie/guidelines.md`](./.junie/guidelines.md)):** Codifies deterministic PRNG seed fairness, headless engine purity, 500-session zero-leak reset guarantees, pure-JS QR air-gapped handoff, and Riot/Cloud9 IP compliance.
- **JetBrains IDE Workspace & Run Configurations ([`.idea/`](./.idea), [`jsconfig.json`](./jsconfig.json)):** WebStorm / IntelliJ IDEA / PyCharm / Rider project configuration with 1-click run profiles for `Node Engine Tests`, `Booth Kiosk Server`, and `Booth Multi-Station Audit Tests`.
- **JetBrains Qodana Static Analysis ([`qodana.yaml`](./qodana.yaml), [`.github/workflows/qodana_code_quality.yml`](./.github/workflows/qodana_code_quality.yml)):** Automated `JetBrains/qodana-action` CI quality gate running on every commit with zero critical/high findings.
- **Full \$1,000 Bonus AI Workflow Case Study:** **[`AI_SHOWCASE.md`](./AI_SHOWCASE.md)**.

---

## Quick Start & Automated Verification

Zero external npm or pip dependencies (`Node.js >= 20`, optional `Python >= 3.10`):

```bash
# 1. Run all 11 deterministic physics, Ghost replay, Tactical Cover, ISO QR, and 500-reset tests
npm test

# 2. Run multi-station offline booth JSON merger & anti-cheat tests
python -m unittest discover -s tests -p "test_*.py" -v

# 3. Launch local offline-capable Booth Kiosk Server on http://127.0.0.1:4179
npm start
```

---

## Brand, Asset & Data Disclosure

- **Independent Hackathon Entry:** Created by **Abhigyan Singh ([Indratos](https://indratos.com))** for the *Cloud9 x JetBrains: Sky's The Limit Hackathon*. Not owned or officially endorsed by Cloud9, JetBrains, or Riot Games.
- **100% Original Assets & Audio:** All target geometry, HUD vector graphics, ISO QR encoder, and spatial WebAudio synthesizer (`src/audio/synth.js`) are 100% original procedural code with zero Riot Games content or third-party copyrighted material.
- **Benchmark Data Disclosure:** Pro reaction-time (`195 ms` median inter-target flick latency) and accuracy (`88%` flick / `82%` tracking) baselines in `src/engine/telemetry.js` are open-access esports biomechanics norms compiled from published HCI and FPS aim-kinematics literature.

## License

Released under the [MIT License](./LICENSE).
