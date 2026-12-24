/**
 * SkyPulse C9 — Deterministic Multi-Drill Esports Booth Arena Engine (v2 Championship Edition)
 *
 * Pure ES module (zero DOM dependencies) running in a 1280x720 virtual arena:
 * - 3 Distinct Esports Drills:
 *     1. `combine_75`  — 75s Cloud9 Pro Combine (Flick -> Strafe Track & EMP -> Stratos Boss Overtime)
 *     2. `tactical_45` — 45s Tactical Cover Peek & Angle-Clear (Geometric Cover Walls + Peek-Snap 1.4x Crits)
 *     3. `apm_30`      — 30s High-APM Orb-Kite & Dodge Blitz (Fast spawns, 1.15s Sky-Dash, live APM meter)
 * - Live Ghost Replay Recording & Real-Time Split-Pace Comparison (`GhostRecorder` + `sampleGhostAtTime`)
 * - Sub-stepped hitscan raycasts, tactical cover occlusion, EMP Sky-Dash i-frames, and 2.5x Sky-Surge Overdrive.
 */

import { createSeededRng, getDailyBoothSeed } from './prng.js';
import { evaluateMatchTelemetry } from './telemetry.js';
import { GhostRecorder, sampleGhostAtTime } from './ghost.js';

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;

export const GAME_MODES = Object.freeze({
  combine_75: {
    id: 'combine_75',
    label: '75s Cloud9 Pro Combine',
    shortTag: '3-PHASE COMBINE',
    durationSec: 75,
    phaseEnds: [25, 50, 75],
    dashCooldownSec: 1.60,
    hasCoverWalls: false
  },
  tactical_45: {
    id: 'tactical_45',
    label: '45s Tactical Cover Peek Drill',
    shortTag: 'FPS PEEK & ANGLES',
    durationSec: 45,
    phaseEnds: [15, 30, 45],
    dashCooldownSec: 1.45,
    hasCoverWalls: true
  },
  apm_30: {
    id: 'apm_30',
    label: '30s High-APM Orb-Kite Blitz',
    shortTag: 'MOBA APM BLITZ',
    durationSec: 30,
    phaseEnds: [10, 20, 30],
    dashCooldownSec: 1.10,
    hasCoverWalls: false
  }
});

// Backwards-compatible aliases (`clutch_45` -> `tactical_45`, `lightning_30` -> `apm_30`)
const MODE_ALIASES = Object.freeze({
  clutch_45: 'tactical_45',
  lightning_30: 'apm_30'
});

export const PHASES = Object.freeze([
  {
    index: 1,
    id: 'SKY_FLICK',
    title: 'PHASE 1 · SKY FLICK & MICRO-ADJUST',
    subtitle: 'Snap to Sky Orbs · Inner ring = 2x Bullseye Crit · Hold fire on Crimson Decoys',
    accent: '#00AEEF'
  },
  {
    index: 2,
    id: 'STRAFE_TRACK',
    title: 'PHASE 2 · STRAFE TRACK & EMP DODGE',
    subtitle: 'Lock beam on Armored Strafe Shields · Right-Click / SPACE / LT to Sky-Dash EMP rings',
    accent: '#38BDF8'
  },
  {
    index: 3,
    id: 'CLUTCH_OVERTIME',
    title: 'PHASE 3 · CLUTCH OVERTIME: 0-DAY GLITCH BOSS',
    subtitle: 'Squash Orbiting 0-Day Glitch Nodes & Stratos Core · 3 rapid clears = 2.5x SKY-SURGE!',
    accent: '#FF318C'
  }
]);

const TACTICAL_COVER_WALLS = Object.freeze([
  { id: 'wall-left', x: 355, y: 275, w: 78, h: 225, label: 'A-PILLAR' },
  { id: 'wall-right', x: 847, y: 255, w: 78, h: 235, label: 'B-BUNKER' }
]);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function isPointOccludedByWalls(x, y, walls) {
  for (const w of walls) {
    if (x >= w.x && x <= w.x + w.w && y >= w.y && y <= w.y + w.h) {
      return w;
    }
  }
  return null;
}

export class SkyPulseArena {
  constructor(options = {}) {
    this.activeGhost = null;
    this.configure(options);
  }

  configure(options = {}) {
    const requested = MODE_ALIASES[options.mode] || options.mode;
    const modeKey = GAME_MODES[requested] ? requested : 'combine_75';
    this.mode = GAME_MODES[modeKey];
    this.seed = String(options.seed || getDailyBoothSeed()).trim().toUpperCase();
    this.callsign = String(options.callsign || 'C9FAN').trim().toUpperCase().slice(0, 12) || 'C9FAN';
    this.attractMode = Boolean(options.attractMode);
    if (options.ghost !== undefined) {
      this.activeGhost = options.ghost;
    }
    this.reset();
  }

  setGhost(ghostData) {
    this.activeGhost = ghostData || null;
  }

