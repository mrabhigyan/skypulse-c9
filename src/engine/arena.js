/**
 * SkyPulse C9 — Deterministic Multi-Drill Esports Booth Arena Engine (v3 Pro Championship Edition)
 *
 * Pure ES module (zero DOM dependencies) running in a 1280x720 virtual arena:
 * - 3 Selectable Difficulty Tiers:
 *     - `varsity`   — Standard Booth (1.00x mult, forgiving hitboxes, adaptive Heat ramp)
 *     - `pro`       — C9 Pro Roster (1.35x mult, 0.86x hitboxes, cursor-evading Jukers, Lock-On Snipers, 1-2-3 Flick Chains)
 *     - `nightmare` — Sky Nightmare (1.85x mult, 0.75x surgical hitboxes, dual EMP crossfire, 3-Hit Aegis Sudden Death!)
 * - Live Adaptive `HEAT` Director (`HEAT I` -> `HEAT V: SKY INFERNO`) scaling velocity, spawn pressure & score dynamically
 * - 4 New Esports Archetypes: `evasive_juker` (A-D counter-strafe), `threat_sniper` (laser lock-on),
 *   `splitter_core` (-> twin `mini_shard` burst), and `chain_relay` (`1 -> 2 -> 3` tethered flick constellation)
 * - Multi-Stage Armored `STRATOS NEXUS` Boss (hex shield unbroken until orbiting `0-Day Glitch` bugs are squashed!)
 * - Crosshair Recoil Discipline Bloom, 3-Bar `AEGIS SHIELD` (+15% Flawless Bonus), and `SKY-NOVA` Bullet-Time Ultimate!
 */

import { createSeededRng, getDailyBoothSeed } from './prng.js';
import { evaluateMatchTelemetry } from './telemetry.js';
import { GhostRecorder, sampleGhostAtTime } from './ghost.js';

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;

export const DIFFICULTY_TIERS = Object.freeze({
  varsity: {
    id: 'varsity',
    label: 'Varsity (Standard Booth)',
    shortTag: 'VARSITY 1.0x',
    speedMult: 1.0,
    sizeMult: 1.0,
    ttlMult: 1.0,
    spawnCadenceMult: 1.0,
    empIntervalMult: 1.0,
    scoreMult: 1.0,
    ratingBonus: 0,
    sniperChargeSec: 2.35,
    cursorJukeRadius: 68,
    maxTargets: 10,
    dualEmpChance: 0,
    bossGlitchCount: 3,
    suddenDeath: false
  },
  pro: {
    id: 'pro',
    label: 'C9 Pro Roster (Hard)',
    shortTag: 'C9 PRO 1.35x',
    speedMult: 1.44,
    sizeMult: 0.86,
    ttlMult: 0.78,
    spawnCadenceMult: 0.76,
    empIntervalMult: 0.78,
    scoreMult: 1.35,
    ratingBonus: 420,
    sniperChargeSec: 1.72,
    cursorJukeRadius: 96,
    maxTargets: 12,
    dualEmpChance: 0.28,
    bossGlitchCount: 3,
    suddenDeath: false
  },
  nightmare: {
    id: 'nightmare',
    label: 'Sky Nightmare (Sudden Death)',
    shortTag: 'NIGHTMARE 1.85x',
    speedMult: 1.82,
    sizeMult: 0.75,
    ttlMult: 0.63,
    spawnCadenceMult: 0.60,
    empIntervalMult: 0.62,
    scoreMult: 1.85,
    ratingBonus: 860,
    sniperChargeSec: 1.36,
    cursorJukeRadius: 122,
    maxTargets: 14,
    dualEmpChance: 0.62,
    bossGlitchCount: 4,
    suddenDeath: true
  }
});

export const HEAT_LABELS = Object.freeze([
  'HEAT I · WARMUP',
  'HEAT II · LOCKED IN',
  'HEAT III · BLAZING',
  'HEAT IV · OVERCLOCK',
  'HEAT V · SKY INFERNO'
]);

export const GAME_MODES = Object.freeze({
  combine_75: {
    id: 'combine_75',
    label: '75s Cloud9 Pro Combine',
    shortTag: '3-PHASE COMBINE',
    durationSec: 75,
    phaseEnds: [25, 50, 75],
    dashCooldownSec: 1.55,
    hasCoverWalls: false
  },
  tactical_45: {
    id: 'tactical_45',
    label: '45s Tactical Cover Peek Drill',
    shortTag: 'FPS PEEK & ANGLES',
    durationSec: 45,
    phaseEnds: [15, 30, 45],
    dashCooldownSec: 1.40,
    hasCoverWalls: true
  },
  apm_30: {
    id: 'apm_30',
    label: '30s High-APM Orb-Kite Blitz',
    shortTag: 'MOBA APM BLITZ',
    durationSec: 30,
    phaseEnds: [10, 20, 30],
    dashCooldownSec: 1.05,
    hasCoverWalls: false
  }
});

const MODE_ALIASES = Object.freeze({
  clutch_45: 'tactical_45',
  lightning_30: 'apm_30'
});