  /**
   * Clean between-player state reset required for sustained convention-booth reliability.
   */
  reset() {
    this.rng = createSeededRng(`${this.seed}:${this.mode.id}`);
    this.nextEntityId = 1;
    this.elapsedSec = 0;
    this.remainingSec = this.mode.durationSec;
    this.phaseIndex = 1;
    this.finished = false;

    this.coverWalls = this.mode.hasCoverWalls
      ? TACTICAL_COVER_WALLS.map((w) => ({ ...w }))
      : [];

    this.cursor = {
      x: ARENA_WIDTH / 2,
      y: ARENA_HEIGHT / 2,
      isFiring: false,
      dashCooldownSec: 0,
      dashActiveSec: 0,
      dashTrail: []
    };

    this.targets = [];
    this.shockwaves = [];
    this.impactRings = [];
    this.floatingTexts = [];
    this.particles = [];
    this.events = [];

    this.score = 0;
    this.combo = 0;
    this.peakCombo = 0;
    this.multiplier = 1;
    this.skySurgeRemainingSec = 0;
    this.hitFlashAlpha = 0;
    this.recentKillTimestamps = [];
    this.lastEngageSec = 0;
    this.screenShake = 0;
    this.bossSpawned = false;

    this.spawnTimerSec = 0.14;
    this.shockwaveTimerSec = this.mode.id === 'apm_30' ? 2.1 : 3.2;

    this.stats = {
      shotsFired: 0,
      shotsHit: 0,
      bullseyes: 0,
      peekSnaps: 0,
      coverBlocks: 0,
      decoysHit: 0,
      targetsCleared: 0,
      totalActions: 0,
      trackingTicksPossible: 0,
      trackingTicksLocked: 0,
      shockwavesFaced: 0,
      shockwavesDodged: 0,
      skySurgesTriggered: 0,
      glitchNodesSquashed: 0,
      bossesCleared: 0,
      reactionSamplesMs: []
    };

    this.ghostRecorder = new GhostRecorder({
      callsign: this.callsign,
      modeId: this.mode.id,
      seed: this.seed
    });

    this.botState = {
      targetId: null,
      fireCooldownSec: 0.18
    };

    this.#spawnWaveTargets(this.mode.id === 'apm_30' ? 4 : 3);
    this.ghostRecorder.sample(0, this.cursor.x, this.cursor.y, 0);
  }

  getCurrentPhase() {
    if (this.mode.id === 'tactical_45' && this.phaseIndex === 1) {
      return {
        index: 1,
        id: 'TACTICAL_PEEK',
        title: 'TACTICAL DRILL · COVER PEEK & ANGLE-CLEAR',
        subtitle: 'Hold angles on A-PILLAR & B-BUNKER · Hit targets emerging from cover for 1.4x PEEK SNAP!',
        accent: '#00AEEF'
      };
    }
    if (this.mode.id === 'apm_30' && this.phaseIndex <= 2) {
      return {
        index: this.phaseIndex,
        id: 'APM_BLITZ',
        title: `HIGH-APM ORB-KITE BLITZ · WAVE ${this.phaseIndex}/3`,
        subtitle: 'Fast dual-cluster orb kiting + 1.1s rapid Sky-Dash cooldown · Maximize APM & Accuracy!',
        accent: '#38BDF8'
      };
    }
    return PHASES[this.phaseIndex - 1] || PHASES[0];
  }

  getMultiplier() {
    const comboMult = 1 + Math.min(4, Math.floor(this.combo / 4)) * 0.25;
    const surgeMult = this.skySurgeRemainingSec > 0 ? 2.5 : 1.0;
    return Number((comboMult * surgeMult).toFixed(2));
  }

  getLiveGhostComparison() {
    if (!this.activeGhost) return null;
    const sample = sampleGhostAtTime(this.activeGhost, this.elapsedSec);
    if (!sample) return null;
    return {
      ...sample,
      deltaScore: this.score - sample.score
    };
  }

  setCursor(x, y) {
    this.cursor.x = clamp(Number(x) || 0, 24, ARENA_WIDTH - 24);
    this.cursor.y = clamp(Number(y) || 0, 24, ARENA_HEIGHT - 24);
  }

  setFiring(isFiring) {
    this.cursor.isFiring = Boolean(isFiring);
  }

  /**
   * Triggers Sky-Dash phase-invulnerability blink (Right-Click, Spacebar, Touch Button, or Gamepad LB/B).
   */
  triggerDash(targetX = this.cursor.x, targetY = this.cursor.y) {
    if (this.finished || this.cursor.dashCooldownSec > 0) return false;

    this.stats.totalActions += 1;
    const prevX = this.cursor.x;
    const prevY = this.cursor.y;
    const dx = targetX - prevX;
    const dy = targetY - prevY;
    const len = Math.hypot(dx, dy);

    if (len > 12) {
      const step = Math.min(180, len);
      this.setCursor(prevX + (dx / len) * step, prevY + (dy / len) * step);
    }

    this.cursor.dashActiveSec = 0.48;
    this.cursor.dashCooldownSec = this.mode.dashCooldownSec;
    this.cursor.dashTrail.push({
      x1: prevX,
      y1: prevY,
      x2: this.cursor.x,
      y2: this.cursor.y,
      ttl: 0.36
    });
    if (this.cursor.dashTrail.length > 8) {
      this.cursor.dashTrail.shift();
    }

    this.ghostRecorder.markAction(2);
    this.#addImpactRing(this.cursor.x, this.cursor.y, '#38BDF8', 46);
    this.#emit('dash', { x: this.cursor.x, y: this.cursor.y, pan: this.#panForX(this.cursor.x) });
    this.#spawnBurst(this.cursor.x, this.cursor.y, '#00AEEF', 14);
    return true;
  }