export const PHASES = Object.freeze([
  {
    index: 1,
    id: 'SKY_FLICK',
    title: 'PHASE 1 · SKY FLICK, JUKERS & 1-2-3 CHAINS',
    subtitle: 'Snap Sky Orbs & 1-2-3 Flick Chains · Read Evasive Jukers · Hold fire on Crimson X Decoys',
    accent: '#00AEEF'
  },
  {
    index: 2,
    id: 'STRAFE_TRACK',
    title: 'PHASE 2 · STRAFE SHIELDS, SNIPERS & EMP DODGE',
    subtitle: 'Counter-snipe Violet Lock-On Lasers · Track Armored Shields · RMB/SPACE Sky-Dash EMP rings',
    accent: '#38BDF8'
  },
  {
    index: 3,
    id: 'CLUTCH_OVERTIME',
    title: 'PHASE 3 · ARMORED STRATOS BOSS & SKY-NOVA',
    subtitle: 'Squash all Orbiting 0-Day Bugs to SHATTER Boss Armor · Press [E / Q] at 100% for SKY-NOVA!',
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
    const diffKey = DIFFICULTY_TIERS[options.difficulty] ? options.difficulty : 'varsity';
    this.mode = GAME_MODES[modeKey];
    this.difficulty = DIFFICULTY_TIERS[diffKey];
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
    const seedSalt = this.difficulty.id === 'varsity'
      ? `${this.seed}:${this.mode.id}`
      : `${this.seed}:${this.mode.id}:${this.difficulty.id}`;
    this.rng = createSeededRng(seedSalt);
    this.nextEntityId = 1;
    this.nextChainGroupId = 1;
    this.elapsedSec = 0;
    this.remainingSec = this.mode.durationSec;
    this.phaseIndex = 1;
    this.finished = false;
    this.suddenDeathEliminated = false;

    this.coverWalls = this.mode.hasCoverWalls
      ? TACTICAL_COVER_WALLS.map((w) => ({ ...w }))
      : [];

    this.cursor = {
      x: ARENA_WIDTH / 2,
      y: ARENA_HEIGHT / 2,
      isFiring: false,
      recoilBloom: 0,
      dashCooldownSec: 0,
      dashActiveSec: 0,
      dashTrail: []
    };

    this.targets = [];
    this.shockwaves = [];
    this.sniperBeams = [];
    this.impactRings = [];
    this.floatingTexts = [];
    this.particles = [];
    this.events = [];

    this.score = 0;
    this.combo = 0;
    this.peakCombo = 0;
    this.multiplier = 1;
    this.heatMeter = 0;
    this.heatLevel = 1;
    this.peakHeatLevel = 1;

    this.maxAegisCharges = 3;
    this.aegisCharges = 3;
    this.aegisEverDamaged = false;
    this.aegisGraceSec = 0;
    this.aegisRebootSec = 0;

    this.novaCharge = 0;
    this.bulletTimeRemainingSec = 0;
    this.skySurgeRemainingSec = 0;
    this.hitFlashAlpha = 0;
    this.damageFlashAlpha = 0;
    this.recentKillTimestamps = [];
    this.lastEngageSec = 0;
    this.screenShake = 0;
    this.bossSpawned = false;
    this.bossStage = 0;

    this.spawnTimerSec = 0.14;
    this.shockwaveTimerSec = (this.mode.id === 'apm_30' ? 2.1 : 3.1) * this.difficulty.empIntervalMult;
    this.specialWaveTimerSec = this.difficulty.id === 'varsity' ? 4.8 : 3.1;

    this.stats = {
      shotsFired: 0,
      shotsHit: 0,
      bullseyes: 0,
      peekSnaps: 0,
      coverBlocks: 0,
      decoysHit: 0,
      counterSnipes: 0,
      sniperHitsTaken: 0,
      jukersRead: 0,
      shardsCleared: 0,
      chainSweeps: 0,
      novasTriggered: 0,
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
      fireCooldownSec: 0.16
    };

    this.#spawnWaveTargets(this.mode.id === 'apm_30' ? 4 : 3);
    this.ghostRecorder.sample(0, this.cursor.x, this.cursor.y, 0);
  }

  getCurrentPhase() {
    if (this.mode.id === 'tactical_45' && this.phaseIndex === 1) {
      return {
        index: 1,
        id: 'TACTICAL_PEEK',
        title: 'TACTICAL DRILL · COVER PEEK, JUKERS & SNIPERS',
        subtitle: 'Hold A-PILLAR & B-BUNKER angles for 1.35x PEEK SNAP · Counter-snipe Lock-On Lasers!',
        accent: '#00AEEF'
      };
    }
    if (this.mode.id === 'apm_30' && this.phaseIndex <= 2) {
      return {
        index: this.phaseIndex,
        id: 'APM_BLITZ',
        title: `HIGH-APM ORB-KITE BLITZ · WAVE ${this.phaseIndex}/3`,
        subtitle: 'Fast 1-2-3 Flick Chains, Splitters & 1.05s Sky-Dash · Build HEAT V SKY INFERNO!',
        accent: '#38BDF8'
      };
    }
    return PHASES[this.phaseIndex - 1] || PHASES[0];
  }

  getHeatLabel() {
    return HEAT_LABELS[clamp(this.heatLevel - 1, 0, HEAT_LABELS.length - 1)];
  }

  getMultiplier() {
    const comboMult = 1 + Math.min(4, Math.floor(this.combo / 4)) * 0.25;
    const surgeMult = this.skySurgeRemainingSec > 0 ? 2.5 : 1.0;
    const heatMult = 1 + (this.heatLevel - 1) * 0.08;
    const shieldPenalty = this.aegisRebootSec > 0 ? 0.65 : 1.0;
    return Number((comboMult * surgeMult * heatMult * this.difficulty.scoreMult * shieldPenalty).toFixed(2));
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
   * Triggers Chargeable Ultimate: `SKY-NOVA BULLET-TIME` (Key E / Q / Shift / Middle-Click / Gamepad Y).
   * Vaporizes up to 4 priority threats on screen, restores +1 Aegis Shield, and slows enemy time to 0.52x!
   */
  triggerSkyNova() {
    if (this.finished || this.novaCharge < 100) return false;

    this.novaCharge = 0;
    this.stats.novasTriggered += 1;
    this.stats.totalActions += 1;
    this.bulletTimeRemainingSec = 2.65;
    this.aegisCharges = Math.min(this.maxAegisCharges, this.aegisCharges + 1);
    this.aegisRebootSec = 0;
    this.cursor.recoilBloom = 0;
    this.screenShake = Math.max(this.screenShake, 10);
    this.hitFlashAlpha = 0.34;

    this.#addImpactRing(this.cursor.x, this.cursor.y, '#00AEEF', 420);
    this.#addImpactRing(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, '#FACC15', 520);
    this.#addFloatingText(ARENA_WIDTH / 2, 146, 'SKY-NOVA UNLEASHED · CHRONOS BULLET-TIME!', '#FACC15');
    this.#emit('sky_nova', { x: this.cursor.x, y: this.cursor.y, pan: 0 });

    // Vaporize up to 4 non-decoy, non-boss targets (prioritizing lock-on snipers & unlocked nodes!)
    const candidates = this.targets
      .filter((t) => t.kind !== 'decoy_hazard' && t.kind !== 'stratos_boss' && t.chainUnlocked !== false)
      .sort((a, b) => (b.kind === 'threat_sniper' ? 1 : 0) - (a.kind === 'threat_sniper' ? 1 : 0))
      .slice(0, 4);

    let cleared = 0;
    for (const target of candidates) {
      this.stats.shotsFired += 1;
      this.stats.shotsHit += 1;
      this.#completeTargetKill(target, true, true);
      cleared += 1;
    }

    return { triggered: true, cleared };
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
      const step = Math.min(185, len);
      this.setCursor(prevX + (dx / len) * step, prevY + (dy / len) * step);
    }

    this.cursor.dashActiveSec = 0.50;
    this.cursor.dashCooldownSec = this.mode.dashCooldownSec;
    this.cursor.recoilBloom = Math.max(0, this.cursor.recoilBloom - 8);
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
   * Fires an instant hitscan shot at (x, y). Respects tactical cover walls, chain locks & recoil bloom.
   */
  fireShot(x = this.cursor.x, y = this.cursor.y) {
    if (this.finished) return { hit: false };
    this.setCursor(x, y);
    this.stats.totalActions += 1;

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

    // Spamming wild misses widens recoil bloom slightly, tightening hit forgiveness on outer edge
    const edgeForgiveness = Math.max(-2, 4 - this.cursor.recoilBloom * 0.25);

    let hitTarget = null;
    let hitDist = Infinity;

    for (let i = this.targets.length - 1; i >= 0; i -= 1) {
      const t = this.targets[i];
      if (this.coverWalls.length > 0 && isPointOccludedByWalls(t.x, t.y, this.coverWalls)) {
        continue;
      }
      const d = dist(this.cursor.x, this.cursor.y, t.x, t.y);
      if (d <= t.radius + edgeForgiveness) {
        if (!hitTarget || (hitTarget.kind === 'stratos_boss' && t.kind !== 'stratos_boss') || d < hitDist) {
          hitTarget = t;
          hitDist = d;
        }
      }
    }

    if (!hitTarget) {
      this.combo = Math.max(0, this.combo - 2);
      this.cursor.recoilBloom = Math.min(22, this.cursor.recoilBloom + 5.5);
      this.#adjustHeat(-9);
      this.multiplier = this.getMultiplier();
      this.#emit('miss', { x: this.cursor.x, y: this.cursor.y, pan: this.#panForX(this.cursor.x) });
      return { hit: false };
    }

    // Locked Chain-Relay Node (#2 or #3 shot out-of-order): harmless armor ping so player learns 1->2->3 instantly
    if (hitTarget.kind === 'chain_relay' && hitTarget.chainUnlocked === false) {
      this.stats.shotsFired -= 1; // Do not penalize accuracy for sequence ping
      this.#addFloatingText(hitTarget.x, hitTarget.y - 10, `HIT [${hitTarget.chainActiveStep || 1}] FIRST`, '#94A3B8');
      this.#emit('cover_block', { x: hitTarget.x, y: hitTarget.y, pan: this.#panForX(hitTarget.x) });
      return { hit: false, chainLocked: true };
    }

    if (hitTarget.kind === 'decoy_hazard') {
      this.stats.decoysHit += 1;
      this.combo = 0;
      this.skySurgeRemainingSec = 0;
      this.#adjustHeat(-28);
      this.multiplier = this.getMultiplier();
      this.score = Math.max(0, this.score - 140);
      this.#removeTarget(hitTarget.id);
      this.#applyAegisDamage('DECOY BLAST -140', hitTarget.x, hitTarget.y);
      this.#spawnBurst(hitTarget.x, hitTarget.y, '#EF4444', 18);
      this.#emit('decoy_hit', { x: hitTarget.x, y: hitTarget.y, pan: this.#panForX(hitTarget.x) });
      return { hit: true, kind: 'decoy_hazard', bullseye: false, points: -140 };
    }

    // Valid Target Hit! Tighten crosshair recoil bloom
    this.stats.shotsHit += 1;
    this.cursor.recoilBloom = Math.max(0, this.cursor.recoilBloom - 4.5);

    if (!hitTarget.firstHitRecorded) {
      hitTarget.firstHitRecorded = true;
      const refSec = Math.max(hitTarget.spawnedAtSec, hitTarget.lastUnoccludedAtSec || 0, this.lastEngageSec);
      const reactionMs = Math.round(clamp((this.elapsedSec - refSec) * 1000, 105, 2200));
      this.stats.reactionSamplesMs.push(reactionMs);
      this.lastEngageSec = this.elapsedSec;
    }

    const isBullseye = hitDist <= hitTarget.radius * 0.4;
    if (isBullseye) this.ghostRecorder.markAction(3);

    // Armored Stratos Boss damage modulation: 30% chip while orbiting 0-Day Glitch bugs are alive; 2.2x CRIT when shattered!
    let damage = isBullseye ? 1.5 : 1.0;
    if (hitTarget.kind === 'stratos_boss') {
      const aliveGlitches = this.targets.filter((t) => t.kind === 'glitch_node' && t.orbitCenter?.id === hitTarget.id).length;
      hitTarget.bossShielded = aliveGlitches > 0;
      damage = hitTarget.bossShielded ? (damage * 0.30) : (damage * 2.15);
    }

    hitTarget.hp -= damage;

    if (hitTarget.hp <= 0.01) {
      return this.#completeTargetKill(hitTarget, isBullseye);
    }

    const chipPoints = Math.round((hitTarget.bossShielded ? 22 : 55) * this.getMultiplier());
    this.score += chipPoints;
    this.novaCharge = Math.min(100, this.novaCharge + 2.5);
    this.#adjustHeat(2.5);
    if (hitTarget.kind === 'stratos_boss' && hitTarget.bossShielded) {
      this.#addFloatingText(hitTarget.x, hitTarget.y - 24, 'SHIELDED · SQUASH BUGS!', '#94A3B8');
    }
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

    // Chronos Bullet-Time slows enemy movement, sniper lock-ons, and EMP expansion while player aims at 1:1 full speed!
    this.bulletTimeRemainingSec = Math.max(0, this.bulletTimeRemainingSec - dt);
    const worldDt = this.bulletTimeRemainingSec > 0 ? dt * 0.52 : dt;

    const [p1End, p2End] = this.mode.phaseEnds;
    const desiredPhase = this.elapsedSec < p1End ? 1 : (this.elapsedSec < p2End ? 2 : 3);
    if (desiredPhase !== this.phaseIndex) {
      this.phaseIndex = desiredPhase;
      this.screenShake = Math.max(this.screenShake, 7);
      this.#emit('phase_change', { phaseIndex: this.phaseIndex, phase: this.getCurrentPhase() });
      if (this.phaseIndex === 3 && !this.bossSpawned) {
        this.#spawnStratosBoss(1);
      }
    }

    // Cooldowns, Recoil Decay, Heat Decay & Aegis Reboot
    this.cursor.dashCooldownSec = Math.max(0, this.cursor.dashCooldownSec - dt);
    this.cursor.dashActiveSec = Math.max(0, this.cursor.dashActiveSec - dt);
    this.cursor.recoilBloom = Math.max(0, this.cursor.recoilBloom - dt * 26);
    this.skySurgeRemainingSec = Math.max(0, this.skySurgeRemainingSec - dt);
    this.aegisGraceSec = Math.max(0, this.aegisGraceSec - dt);
    if (this.aegisRebootSec > 0) {
      this.aegisRebootSec = Math.max(0, this.aegisRebootSec - dt);
      if (this.aegisRebootSec === 0 && this.aegisCharges === 0) {
        this.aegisCharges = 1;
        this.#addFloatingText(ARENA_WIDTH / 2, 134, 'AEGIS EMERGENCY SHIELD RESTORED', '#38BDF8');
      }
    }

    this.#adjustHeat(-3.1 * dt);
    this.hitFlashAlpha = Math.max(0, this.hitFlashAlpha - dt * 2.2);
    this.damageFlashAlpha = Math.max(0, this.damageFlashAlpha - dt * 2.0);
    this.screenShake = Math.max(0, this.screenShake - dt * 24);
    this.multiplier = this.getMultiplier();

    for (let i = this.cursor.dashTrail.length - 1; i >= 0; i -= 1) {
      this.cursor.dashTrail[i].ttl -= dt;
      if (this.cursor.dashTrail[i].ttl <= 0) this.cursor.dashTrail.splice(i, 1);
    }
    for (let i = this.sniperBeams.length - 1; i >= 0; i -= 1) {
      this.sniperBeams[i].ttl -= dt;
      if (this.sniperBeams[i].ttl <= 0) this.sniperBeams.splice(i, 1);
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

    this.#updateTargets(worldDt, dt);
    if (this.finished) return this.events; // In case Nightmare Sudden Death triggered on sniper zap

    this.#updateShockwaves(worldDt);
    if (this.finished) return this.events;

    // Periodic Tactical Special Spawns (`1-2-3 Flick Chain` or `Threat Sniper`)
    this.specialWaveTimerSec -= worldDt;
    if (this.specialWaveTimerSec <= 0) {
      const hasChain = this.targets.some((t) => t.kind === 'chain_relay');
      const hasSniper = this.targets.some((t) => t.kind === 'threat_sniper');
      if (!hasChain && (this.phaseIndex === 1 || this.mode.id === 'apm_30') && this.rng.chance(0.65)) {
        this.#spawnFlickChainTrio();
      } else if (!hasSniper && (this.phaseIndex >= 2 || this.difficulty.id !== 'varsity')) {
        this.#spawnThreatSniper();
      }
      const heatAccel = 1 - (this.heatLevel - 1) * 0.08;
      this.specialWaveTimerSec = (this.difficulty.id === 'nightmare' ? 3.2 : (this.difficulty.id === 'pro' ? 4.1 : 5.8)) * heatAccel;
    }

    // Standard wave spawn cadence scaled by Difficulty & Live Arena Heat
    this.spawnTimerSec -= worldDt;
    const minActive = this.mode.id === 'apm_30'
      ? 5
      : (this.phaseIndex === 1 ? 3 : (this.phaseIndex === 2 ? 4 : 5)) + (this.difficulty.id === 'varsity' ? 0 : 1);
    const activeNonDecoys = this.targets.filter((t) => t.kind !== 'decoy_hazard').length;
    const minFloor = this.mode.id === 'apm_30' ? 0.14 : 0.19;

    if (this.spawnTimerSec <= 0 || (activeNonDecoys < minActive && this.spawnTimerSec <= minFloor)) {
      this.#spawnWaveTargets(1);
      const baseCadence = this.mode.id === 'apm_30'
        ? 0.40
        : (this.phaseIndex === 1 ? 0.66 : (this.phaseIndex === 2 ? 0.56 : 0.45));
      const heatCadenceMult = 1 / (1 + (this.heatLevel - 1) * 0.10);
      this.spawnTimerSec = activeNonDecoys < minActive
        ? minFloor + 0.02
        : baseCadence * this.difficulty.spawnCadenceMult * heatCadenceMult * this.rng.range(0.82, 1.14);
    }

    if (this.attractMode) {
      this.#stepAttractBot(dt);
    }

    if (!this.attractMode) {
      this.ghostRecorder.sample(this.elapsedSec, this.cursor.x, this.cursor.y, this.score);
    }

    if (this.elapsedSec >= this.mode.durationSec && !this.finished) {
      this.#finalizeMatch(false);
    }

    return this.events;
  }

  getRecordedGhost() {
    const report = this.#buildTelemetryReport();
    return this.ghostRecorder.finalize(this.score, report.skyRating);
  }

  getSummary() {
    const report = this.#buildTelemetryReport();
    const effectiveDur = Math.max(5, Math.min(this.mode.durationSec, this.elapsedSec || this.mode.durationSec));
    const apm = Math.round((this.stats.totalActions / effectiveDur) * 60);
    return {
      callsign: this.callsign,
      modeId: this.mode.id,
      modeLabel: this.mode.label,
      difficultyId: this.difficulty.id,
      difficultyLabel: this.difficulty.label,
      difficultyShortTag: this.difficulty.shortTag,
      seed: this.seed,
      durationSec: this.mode.durationSec,
      survivedSec: Number(effectiveDur.toFixed(1)),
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
      difficultyShortTag: this.difficulty.shortTag,
      heatLevel: this.heatLevel,
      heatLabel: this.getHeatLabel(),
      aegisCharges: this.aegisCharges,
      novaCharge: Math.round(this.novaCharge),
      seed: this.seed,
      phaseIndex: this.phaseIndex,
      phaseTitle: this.getCurrentPhase().title,
      remainingSec: Number(this.remainingSec.toFixed(1)),
      score: this.score,
      combo: this.combo,
      peakCombo: this.peakCombo,
      multiplier: this.multiplier,
      skySurgeActive: this.skySurgeRemainingSec > 0 || this.bulletTimeRemainingSec > 0,
      ghostDelta: ghostCmp ? ghostCmp.deltaScore : null,
      ghostCallsign: ghostCmp ? ghostCmp.callsign : null,
      accuracyPct: this.stats.shotsFired > 0
        ? Math.round((this.stats.shotsHit / this.stats.shotsFired) * 100)
        : 100,
      targetsCleared: this.stats.targetsCleared,
      cursor: { x: Math.round(this.cursor.x), y: Math.round(this.cursor.y) },
      targets: this.targets.slice(0, 14).map((t) => ({
        x: Math.round(t.x),
        y: Math.round(t.y),
        r: Math.round(t.radius),
        kind: t.kind,
        color: t.color
      }))
    };
  }

  #buildTelemetryReport() {
    return evaluateMatchTelemetry({
      ...this.stats,
      score: this.score,
      peakCombo: this.peakCombo,
      peakHeatLevel: this.peakHeatLevel,
      flawlessAegis: !this.aegisEverDamaged && !this.suddenDeathEliminated,
      suddenDeathEliminated: this.suddenDeathEliminated,
      difficultyRatingBonus: this.difficulty.ratingBonus,
      durationSec: this.mode.durationSec
    });
  }

  #finalizeMatch(eliminatedBySuddenDeath = false) {
    this.finished = true;
    this.suddenDeathEliminated = eliminatedBySuddenDeath;
    if (!eliminatedBySuddenDeath) {
      this.remainingSec = 0;
      // Award +15% Flawless Aegis Championship Bonus if player never lost a shield bar!
      if (!this.aegisEverDamaged && this.stats.targetsCleared >= 5) {
        const flawlessBonus = Math.round(this.score * 0.15);
        this.score += flawlessBonus;
        this.#addFloatingText(ARENA_WIDTH / 2, 160, `FLAWLESS AEGIS +${flawlessBonus.toLocaleString()}`, '#34D399');
      }
    }
    if (!this.attractMode) {
      this.ghostRecorder.sample(this.elapsedSec, this.cursor.x, this.cursor.y, this.score);
    }
    const summary = this.getSummary();
    this.#emit('match_complete', summary);
  }

  #adjustHeat(delta) {
    this.heatMeter = clamp(this.heatMeter + delta, 0, 100);
    const nextLevel = clamp(1 + Math.floor(this.heatMeter / 20), 1, 5);
    if (nextLevel > this.heatLevel) {
      this.heatLevel = nextLevel;
      this.peakHeatLevel = Math.max(this.peakHeatLevel, nextLevel);
      this.#emit('heat_up', { heatLevel: nextLevel, label: this.getHeatLabel() });
      if (nextLevel === 5) {
        this.#addFloatingText(ARENA_WIDTH / 2, 145, 'HEAT V · SKY INFERNO!', '#FF318C');
      }
    } else {
      this.heatLevel = nextLevel;
    }
  }

  #applyAegisDamage(reasonText, fxX = this.cursor.x, fxY = this.cursor.y) {
    if (this.aegisGraceSec > 0) return;
    this.aegisEverDamaged = true;
    this.aegisGraceSec = 0.60;
    this.damageFlashAlpha = 0.35;
    this.screenShake = Math.max(this.screenShake, 10);

    if (this.aegisCharges > 0) {
      this.aegisCharges -= 1;
    }

    this.#addFloatingText(fxX, fxY - 14, reasonText, '#EF4444');

    if (this.aegisCharges <= 0) {
      if (this.difficulty.suddenDeath && !this.attractMode) {
        this.#addFloatingText(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 'AEGIS SHATTERED · SUDDEN DEATH!', '#EF4444');
        this.#emit('shield_break', { suddenDeath: true, pan: 0 });
        this.#finalizeMatch(true);
        return;
      }
      this.aegisRebootSec = 3.5;
      this.#addFloatingText(ARENA_WIDTH / 2, 142, 'AEGIS BROKEN · REBOOTING (0.65x)', '#F59E0B');
      this.#emit('shield_break', { suddenDeath: false, pan: 0 });
    }
  }

  #completeTargetKill(target, isBullseye, viaNova = false) {
    this.#removeTarget(target.id);
    this.combo += 1;
    this.peakCombo = Math.max(this.peakCombo, this.combo);
    this.stats.targetsCleared += 1;
    if (isBullseye) this.stats.bullseyes += 1;
    if (target.kind === 'glitch_node') this.stats.glitchNodesSquashed += 1;
    if (target.kind === 'stratos_boss') this.stats.bossesCleared += 1;
    if (target.kind === 'threat_sniper') this.stats.counterSnipes += 1;
    if (target.kind === 'evasive_juker') this.stats.jukersRead += 1;
    if (target.kind === 'mini_shard') this.stats.shardsCleared += 1;

    // Charge Sky-Nova Ultimate & Live Arena Heat
    if (!viaNova) {
      const novaGain = target.kind === 'threat_sniper' ? 16 : (isBullseye ? 9 : 5.5);
      this.novaCharge = Math.min(100, this.novaCharge + novaGain);
    }
    this.#adjustHeat(isBullseye || target.kind === 'threat_sniper' ? 10.5 : 6.5);

    const isPeekSnap = Boolean(
      target.emergedFromCover && (this.elapsedSec - (target.lastUnoccludedAtSec || 0)) <= 0.48
    );
    if (isPeekSnap) this.stats.peekSnaps += 1;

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

    // Special Archetype Post-Kill Mechanics:
    // A) Splitter Core -> Spawns 2 fast outward-flying Mini-Shards!
    if (target.kind === 'splitter_core') {
      this.#spawnSplitterShards(target.x, target.y);
    }

    // B) 1 -> 2 -> 3 Chain Relay -> Unlocks next node or awards TRIPLE FLICK CHAIN sweep!
    let chainBonus = 0;
    if (target.kind === 'chain_relay') {
      const siblings = this.targets
        .filter((t) => t.kind === 'chain_relay' && t.chainGroupId === target.chainGroupId)
        .sort((a, b) => a.chainOrder - b.chainOrder);
      if (siblings.length > 0) {
        siblings[0].chainUnlocked = true;
        for (const sib of siblings) {
          sib.chainActiveStep = siblings[0].chainOrder;
        }
      } else {
        chainBonus = Math.round(420 * this.getMultiplier());
        this.stats.chainSweeps += 1;
        if (!viaNova) this.novaCharge = Math.min(100, this.novaCharge + 22);
        this.#addImpactRing(target.x, target.y, '#FACC15', 110);
        this.#addFloatingText(target.x, target.y - 28, `1-2-3 FLICK CHAIN +${chainBonus}`, '#FACC15');
      }
    }

    // C) Glitch Node Orbiting Stratos Boss -> Check if Boss Hex Shield just SHATTERED!
    if (target.kind === 'glitch_node' && target.orbitCenter) {
      const boss = this.targets.find((t) => t.id === target.orbitCenter.id);
      if (boss) {
        const remainingGlitches = this.targets.filter((t) => t.kind === 'glitch_node' && t.orbitCenter?.id === boss.id).length;
        if (remainingGlitches === 0) {
          boss.bossShielded = false;
          this.screenShake = Math.max(this.screenShake, 11);
          this.#addImpactRing(boss.x, boss.y, '#FACC15', 190);
          this.#addFloatingText(boss.x, boss.y - 68, 'BOSS ARMOR SHATTERED · 2.2x CRIT CORE!', '#FACC15');
          this.#spawnShockwaveAt(boss.x, boss.y, 0.45);
          this.#emit('boss_armor_break', { x: boss.x, y: boss.y, pan: this.#panForX(boss.x) });
        }
      }
    }

    this.multiplier = this.getMultiplier();
    const critMult = (isBullseye ? 1.6 : 1.0) * (isPeekSnap ? 1.35 : 1.0);
    const points = Math.round(target.basePoints * critMult * this.multiplier) + chainBonus;
    this.score += points;

    let label = isBullseye ? `BULLSEYE +${points}` : `+${points}`;
    if (target.kind === 'threat_sniper') label = `COUNTER-SNIPE +${points}`;
    else if (target.kind === 'evasive_juker' && isBullseye) label = `STRAFE READ +${points}`;
    else if (isPeekSnap) label = `PEEK SNAP +${points}`;

    const popupColor = target.kind === 'threat_sniper'
      ? '#C084FC'
      : (isPeekSnap ? '#38BDF8' : (isBullseye ? '#FACC15' : target.color));
    this.#addFloatingText(target.x, target.y - 8, label, popupColor);
    this.#spawnBurst(target.x, target.y, popupColor, target.kind === 'stratos_boss' ? 36 : 16);
    if (isBullseye || target.kind === 'stratos_boss' || target.kind === 'threat_sniper' || isPeekSnap) {
      this.#addImpactRing(target.x, target.y, popupColor, target.radius * 2.3);
    }

    const eventType = target.kind === 'stratos_boss'
      ? 'boss_break'
      : (target.kind === 'threat_sniper'
        ? 'counter_snipe'
        : (target.kind === 'glitch_node'
          ? 'glitch_squash'
          : (isBullseye ? 'bullseye' : 'hit')));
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

    // Respawn Stage 2 Enraged Omega Boss if Stage 1 was destroyed with > 5s remaining!
    if (target.kind === 'stratos_boss' && this.remainingSec > 5) {
      this.#spawnStratosBoss(this.bossStage + 1);
    }

    return { hit: true, kind: target.kind, bullseye: isBullseye, peekSnap: isPeekSnap, destroyed: true, points };
  }

  #updateTargets(worldDt, rawDt) {
    const marginX = 92;
    const marginYTop = 128;
    const marginYBottom = 96;
    const heatSpeedScale = 1 + (this.heatLevel - 1) * 0.11;

    for (let i = this.targets.length - 1; i >= 0; i -= 1) {
      const t = this.targets[i];
      t.ageSec += worldDt;

      const wasOccluded = this.coverWalls.length > 0 && Boolean(isPointOccludedByWalls(t.x, t.y, this.coverWalls));

      // Evasive Juker A-D-A-D Counter-Strafe & Active Cursor-Avoidance Juke!
      if (t.kind === 'evasive_juker') {
        t.jukeTimerSec = (t.jukeTimerSec ?? 0.55) - worldDt;
        t.jukeCooldownSec = Math.max(0, (t.jukeCooldownSec ?? 0) - rawDt);
        const cursorDist = dist(this.cursor.x, this.cursor.y, t.x, t.y);
        const cursorThreat = !this.attractMode
          && cursorDist <= this.difficulty.cursorJukeRadius
          && cursorDist > t.radius * 0.55
          && t.jukeCooldownSec <= 0;

        if (cursorThreat || t.jukeTimerSec <= 0) {
          const baseSpd = Math.hypot(t.vx, t.vy) || (165 * this.difficulty.speedMult);
          let nextAngle;
          if (cursorThreat) {
            // Juke perpendicular / away from incoming crosshair!
            const awayAngle = Math.atan2(t.y - this.cursor.y, t.x - this.cursor.x);
            nextAngle = awayAngle + (this.rng.chance(0.5) ? 0.85 : -0.85);
            t.jukeCooldownSec = this.difficulty.id === 'nightmare' ? 0.44 : 0.62;
          } else {
            nextAngle = Math.atan2(t.vy, t.vx) + (this.rng.chance(0.5) ? 1.85 : -1.85);
          }
          t.vx = Math.cos(nextAngle) * baseSpd;
          t.vy = Math.sin(nextAngle) * (baseSpd * 0.78);
          t.jukeTimerSec = this.rng.range(0.42, 0.78);
          this.#spawnBurst(t.x, t.y, '#38BDF8', 5);
        }
      }

      // Threat Sniper Lock-On Laser Countdown!
      if (t.kind === 'threat_sniper' && !wasOccluded) {
        t.lockProgress = clamp((t.ageSec / t.sniperChargeSec), 0, 1);
        if (t.ageSec >= t.sniperChargeSec) {
          // Sniper Fires!
          this.targets.splice(i, 1);
          this.sniperBeams.push({
            x1: t.x,
            y1: t.y,
            x2: this.cursor.x,
            y2: this.cursor.y,
            dodged: this.cursor.dashActiveSec > 0,
            ttl: 0.32
          });

          if (this.cursor.dashActiveSec > 0) {
            const bonus = Math.round(210 * this.getMultiplier());
            this.score += bonus;
            this.aegisCharges = Math.min(this.maxAegisCharges, this.aegisCharges + 1);
            this.#addFloatingText(this.cursor.x, this.cursor.y - 18, `SNIPER DODGED +${bonus}`, '#38BDF8');
            this.#emit('shockwave_dodge', { bonus, dashed: true, pan: this.#panForX(t.x) });
          } else {
            this.stats.sniperHitsTaken += 1;
            this.combo = Math.floor(this.combo * 0.4);
            this.#adjustHeat(-24);
            this.#emit('sniper_zap', { x: t.x, y: t.y, pan: this.#panForX(t.x) });
            this.#applyAegisDamage('SNIPER ZAP · COUNTER-SNIPE FASTER!', this.cursor.x, this.cursor.y);
            if (this.finished) return;
          }
          continue;
        }
      }

      if (t.orbitCenter) {
        t.orbitAngle += t.orbitSpeed * heatSpeedScale * worldDt;
        t.x = clamp(t.orbitCenter.x + Math.cos(t.orbitAngle) * t.orbitRadius, marginX, ARENA_WIDTH - marginX);
        t.y = clamp(t.orbitCenter.y + Math.sin(t.orbitAngle) * (t.orbitRadius * 0.68), marginYTop, ARENA_HEIGHT - marginYBottom);
      } else {
        const moveScale = t.kind === 'stratos_boss' ? 1.0 : heatSpeedScale;
        t.x += t.vx * moveScale * worldDt;
        t.y += t.vy * moveScale * worldDt;
        if (t.waveAmp > 0) {
          t.y += Math.sin(t.ageSec * t.waveFreq) * t.waveAmp * worldDt;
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

      // Refresh Stratos Boss armor flag dynamically
      if (t.kind === 'stratos_boss') {
        t.bossShielded = this.targets.some((g) => g.kind === 'glitch_node' && g.orbitCenter?.id === t.id);
      }

      // Continuous tracking laser check for armored strafe shields (uses rawDt so player DPS isn't penalized during Bullet-Time!)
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
          const lockDps = this.cursor.isFiring ? 2.45 : 1.55;
          t.hp -= lockDps * rawDt;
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
        const expiredGroupId = t.chainGroupId;
        this.targets.splice(i, 1);
        if (expiredGroupId) {
          // Unlock next surviving chain node if node 1 expired
          const nextChain = this.targets
            .filter((sib) => sib.chainGroupId === expiredGroupId)
            .sort((a, b) => a.chainOrder - b.chainOrder)[0];
          if (nextChain) nextChain.chainUnlocked = true;
        }
        if (t.kind !== 'decoy_hazard' && t.kind !== 'stratos_boss') {
          this.combo = Math.max(0, this.combo - 1);
          this.#adjustHeat(-4);
        }
      }
    }
  }

  #updateShockwaves(worldDt) {
    if (this.phaseIndex >= 2 || this.mode.id === 'apm_30' || this.difficulty.id === 'nightmare') {
      this.shockwaveTimerSec -= worldDt;
      if (this.shockwaveTimerSec <= 0) {
        this.#spawnShockwave();
        if (this.rng.chance(this.difficulty.dualEmpChance)) {
          this.#spawnShockwave(); // Overlapping Crossfire EMP Ring on Pro/Nightmare!
        }
        const baseInterval = this.mode.id === 'apm_30' ? 2.7 : (this.phaseIndex === 2 ? 4.2 : 3.4);
        this.shockwaveTimerSec = baseInterval * this.difficulty.empIntervalMult;
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i -= 1) {
      const sw = this.shockwaves[i];
      if (sw.telegraphSec > 0) {
        sw.telegraphSec -= worldDt;
        continue;
      }

      sw.radius += sw.expandSpeed * worldDt;

      if (!sw.resolved) {
        const d = dist(this.cursor.x, this.cursor.y, sw.x, sw.y);
        if (Math.abs(d - sw.radius) <= 18) {
          sw.resolved = true;
          this.stats.shockwavesFaced += 1;
          if (this.cursor.dashActiveSec > 0) {
            this.stats.shockwavesDodged += 1;
            this.aegisCharges = Math.min(this.maxAegisCharges, this.aegisCharges + 1);
            this.novaCharge = Math.min(100, this.novaCharge + 14);
            const bonus = Math.round(180 * this.getMultiplier());
            this.score += bonus;
            this.#addImpactRing(this.cursor.x, this.cursor.y, '#38BDF8', 68);
            this.#addFloatingText(this.cursor.x, this.cursor.y - 16, `SKY-DASH DODGE +${bonus}`, '#38BDF8');
            this.#emit('shockwave_dodge', { bonus, dashed: true, pan: this.#panForX(this.cursor.x) });
          } else {
            this.combo = Math.floor(this.combo * 0.45);
            this.#adjustHeat(-20);
            this.#emit('shockwave_clip', { x: this.cursor.x, y: this.cursor.y, pan: this.#panForX(this.cursor.x) });
            this.#applyAegisDamage('EMP HIT · RMB / SPACE TO DASH!', this.cursor.x, this.cursor.y);
            if (this.finished) return;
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
    const x = this.rng.range(220, ARENA_WIDTH - 220);
    const y = this.rng.range(190, ARENA_HEIGHT - 160);
    this.#spawnShockwaveAt(x, y, 0.75 * this.difficulty.ttlMult + 0.18);
  }

  #spawnShockwaveAt(x, y, telegraphSec = 0.72) {
    this.shockwaves.push({
      id: this.nextEntityId++,
      x,
      y,
      radius: 26,
      maxRadius: 275,
      expandSpeed: (this.phaseIndex === 2 ? 198 : 230) * Math.min(1.35, this.difficulty.speedMult),
      telegraphSec,
      resolved: false
    });
  }

  #spawnThreatSniper() {
    if (this.targets.length >= this.difficulty.maxTargets) return;
    const x = this.rng.range(150, ARENA_WIDTH - 150);
    const y = this.rng.range(155, ARENA_HEIGHT - 140);
    if (this.coverWalls.length > 0 && isPointOccludedByWalls(x, y, this.coverWalls)) return;

    const r = Math.max(17, Math.round(25 * this.difficulty.sizeMult));
    const chargeSec = this.difficulty.sniperChargeSec;
    this.targets.push({
      id: this.nextEntityId++,
      kind: 'threat_sniper',
      x,
      y,
      vx: this.rng.range(-45, 45),
      vy: this.rng.range(-30, 30),
      waveAmp: 0,
      waveFreq: 1,
      radius: r,
      hp: 1,
      maxHp: 1,
      basePoints: 380,
      color: '#C084FC',
      sniperChargeSec: chargeSec,
      lockProgress: 0,
      spawnedAtSec: this.elapsedSec,
      ageSec: 0,
      ttlSec: chargeSec + 0.2,
      isOccluded: false,
      firstHitRecorded: false
    });
    this.#emit('sniper_lock', { x, y, pan: this.#panForX(x) });
  }

  #spawnFlickChainTrio() {
    if (this.targets.length + 3 > this.difficulty.maxTargets + 2) return;
    const groupId = this.nextChainGroupId++;
    const baseX = this.rng.range(250, ARENA_WIDTH - 360);
    const baseY = this.rng.range(200, ARENA_HEIGHT - 210);
    const r = Math.max(17, Math.round(24 * this.difficulty.sizeMult));
    const ttl = Math.max(2.1, 3.8 * this.difficulty.ttlMult);

    for (let step = 1; step <= 3; step += 1) {
      const offsetAngle = this.rng.range(-0.65, 0.65);
      const stepDist = (step - 1) * this.rng.range(105, 145);
      const nx = clamp(baseX + Math.cos(offsetAngle) * stepDist, 130, ARENA_WIDTH - 130);
      const ny = clamp(baseY + Math.sin(offsetAngle) * stepDist + (step === 2 ? -58 : 34), 150, ARENA_HEIGHT - 130);
      this.targets.push({
        id: this.nextEntityId++,
        kind: 'chain_relay',
        chainGroupId: groupId,
        chainOrder: step,
        chainActiveStep: 1,
        chainUnlocked: step === 1,
        x: nx,
        y: ny,
        vx: 0,
        vy: 0,
        waveAmp: 0,
        waveFreq: 1,
        radius: r,
        hp: 1,
        maxHp: 1,
        basePoints: 195 + step * 45,
        color: '#FACC15',
        spawnedAtSec: this.elapsedSec,
        ageSec: 0,
        ttlSec: ttl,
        isOccluded: false,
        firstHitRecorded: false
      });
    }
  }

  #spawnSplitterShards(originX, originY) {
    const r = Math.max(14, Math.round(18 * this.difficulty.sizeMult));
    const spd = 205 * Math.min(1.45, this.difficulty.speedMult);
    const baseAngle = this.rng.range(0, Math.PI * 2);
    for (let k = 0; k < 2; k += 1) {
      const a = baseAngle + k * Math.PI + this.rng.range(-0.28, 0.28);
      this.targets.push({
        id: this.nextEntityId++,
        kind: 'mini_shard',
        x: originX + Math.cos(a) * 16,
        y: originY + Math.sin(a) * 16,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * (spd * 0.8),
        waveAmp: 0,
        waveFreq: 1,
        radius: r,
        hp: 1,
        maxHp: 1,
        basePoints: 225,
        color: '#34D399',
        spawnedAtSec: this.elapsedSec,
        ageSec: 0,
        ttlSec: Math.max(1.4, 2.2 * this.difficulty.ttlMult),
        isOccluded: false,
        firstHitRecorded: false
      });
    }
  }

  #spawnStratosBoss(stage = 1) {
    this.bossSpawned = true;
    this.bossStage = stage;
    const cx = ARENA_WIDTH / 2;
    const cy = ARENA_HEIGHT * 0.46;
    const bossHp = (stage === 1 ? 6.5 : 8.5) * (this.difficulty.id === 'nightmare' ? 1.2 : 1.0);
    const boss = {
      id: this.nextEntityId++,
      kind: 'stratos_boss',
      label: stage > 1 ? 'OMEGA STRATOS CORE' : 'STRATOS NEXUS CORE',
      bossStage: stage,
      bossShielded: true,
      x: cx,
      y: cy,
      vx: (76 + stage * 18) * Math.min(1.4, this.difficulty.speedMult),
      vy: 34 * Math.min(1.4, this.difficulty.speedMult),
      waveAmp: 28,
      waveFreq: 2.3,
      radius: Math.max(42, Math.round(54 * Math.max(0.85, this.difficulty.sizeMult))),
      hp: bossHp,
      maxHp: bossHp,
      basePoints: stage > 1 ? 1450 : 950,
      color: '#00AEEF',
      spawnedAtSec: this.elapsedSec,
      ageSec: 0,
      ttlSec: 28,
      isOccluded: false,
      firstHitRecorded: false
    };
    this.targets.push(boss);

    const glitchCount = this.difficulty.bossGlitchCount + (stage > 1 ? 1 : 0);
    for (let k = 0; k < glitchCount; k += 1) {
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
        orbitRadius: 124,
        orbitAngle: (Math.PI * 2 * k) / glitchCount,
        orbitSpeed: (2.1 + (stage - 1) * 0.45) * Math.min(1.35, this.difficulty.speedMult),
        radius: Math.max(18, Math.round(24 * this.difficulty.sizeMult)),
        hp: 1,
        maxHp: 1,
        basePoints: 340,
        color: '#FACC15',
        spawnedAtSec: this.elapsedSec,
        ageSec: 0,
        ttlSec: 22,
        isOccluded: false,
        firstHitRecorded: false
      });
    }
  }

  #spawnWaveTargets(count = 1) {
    if (this.targets.length >= this.difficulty.maxTargets) return;

    for (let n = 0; n < count; n += 1) {
      if (this.targets.length >= this.difficulty.maxTargets) break;

      let x = this.rng.range(125, ARENA_WIDTH - 125);
      const y = this.rng.range(150, ARENA_HEIGHT - 125);
      const roll = this.rng.nextFloat();

      if (this.coverWalls.length > 0 && this.rng.chance(0.55)) {
        const wall = this.rng.pick(this.coverWalls);
        x = wall.x + wall.w / 2;
      }

      let spec;
      const isElevated = this.difficulty.id !== 'varsity' || this.heatLevel >= 2;

      if (this.mode.id === 'apm_30' && this.phaseIndex <= 2) {
        if (isElevated && roll < 0.24) {
          spec = { kind: 'evasive_juker', radius: 25, hp: 1, speed: 175, basePoints: 310, ttlSec: 2.9, color: '#38BDF8', waveAmp: 20 };
        } else if (isElevated && roll < 0.40) {
          spec = { kind: 'splitter_core', radius: 29, hp: 1, speed: 125, basePoints: 240, ttlSec: 3.2, color: '#34D399', waveAmp: 25 };
        } else if (roll < 0.70) {
          spec = { kind: 'micro_flick', radius: 24, hp: 1, speed: 165, basePoints: 245, ttlSec: 3.0, color: '#E0F7FF', waveAmp: 45 };
        } else {
          spec = { kind: 'sky_orb', radius: 31, hp: 1, speed: 135, basePoints: 180, ttlSec: 3.3, color: '#00AEEF', waveAmp: 35 };
        }
      } else if (this.phaseIndex === 1) {
        if (roll < 0.13 && this.targets.filter((t) => t.kind === 'decoy_hazard').length <= (this.difficulty.id === 'nightmare' ? 1 : 0)) {
          spec = { kind: 'decoy_hazard', radius: 30, hp: 1, speed: 45, basePoints: 0, ttlSec: 2.6, color: '#EF4444' };
        } else if (isElevated && roll < 0.34) {
          spec = { kind: 'evasive_juker', radius: 26, hp: 1, speed: 162, basePoints: 295, ttlSec: 3.2, color: '#38BDF8' };
        } else if (isElevated && roll < 0.48) {
          spec = { kind: 'splitter_core', radius: 30, hp: 1, speed: 108, basePoints: 230, ttlSec: 3.6, color: '#34D399' };
        } else if (roll < 0.68) {
          spec = { kind: 'micro_flick', radius: 22, hp: 1, speed: this.coverWalls.length > 0 ? 155 : 112, basePoints: 235, ttlSec: 3.4, color: '#E0F7FF' };
        } else {
          spec = { kind: 'sky_orb', radius: 33, hp: 1, speed: this.coverWalls.length > 0 ? 138 : 82, basePoints: 155, ttlSec: 4.0, color: '#00AEEF' };
        }
      } else if (this.phaseIndex === 2) {
        if (roll < 0.36) {
          spec = { kind: 'strafe_shield', radius: 37, hp: 2.2, speed: 154, basePoints: 295, ttlSec: 5.0, color: '#38BDF8', waveAmp: 55 };
        } else if (roll < 0.56) {
          spec = { kind: 'evasive_juker', radius: 25, hp: 1, speed: 178, basePoints: 315, ttlSec: 3.1, color: '#38BDF8', waveAmp: 30 };
        } else if (roll < 0.70) {
          spec = { kind: 'splitter_core', radius: 29, hp: 1, speed: 132, basePoints: 250, ttlSec: 3.4, color: '#34D399' };
        } else if (roll < 0.82) {
          spec = { kind: 'decoy_hazard', radius: 29, hp: 1, speed: 62, basePoints: 0, ttlSec: 2.4, color: '#EF4444' };
        } else {
          spec = { kind: 'sky_orb', radius: 29, hp: 1, speed: 128, basePoints: 180, ttlSec: 3.5, color: '#00AEEF' };
        }
      } else {
        if (roll < 0.38) {
          spec = { kind: 'glitch_node', radius: 24, hp: 1, speed: 188, basePoints: 325, ttlSec: 3.2, color: '#FF318C', waveAmp: 70 };
        } else if (roll < 0.62) {
          spec = { kind: 'evasive_juker', radius: 24, hp: 1, speed: 195, basePoints: 335, ttlSec: 2.9, color: '#38BDF8', waveAmp: 45 };
        } else if (roll < 0.82) {
          spec = { kind: 'strafe_shield', radius: 34, hp: 2.0, speed: 168, basePoints: 305, ttlSec: 4.4, color: '#38BDF8', waveAmp: 60 };
        } else {
          spec = { kind: 'splitter_core', radius: 27, hp: 1, speed: 155, basePoints: 275, ttlSec: 3.0, color: '#34D399' };
        }
      }

      const angle = this.coverWalls.length > 0
        ? (this.rng.chance(0.5) ? this.rng.range(-0.45, 0.45) : this.rng.range(Math.PI - 0.45, Math.PI + 0.45))
        : this.rng.range(0, Math.PI * 2);

      const scaledSpeed = spec.speed * this.difficulty.speedMult;
      const scaledRadius = spec.kind === 'decoy_hazard'
        ? spec.radius
        : Math.max(15, Math.round(spec.radius * this.difficulty.sizeMult));
      const scaledTtl = spec.kind === 'decoy_hazard'
        ? spec.ttlSec
        : Math.max(1.55, Number((spec.ttlSec * this.difficulty.ttlMult).toFixed(2)));

      const occludedAtSpawn = this.coverWalls.length > 0 && Boolean(isPointOccludedByWalls(x, y, this.coverWalls));

      this.targets.push({
        id: this.nextEntityId++,
        kind: spec.kind,
        x,
        y,
        vx: Math.cos(angle) * scaledSpeed,
        vy: Math.sin(angle) * (scaledSpeed * 0.65),
        waveAmp: spec.waveAmp || 0,
        waveFreq: this.rng.range(2.4, 4.1),
        radius: scaledRadius,
        hp: spec.hp,
        maxHp: spec.hp,
        basePoints: spec.basePoints,
        color: spec.color,
        jukeTimerSec: 0.55,
        jukeCooldownSec: 0,
        spawnedAtSec: this.elapsedSec,
        ageSec: 0,
        ttlSec: scaledTtl,
        isOccluded: occludedAtSpawn,
        emergedFromCover: false,
        lastUnoccludedAtSec: this.elapsedSec,
        isTrackingLocked: false,
        firstHitRecorded: false
      });
    }
  }

  #stepAttractBot(dt) {
    if (this.novaCharge >= 100) {
      this.triggerSkyNova();
    }

    for (const sw of this.shockwaves) {
      if (sw.telegraphSec <= 0 && !sw.resolved) {
        const d = dist(this.cursor.x, this.cursor.y, sw.x, sw.y);
        if (Math.abs(d - sw.radius) < 28 && this.cursor.dashCooldownSec <= 0) {
          this.triggerDash(this.cursor.x + 120, this.cursor.y - 60);
        }
      }
    }

    const validTargets = this.targets.filter(
      (t) => t.kind !== 'decoy_hazard' && !t.isOccluded && t.chainUnlocked !== false
    );
    if (validTargets.length === 0) return;

    let chosen = validTargets.find((t) => t.id === this.botState.targetId);
    if (!chosen) {
      // Prioritize Threat Snipers -> Orbiting Glitch Bugs -> Unlocked Flick Chains -> High-value targets
      chosen = validTargets.sort((a, b) => {
        const pa = a.kind === 'threat_sniper' ? 9999 : (a.kind === 'glitch_node' ? 5000 : a.basePoints);
        const pb = b.kind === 'threat_sniper' ? 9999 : (b.kind === 'glitch_node' ? 5000 : b.basePoints);
        return pb - pa;
      })[0];
      this.botState.targetId = chosen.id;
    }

    const lerpRate = clamp(dt * 11.5, 0, 1);
    this.setCursor(
      this.cursor.x + (chosen.x - this.cursor.x) * lerpRate,
      this.cursor.y + (chosen.y - this.cursor.y) * lerpRate
    );
    this.setFiring(chosen.kind === 'strafe_shield');

    this.botState.fireCooldownSec -= dt;
    const d = dist(this.cursor.x, this.cursor.y, chosen.x, chosen.y);
    if (d <= chosen.radius * 0.70 && this.botState.fireCooldownSec <= 0) {
      this.fireShot(this.cursor.x, this.cursor.y);
      this.botState.fireCooldownSec = chosen.kind === 'stratos_boss' ? 0.15 : 0.22;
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