  /**
   * Fires an instant hitscan shot at (x, y). Respects tactical cover walls when active.
   */
  fireShot(x = this.cursor.x, y = this.cursor.y) {
    if (this.finished) return { hit: false };
    this.setCursor(x, y);
    this.stats.totalActions += 1;

    // Check tactical cover barrier occlusion first (does NOT penalize combo — teaches clean angle-holding!)
    const hitWall = isPointOccludedByWalls(this.cursor.x, this.cursor.y, this.coverWalls);
    if (hitWall) {
      this.stats.coverBlocks += 1;
      this.#addFloatingText(this.cursor.x, this.cursor.y - 10, `${hitWall.label} COVER`, '#94A3B8');
      this.#spawnBurst(this.cursor.x, this.cursor.y, '#64748B', 6);
      this.#emit('cover_block', { x: this.cursor.x, y: this.cursor.y, pan: this.#panForX(this.cursor.x) });
      return { hit: false, coverBlocked: true };
    }

    this.stats.shotsFired += 1;
    this.ghostRecorder.markAction(1);

    let hitTarget = null;
    let hitDist = Infinity;

    for (let i = this.targets.length - 1; i >= 0; i -= 1) {
      const t = this.targets[i];
      // Target center occluded behind tactical cover cannot be wall-banged
      if (this.coverWalls.length > 0 && isPointOccludedByWalls(t.x, t.y, this.coverWalls)) {
        continue;
      }
      const d = dist(this.cursor.x, this.cursor.y, t.x, t.y);
      if (d <= t.radius + 4) {
        if (!hitTarget || (hitTarget.kind === 'stratos_boss' && t.kind !== 'stratos_boss') || d < hitDist) {
          hitTarget = t;
          hitDist = d;
        }
      }
    }

    if (!hitTarget) {
      this.combo = Math.max(0, this.combo - 2);
      this.multiplier = this.getMultiplier();
      this.#emit('miss', { x: this.cursor.x, y: this.cursor.y, pan: this.#panForX(this.cursor.x) });
      return { hit: false };
    }

    if (hitTarget.kind === 'decoy_hazard') {
      this.stats.decoysHit += 1;
      this.combo = 0;
      this.skySurgeRemainingSec = 0;
      this.multiplier = this.getMultiplier();
      this.score = Math.max(0, this.score - 140);
      this.screenShake = Math.max(this.screenShake, 9);
      this.hitFlashAlpha = 0.25;
      this.#removeTarget(hitTarget.id);
      this.#addFloatingText(hitTarget.x, hitTarget.y, 'DECOY -140', '#EF4444');
      this.#spawnBurst(hitTarget.x, hitTarget.y, '#EF4444', 18);
      this.#emit('decoy_hit', { x: hitTarget.x, y: hitTarget.y, pan: this.#panForX(hitTarget.x) });
      return { hit: true, kind: 'decoy_hazard', bullseye: false, points: -140 };
    }

    this.stats.shotsHit += 1;
    if (!hitTarget.firstHitRecorded) {
      hitTarget.firstHitRecorded = true;
      const refSec = Math.max(hitTarget.spawnedAtSec, hitTarget.lastUnoccludedAtSec || 0, this.lastEngageSec);
      const reactionMs = Math.round(clamp((this.elapsedSec - refSec) * 1000, 105, 2200));
      this.stats.reactionSamplesMs.push(reactionMs);
      this.lastEngageSec = this.elapsedSec;
    }

    const isBullseye = hitDist <= hitTarget.radius * 0.4;
    if (isBullseye) this.ghostRecorder.markAction(3);
    const damage = isBullseye ? 1.5 : 1.0;
    hitTarget.hp -= damage;

    if (hitTarget.hp <= 0.01) {
      return this.#completeTargetKill(hitTarget, isBullseye);
    }

    const chipPoints = Math.round(45 * this.getMultiplier());
    this.score += chipPoints;
    this.#spawnBurst(this.cursor.x, this.cursor.y, hitTarget.color, 7);
    this.#emit('shield_tick', {
      x: hitTarget.x,
      y: hitTarget.y,
      kind: hitTarget.kind,
      pan: this.#panForX(hitTarget.x)
    });
    return { hit: true, kind: hitTarget.kind, bullseye: isBullseye, destroyed: false, points: chipPoints };
  }

  /**
   * Advances deterministic physics by `dtSec` (clamped to <= 0.05s for tab-blur safety).
   */
  step(rawDtSec) {
    if (this.finished) return this.events;
    this.events.length = 0;

    const dt = clamp(Number(rawDtSec) || 0, 0, 0.05);
    if (dt <= 0) return this.events;

    this.elapsedSec += dt;
    this.remainingSec = Math.max(0, this.mode.durationSec - this.elapsedSec);

    const [p1End, p2End] = this.mode.phaseEnds;
    const desiredPhase = this.elapsedSec < p1End ? 1 : (this.elapsedSec < p2End ? 2 : 3);
    if (desiredPhase !== this.phaseIndex) {
      this.phaseIndex = desiredPhase;
      this.screenShake = Math.max(this.screenShake, 7);
      this.#emit('phase_change', { phaseIndex: this.phaseIndex, phase: this.getCurrentPhase() });
      if (this.phaseIndex === 3 && !this.bossSpawned) {
        this.#spawnStratosBoss();
      }
    }

    this.cursor.dashCooldownSec = Math.max(0, this.cursor.dashCooldownSec - dt);
    this.cursor.dashActiveSec = Math.max(0, this.cursor.dashActiveSec - dt);
    this.skySurgeRemainingSec = Math.max(0, this.skySurgeRemainingSec - dt);
    this.hitFlashAlpha = Math.max(0, this.hitFlashAlpha - dt * 2.2);
    this.screenShake = Math.max(0, this.screenShake - dt * 24);
    this.multiplier = this.getMultiplier();

    for (let i = this.cursor.dashTrail.length - 1; i >= 0; i -= 1) {
      this.cursor.dashTrail[i].ttl -= dt;
      if (this.cursor.dashTrail[i].ttl <= 0) this.cursor.dashTrail.splice(i, 1);
    }
    for (let i = this.impactRings.length - 1; i >= 0; i -= 1) {
      const ring = this.impactRings[i];
      ring.r += ring.speed * dt;
      ring.ttl -= dt;
      if (ring.ttl <= 0) this.impactRings.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      ft.y -= 38 * dt;
      ft.ttl -= dt;
      if (ft.ttl <= 0) this.floatingTexts.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.ttl -= dt;
      if (p.ttl <= 0) this.particles.splice(i, 1);
    }

    this.#updateTargets(dt);
    this.#updateShockwaves(dt);

    // Spawn cadence with minimum respawn floor
    this.spawnTimerSec -= dt;
    const minActive = this.mode.id === 'apm_30'
      ? 5
      : (this.phaseIndex === 1 ? 3 : (this.phaseIndex === 2 ? 4 : 5));
    const activeNonDecoys = this.targets.filter((t) => t.kind !== 'decoy_hazard').length;
    const minFloor = this.mode.id === 'apm_30' ? 0.16 : 0.22;

    if (this.spawnTimerSec <= 0 || (activeNonDecoys < minActive && this.spawnTimerSec <= minFloor)) {
      this.#spawnWaveTargets(1);
      const baseCadence = this.mode.id === 'apm_30'
        ? 0.40
        : (this.phaseIndex === 1 ? 0.68 : (this.phaseIndex === 2 ? 0.58 : 0.46));
      this.spawnTimerSec = activeNonDecoys < minActive
        ? minFloor + 0.02
        : baseCadence * this.rng.range(0.82, 1.15);
    }

    if (this.attractMode) {
      this.#stepAttractBot(dt);
    }

    // Record 10Hz Ghost Replay sample for non-attract player runs
    if (!this.attractMode) {
      this.ghostRecorder.sample(this.elapsedSec, this.cursor.x, this.cursor.y, this.score);
    }

    if (this.elapsedSec >= this.mode.durationSec) {
      this.finished = true;
      this.remainingSec = 0;
      if (!this.attractMode) {
        this.ghostRecorder.sample(this.mode.durationSec, this.cursor.x, this.cursor.y, this.score);
      }
      const summary = this.getSummary();
      this.#emit('match_complete', summary);
    }

    return this.events;
  }

  getRecordedGhost() {
    const report = evaluateMatchTelemetry({
      ...this.stats,
      score: this.score,
      peakCombo: this.peakCombo,
      durationSec: this.mode.durationSec
    });
    return this.ghostRecorder.finalize(this.score, report.skyRating);
  }

  getSummary() {
    const report = evaluateMatchTelemetry({
      ...this.stats,
      score: this.score,
      peakCombo: this.peakCombo,
      durationSec: this.mode.durationSec
    });
    const apm = Math.round((this.stats.totalActions / Math.max(1, this.mode.durationSec)) * 60);
    return {
      callsign: this.callsign,
      modeId: this.mode.id,
      modeLabel: this.mode.label,
      seed: this.seed,
      durationSec: this.mode.durationSec,
      apm,
      peekSnaps: this.stats.peekSnaps,
      completedAtIso: new Date().toISOString(),
      ...report
    };
  }

  getLiveSnapshot() {
    const ghostCmp = this.getLiveGhostComparison();
    return {
      callsign: this.callsign,
      modeId: this.mode.id,
      modeLabel: this.mode.label,
      seed: this.seed,
      phaseIndex: this.phaseIndex,
      phaseTitle: this.getCurrentPhase().title,
      remainingSec: Number(this.remainingSec.toFixed(1)),
      score: this.score,
      combo: this.combo,
      peakCombo: this.peakCombo,
      multiplier: this.multiplier,
      skySurgeActive: this.skySurgeRemainingSec > 0,
      ghostDelta: ghostCmp ? ghostCmp.deltaScore : null,
      ghostCallsign: ghostCmp ? ghostCmp.callsign : null,
      accuracyPct: this.stats.shotsFired > 0
        ? Math.round((this.stats.shotsHit / this.stats.shotsFired) * 100)
        : 100,
      targetsCleared: this.stats.targetsCleared,
      cursor: { x: Math.round(this.cursor.x), y: Math.round(this.cursor.y) },
      targets: this.targets.slice(0, 12).map((t) => ({
        x: Math.round(t.x),
        y: Math.round(t.y),
        r: Math.round(t.radius),
        kind: t.kind,
        color: t.color
      }))
    };
  }

  #completeTargetKill(target, isBullseye) {
    this.#removeTarget(target.id);
    this.combo += 1;
    this.peakCombo = Math.max(this.peakCombo, this.combo);
    this.stats.targetsCleared += 1;
    if (isBullseye) this.stats.bullseyes += 1;
    if (target.kind === 'glitch_node') this.stats.glitchNodesSquashed += 1;
    if (target.kind === 'stratos_boss') this.stats.bossesCleared += 1;

    // Tactical Peek-Snap bonus: target emerged from behind a cover wall within last 0.45s
    const isPeekSnap = Boolean(
      target.emergedFromCover && (this.elapsedSec - (target.lastUnoccludedAtSec || 0)) <= 0.48
    );
    if (isPeekSnap) {
      this.stats.peekSnaps += 1;
    }

    // Check 3-kill Sky-Surge Overdrive window (within 0.95s)
    this.recentKillTimestamps.push(this.elapsedSec);
    this.recentKillTimestamps = this.recentKillTimestamps.filter((ts) => this.elapsedSec - ts <= 0.95);
    if (this.recentKillTimestamps.length >= 3 && this.skySurgeRemainingSec <= 0.1) {
      this.skySurgeRemainingSec = 4.2;
      this.stats.skySurgesTriggered += 1;
      this.screenShake = Math.max(this.screenShake, 8);
      this.hitFlashAlpha = 0.22;
      this.#addImpactRing(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, '#00AEEF', 280);
      this.#addFloatingText(ARENA_WIDTH / 2, 118, 'SKY-SURGE 2.5x OVERDRIVE!', '#00AEEF');
      this.#emit('sky_surge', { combo: this.combo, pan: 0 });
    }

    this.multiplier = this.getMultiplier();
    const critMult = (isBullseye ? 1.6 : 1.0) * (isPeekSnap ? 1.35 : 1.0);
    const points = Math.round(target.basePoints * critMult * this.multiplier);
    this.score += points;

    const label = isPeekSnap
      ? `PEEK SNAP +${points}`
      : (isBullseye ? `BULLSEYE +${points}` : `+${points}`);
    const popupColor = isPeekSnap ? '#38BDF8' : (isBullseye ? '#FACC15' : target.color);
    this.#addFloatingText(target.x, target.y - 8, label, popupColor);
    this.#spawnBurst(target.x, target.y, popupColor, target.kind === 'stratos_boss' ? 32 : 16);
    if (isBullseye || target.kind === 'stratos_boss' || isPeekSnap) {
      this.#addImpactRing(target.x, target.y, popupColor, target.radius * 2.3);
    }

    const eventType = target.kind === 'stratos_boss'
      ? 'boss_break'
      : (target.kind === 'glitch_node'
        ? 'glitch_squash'
        : (isBullseye ? 'bullseye' : 'hit'));
    this.#emit(eventType, {
      x: target.x,
      y: target.y,
      kind: target.kind,
      points,
      combo: this.combo,
      bullseye: isBullseye,
      peekSnap: isPeekSnap,
      pan: this.#panForX(target.x)
    });

    if (target.kind === 'stratos_boss' && this.remainingSec > 4) {
      this.#spawnWaveTargets(3);
    }

    return { hit: true, kind: target.kind, bullseye: isBullseye, peekSnap: isPeekSnap, destroyed: true, points };
  }

  #updateTargets(dt) {
    const marginX = 92;
    const marginYTop = 128;
    const marginYBottom = 96;

    for (let i = this.targets.length - 1; i >= 0; i -= 1) {
      const t = this.targets[i];
      t.ageSec += dt;

      const wasOccluded = this.coverWalls.length > 0 && Boolean(isPointOccludedByWalls(t.x, t.y, this.coverWalls));

      if (t.orbitCenter) {
        t.orbitAngle += t.orbitSpeed * dt;
        t.x = clamp(t.orbitCenter.x + Math.cos(t.orbitAngle) * t.orbitRadius, marginX, ARENA_WIDTH - marginX);
        t.y = clamp(t.orbitCenter.y + Math.sin(t.orbitAngle) * (t.orbitRadius * 0.68), marginYTop, ARENA_HEIGHT - marginYBottom);
      } else {
        t.x += t.vx * dt;
        t.y += t.vy * dt;
        if (t.waveAmp > 0) {
          t.y += Math.sin(t.ageSec * t.waveFreq) * t.waveAmp * dt;
        }
        if (t.x < marginX || t.x > ARENA_WIDTH - marginX) {
          t.vx *= -1;
          t.x = clamp(t.x, marginX, ARENA_WIDTH - marginX);
        }
        if (t.y < marginYTop || t.y > ARENA_HEIGHT - marginYBottom) {
          t.vy *= -1;
          t.y = clamp(t.y, marginYTop, ARENA_HEIGHT - marginYBottom);
        }
      }

      const nowOccluded = this.coverWalls.length > 0 && Boolean(isPointOccludedByWalls(t.x, t.y, this.coverWalls));
      t.isOccluded = nowOccluded;
      if (wasOccluded && !nowOccluded) {
        t.emergedFromCover = true;
        t.lastUnoccludedAtSec = this.elapsedSec;
      }

      // Continuous tracking laser check for armored strafe shields (when not behind cover)
      if (t.kind === 'strafe_shield' && !nowOccluded) {
        this.stats.trackingTicksPossible += 1;
        const d = dist(this.cursor.x, this.cursor.y, t.x, t.y);
        const locked = d <= t.radius + 14;
        t.isTrackingLocked = locked;
        if (locked) {
          this.stats.trackingTicksLocked += 1;
          if (!t.firstHitRecorded) {
            t.firstHitRecorded = true;
            const refSec = Math.max(t.spawnedAtSec, this.lastEngageSec);
            const reactionMs = Math.round(clamp((this.elapsedSec - refSec) * 1000, 105, 2200));
            this.stats.reactionSamplesMs.push(reactionMs);
            this.lastEngageSec = this.elapsedSec;
          }
          const lockDps = this.cursor.isFiring ? 2.4 : 1.5;
          t.hp -= lockDps * dt;
          if (t.hp <= 0.01) {
            this.stats.shotsFired += 1;
            this.stats.shotsHit += 1;
            this.stats.totalActions += 1;
            this.#completeTargetKill(t, d <= t.radius * 0.42);
            continue;
          }
        }
      } else if (t.kind === 'strafe_shield') {
        t.isTrackingLocked = false;
      }

      if (t.ageSec >= t.ttlSec) {
        this.targets.splice(i, 1);
        if (t.kind !== 'decoy_hazard' && t.kind !== 'stratos_boss') {
          this.combo = Math.max(0, this.combo - 1);
        }
      }
    }
  }

  #updateShockwaves(dt) {
    if (this.phaseIndex >= 2 || this.mode.id === 'apm_30') {
      this.shockwaveTimerSec -= dt;
      if (this.shockwaveTimerSec <= 0) {
        this.#spawnShockwave();
        this.shockwaveTimerSec = this.mode.id === 'apm_30'
          ? 2.8
          : (this.phaseIndex === 2 ? 4.3 : 3.6);
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const sw = this.shockwaves[i];
      if (sw.telegraphSec > 0) {
        sw.telegraphSec -= dt;
        continue;
      }

      sw.radius += sw.expandSpeed * dt;

      if (!sw.resolved) {
        const d = dist(this.cursor.x, this.cursor.y, sw.x, sw.y);
        if (Math.abs(d - sw.radius) <= 18) {
          sw.resolved = true;
          this.stats.shockwavesFaced += 1;
          if (this.cursor.dashActiveSec > 0) {
            this.stats.shockwavesDodged += 1;
            const bonus = Math.round(160 * this.getMultiplier());
            this.score += bonus;
            this.#addImpactRing(this.cursor.x, this.cursor.y, '#38BDF8', 68);
            this.#addFloatingText(this.cursor.x, this.cursor.y - 16, `SKY-DASH DODGE +${bonus}`, '#38BDF8');
            this.#emit('shockwave_dodge', { bonus, dashed: true, pan: this.#panForX(this.cursor.x) });
          } else {
            this.combo = Math.floor(this.combo * 0.5);
            this.screenShake = Math.max(this.screenShake, 7);
            this.#addFloatingText(this.cursor.x, this.cursor.y - 16, 'EMP GRAZE · RMB / SPACE TO DASH', '#F59E0B');
            this.#emit('shockwave_clip', { x: this.cursor.x, y: this.cursor.y, pan: this.#panForX(this.cursor.x) });
          }
        }
      }

      if (sw.radius >= sw.maxRadius) {
        if (!sw.resolved) {
          this.stats.shockwavesFaced += 1;
          this.stats.shockwavesDodged += 1;
          this.score += 90;
          this.#emit('shockwave_dodge', { bonus: 90, dashed: false, pan: 0 });
        }
        this.shockwaves.splice(i, 1);
      }
    }
  }

  #spawnShockwave() {
    const x = this.rng.range(240, ARENA_WIDTH - 240);
    const y = this.rng.range(200, ARENA_HEIGHT - 170);
    this.shockwaves.push({
      id: this.nextEntityId++,
      x,
      y,
      radius: 26,
      maxRadius: 270,
      expandSpeed: this.phaseIndex === 2 ? 195 : 225,
      telegraphSec: 0.78,
      resolved: false
    });
  }

  #spawnStratosBoss() {
    this.bossSpawned = true;
    const cx = ARENA_WIDTH / 2;
    const cy = ARENA_HEIGHT * 0.46;
    const boss = {
      id: this.nextEntityId++,
      kind: 'stratos_boss',
      label: 'STRATOS NEXUS',
      x: cx,
      y: cy,
      vx: 72,
      vy: 28,
      waveAmp: 24,
      waveFreq: 2.1,
      radius: 54,
      hp: 6.5,
      maxHp: 6.5,
      basePoints: 900,
      color: '#00AEEF',
      spawnedAtSec: this.elapsedSec,
      ageSec: 0,
      ttlSec: 26,
      isOccluded: false,
      firstHitRecorded: false
    };
    this.targets.push(boss);

    for (let k = 0; k < 3; k += 1) {
      this.targets.push({
        id: this.nextEntityId++,
        kind: 'glitch_node',
        label: '0-DAY',
        x: cx,
        y: cy,
        vx: 0,
        vy: 0,
        waveAmp: 0,
        waveFreq: 0,
        orbitCenter: boss,
        orbitRadius: 126,
        orbitAngle: (Math.PI * 2 * k) / 3,
        orbitSpeed: 2.05,
        radius: 25,
        hp: 1,
        maxHp: 1,
        basePoints: 320,
        color: '#FACC15',
        spawnedAtSec: this.elapsedSec,
        ageSec: 0,
        ttlSec: 18,
        isOccluded: false,
        firstHitRecorded: false
      });
    }
  }

  #spawnWaveTargets(count = 1) {
    if (this.targets.length >= 10) return;

    for (let n = 0; n < count; n += 1) {
      if (this.targets.length >= 10) break;

      let x = this.rng.range(125, ARENA_WIDTH - 125);
      const y = this.rng.range(150, ARENA_HEIGHT - 125);
      const roll = this.rng.nextFloat();

      // In tactical_45 cover drill, frequently spawn near cover edges with horizontal strafe velocity!
      if (this.coverWalls.length > 0 && this.rng.chance(0.55)) {
        const wall = this.rng.pick(this.coverWalls);
        x = wall.x + wall.w / 2;
      }

      let spec;
      if (this.mode.id === 'apm_30' && this.phaseIndex <= 2) {
        spec = roll < 0.52
          ? { kind: 'micro_flick', radius: 24, hp: 1, speed: 165, basePoints: 245, ttlSec: 3.0, color: '#E0F7FF', waveAmp: 45 }
          : { kind: 'sky_orb', radius: 31, hp: 1, speed: 135, basePoints: 180, ttlSec: 3.3, color: '#00AEEF', waveAmp: 35 };
      } else if (this.phaseIndex === 1) {
        if (roll < 0.13 && this.targets.filter((t) => t.kind === 'decoy_hazard').length === 0) {
          spec = { kind: 'decoy_hazard', radius: 30, hp: 1, speed: 35, basePoints: 0, ttlSec: 2.6, color: '#EF4444' };
        } else if (roll < 0.45) {
          spec = { kind: 'micro_flick', radius: 22, hp: 1, speed: this.coverWalls.length > 0 ? 155 : 108, basePoints: 235, ttlSec: 3.4, color: '#E0F7FF' };
        } else {
          spec = { kind: 'sky_orb', radius: 33, hp: 1, speed: this.coverWalls.length > 0 ? 138 : 78, basePoints: 155, ttlSec: 4.0, color: '#00AEEF' };
        }
      } else if (this.phaseIndex === 2) {
        if (roll < 0.46) {
          spec = { kind: 'strafe_shield', radius: 38, hp: 2.2, speed: 152, basePoints: 295, ttlSec: 5.2, color: '#38BDF8', waveAmp: 55 };
        } else if (roll < 0.6) {
          spec = { kind: 'decoy_hazard', radius: 29, hp: 1, speed: 55, basePoints: 0, ttlSec: 2.4, color: '#EF4444' };
        } else {
          spec = { kind: 'sky_orb', radius: 30, hp: 1, speed: 124, basePoints: 175, ttlSec: 3.6, color: '#00AEEF' };
        }
      } else {
        if (roll < 0.45) {
          spec = { kind: 'glitch_node', radius: 24, hp: 1, speed: 185, basePoints: 320, ttlSec: 3.3, color: '#FF318C', waveAmp: 70 };
        } else if (roll < 0.72) {
          spec = { kind: 'strafe_shield', radius: 35, hp: 2.0, speed: 165, basePoints: 300, ttlSec: 4.5, color: '#38BDF8', waveAmp: 60 };
        } else {
          spec = { kind: 'micro_flick', radius: 21, hp: 1, speed: 145, basePoints: 260, ttlSec: 3.1, color: '#FACC15' };
        }
      }

      const angle = this.coverWalls.length > 0
        ? (this.rng.chance(0.5) ? this.rng.range(-0.45, 0.45) : this.rng.range(Math.PI - 0.45, Math.PI + 0.45))
        : this.rng.range(0, Math.PI * 2);

      const occludedAtSpawn = this.coverWalls.length > 0 && Boolean(isPointOccludedByWalls(x, y, this.coverWalls));

      this.targets.push({
        id: this.nextEntityId++,
        kind: spec.kind,
        x,
        y,
        vx: Math.cos(angle) * spec.speed,
        vy: Math.sin(angle) * (spec.speed * 0.65),
        waveAmp: spec.waveAmp || 0,
        waveFreq: this.rng.range(2.4, 4.1),
        radius: spec.radius,
        hp: spec.hp,
        maxHp: spec.hp,
        basePoints: spec.basePoints,
        color: spec.color,
        spawnedAtSec: this.elapsedSec,
        ageSec: 0,
        ttlSec: spec.ttlSec,
        isOccluded: occludedAtSpawn,
        emergedFromCover: false,
        lastUnoccludedAtSec: this.elapsedSec,
        isTrackingLocked: false,
        firstHitRecorded: false
      });
    }
  }

  #stepAttractBot(dt) {
    for (const sw of this.shockwaves) {
      if (sw.telegraphSec <= 0 && !sw.resolved) {
        const d = dist(this.cursor.x, this.cursor.y, sw.x, sw.y);
        if (Math.abs(d - sw.radius) < 28 && this.cursor.dashCooldownSec <= 0) {
          this.triggerDash(this.cursor.x + 120, this.cursor.y - 60);
        }
      }
    }

    const validTargets = this.targets.filter((t) => t.kind !== 'decoy_hazard' && !t.isOccluded);
    if (validTargets.length === 0) return;

    let chosen = validTargets.find((t) => t.id === this.botState.targetId);
    if (!chosen) {
      chosen = validTargets.sort((a, b) => b.basePoints - a.basePoints)[0];
      this.botState.targetId = chosen.id;
    }

    const lerpRate = clamp(dt * 10.5, 0, 1);
    this.setCursor(
      this.cursor.x + (chosen.x - this.cursor.x) * lerpRate,
      this.cursor.y + (chosen.y - this.cursor.y) * lerpRate
    );
    this.setFiring(chosen.kind === 'strafe_shield');

    this.botState.fireCooldownSec -= dt;
    const d = dist(this.cursor.x, this.cursor.y, chosen.x, chosen.y);
    if (d <= chosen.radius * 0.72 && this.botState.fireCooldownSec <= 0) {
      this.fireShot(this.cursor.x, this.cursor.y);
      this.botState.fireCooldownSec = chosen.kind === 'stratos_boss' ? 0.16 : 0.24;
    }
  }

  #panForX(x) {
    return Number(clamp(((x / ARENA_WIDTH) * 2 - 1) * 0.78, -0.85, 0.85).toFixed(2));
  }

  #removeTarget(id) {
    const idx = this.targets.findIndex((t) => t.id === id);
    if (idx !== -1) this.targets.splice(idx, 1);
  }

  #addImpactRing(x, y, color, maxR = 70) {
    this.impactRings.push({ x, y, r: 10, speed: maxR * 3.1, color, ttl: 0.30 });
    if (this.impactRings.length > 16) this.impactRings.shift();
  }

  #addFloatingText(x, y, text, color) {
    this.floatingTexts.push({ x, y, text, color, ttl: 0.85 });
    if (this.floatingTexts.length > 24) this.floatingTexts.shift();
  }

  #spawnBurst(x, y, color, count = 14) {
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + this.rng.range(-0.2, 0.2);
      const spd = this.rng.range(75, 275);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        size: this.rng.range(2.2, 4.8),
        ttl: this.rng.range(0.28, 0.56)
      });
    }
    if (this.particles.length > 220) {
      this.particles.splice(0, this.particles.length - 220);
    }
  }

  #emit(type, payload = {}) {
    this.events.push({ type, ...payload });
  }
}
