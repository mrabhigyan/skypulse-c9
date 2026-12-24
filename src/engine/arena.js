/**
 * SkyPulse C9 — Deterministic 3-Phase Esports Booth Arena Engine
 *
 * Pure ES module (zero DOM dependencies) running in a 1280x720 virtual arena
 * so all physics, hitscan geometry, EMP dodge checks, and scoring can be
 * verified deterministically under `node --test` and rendered at 60-144 FPS.
 */

import { createSeededRng, getDailyBoothSeed } from './prng.js';
import { evaluateMatchTelemetry } from './telemetry.js';

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;

export const GAME_MODES = Object.freeze({
  combine_75: {
    id: 'combine_75',
    label: '75s Booth Combine',
    durationSec: 75,
    phaseEnds: [25, 50, 75]
  },
  clutch_45: {
    id: 'clutch_45',
    label: '45s Pro Clutch Blitz',
    durationSec: 45,
    phaseEnds: [10, 22, 45]
  },
  lightning_30: {
    id: 'lightning_30',
    label: '30s Lightning Queue',
    durationSec: 30,
    phaseEnds: [10, 20, 30]
  }
});

export const PHASES = Object.freeze([
  {
    index: 1,
    id: 'SKY_FLICK',
    title: 'PHASE 1 · SKY FLICK & MICRO-ADJUST',
    subtitle: 'Snap to Sky Orbs · Inner ring = 2x Bullseye Crit · Avoid Crimson Decoys',
    accent: '#00AEEF'
  },
  {
    index: 2,
    id: 'STRAFE_TRACK',
    title: 'PHASE 2 · STRAFE TRACK & EMP DODGE',
    subtitle: 'Hold/Tap beam on Armored Strafe Shields · Right-Click or SPACE to Sky-Dash EMP rings',
    accent: '#38BDF8'
  },
  {
    index: 3,
    id: 'CLUTCH_OVERTIME',
    title: 'PHASE 3 · CLUTCH OVERTIME: 0-DAY GLITCH BOSS',
    subtitle: 'Squash Golden 0-Day Glitch Nodes & Stratos Core · 3 rapid clears = 2.5x SKY-SURGE!',
    accent: '#FF318C'
  }
]);

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

export class SkyPulseArena {
  constructor(options = {}) {
    this.configure(options);
  }

  configure(options = {}) {
    const modeKey = GAME_MODES[options.mode] ? options.mode : 'combine_75';
    this.mode = GAME_MODES[modeKey];
    this.seed = String(options.seed || getDailyBoothSeed()).trim().toUpperCase();
    this.callsign = String(options.callsign || 'C9FAN').trim().toUpperCase().slice(0, 12) || 'C9FAN';
    this.attractMode = Boolean(options.attractMode);
    this.reset();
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
    this.floatingTexts = [];
    this.particles = [];
    this.events = [];

    this.score = 0;
    this.combo = 0;
    this.peakCombo = 0;
    this.multiplier = 1;
    this.skySurgeRemainingSec = 0;
    this.recentKillTimestamps = [];
    this.lastEngageSec = 0;
    this.screenShake = 0;
    this.bossSpawned = false;

    this.spawnTimerSec = 0.15;
    this.shockwaveTimerSec = 3.2;

    this.stats = {
      shotsFired: 0,
      shotsHit: 0,
      bullseyes: 0,
      decoysHit: 0,
      targetsCleared: 0,
      trackingTicksPossible: 0,
      trackingTicksLocked: 0,
      shockwavesFaced: 0,
      shockwavesDodged: 0,
      skySurgesTriggered: 0,
      glitchNodesSquashed: 0,
      bossesCleared: 0,
      reactionSamplesMs: []
    };

    this.botState = {
      targetId: null,
      fireCooldownSec: 0.18,
      aimJitterRad: 0
    };

    // Spawn initial opening targets immediately so frame 1 is engaging
    this.#spawnWaveTargets(3);
  }

  getCurrentPhase() {
    return PHASES[this.phaseIndex - 1] || PHASES[0];
  }

  getMultiplier() {
    const comboMult = 1 + Math.min(4, Math.floor(this.combo / 4)) * 0.25;
    const surgeMult = this.skySurgeRemainingSec > 0 ? 2.5 : 1.0;
    return Number((comboMult * surgeMult).toFixed(2));
  }

  setCursor(x, y) {
    this.cursor.x = clamp(Number(x) || 0, 24, ARENA_WIDTH - 24);
    this.cursor.y = clamp(Number(y) || 0, 24, ARENA_HEIGHT - 24);
  }

  setFiring(isFiring) {
    this.cursor.isFiring = Boolean(isFiring);
  }

  /**
   * Triggers Sky-Dash phase-invulnerability blink (Right-Click or Spacebar).
   */
  triggerDash(targetX = this.cursor.x, targetY = this.cursor.y) {
    if (this.finished || this.cursor.dashCooldownSec > 0) return false;

    const prevX = this.cursor.x;
    const prevY = this.cursor.y;
    const dx = targetX - prevX;
    const dy = targetY - prevY;
    const len = Math.hypot(dx, dy);

    if (len > 12) {
      const step = Math.min(175, len);
      this.setCursor(prevX + (dx / len) * step, prevY + (dy / len) * step);
    }

    this.cursor.dashActiveSec = 0.48;
    this.cursor.dashCooldownSec = 1.65;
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

    this.#emit('dash', { x: this.cursor.x, y: this.cursor.y });
    this.#spawnBurst(this.cursor.x, this.cursor.y, '#00AEEF', 14);
    return true;
  }

  /**
   * Fires an instant hitscan shot at (x, y). Returns hit summary object.
   */
  fireShot(x = this.cursor.x, y = this.cursor.y) {
    if (this.finished) return { hit: false };
    this.setCursor(x, y);
    this.stats.shotsFired += 1;

    // Evaluate topmost overlapping target (reverse spawn order, prioritizing non-boss nodes over boss hull)
    let hitTarget = null;
    let hitDist = Infinity;

    for (let i = this.targets.length - 1; i >= 0; i -= 1) {
      const t = this.targets[i];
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
      this.#emit('miss', { x: this.cursor.x, y: this.cursor.y });
      return { hit: false };
    }

    if (hitTarget.kind === 'decoy_hazard') {
      this.stats.decoysHit += 1;
      this.combo = 0;
      this.skySurgeRemainingSec = 0;
      this.multiplier = this.getMultiplier();
      this.score = Math.max(0, this.score - 140);
      this.screenShake = Math.max(this.screenShake, 9);
      this.#removeTarget(hitTarget.id);
      this.#addFloatingText(hitTarget.x, hitTarget.y, 'DECOY -140', '#EF4444');
      this.#spawnBurst(hitTarget.x, hitTarget.y, '#EF4444', 18);
      this.#emit('decoy_hit', { x: hitTarget.x, y: hitTarget.y });
      return { hit: true, kind: 'decoy_hazard', bullseye: false, points: -140 };
    }

    this.stats.shotsHit += 1;
    if (!hitTarget.firstHitRecorded) {
      hitTarget.firstHitRecorded = true;
      const refSec = Math.max(hitTarget.spawnedAtSec, this.lastEngageSec);
      const reactionMs = Math.round(clamp((this.elapsedSec - refSec) * 1000, 105, 2200));
      this.stats.reactionSamplesMs.push(reactionMs);
      this.lastEngageSec = this.elapsedSec;
    }

    const isBullseye = hitDist <= hitTarget.radius * 0.4;
    const damage = isBullseye ? 1.5 : 1.0;
    hitTarget.hp -= damage;

    if (hitTarget.hp <= 0.01) {
      return this.#completeTargetKill(hitTarget, isBullseye);
    }

    // Armored target chip damage
    const chipPoints = Math.round(45 * this.getMultiplier());
    this.score += chipPoints;
    this.#spawnBurst(this.cursor.x, this.cursor.y, hitTarget.color, 7);
    this.#emit('shield_tick', { x: hitTarget.x, y: hitTarget.y, kind: hitTarget.kind });
    return { hit: true, kind: hitTarget.kind, bullseye: isBullseye, destroyed: false, points: chipPoints };
  }

  /**
   * Advances deterministic physics by `dtSec` (clamped for tab-blur safety).
   */
  step(rawDtSec) {
    if (this.finished) return this.events;
    this.events.length = 0;

    const dt = clamp(Number(rawDtSec) || 0, 0, 0.05);
    if (dt <= 0) return this.events;

    this.elapsedSec += dt;
    this.remainingSec = Math.max(0, this.mode.durationSec - this.elapsedSec);

    // Phase progression check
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

    // Cooldowns & buffs
    this.cursor.dashCooldownSec = Math.max(0, this.cursor.dashCooldownSec - dt);
    this.cursor.dashActiveSec = Math.max(0, this.cursor.dashActiveSec - dt);
    this.skySurgeRemainingSec = Math.max(0, this.skySurgeRemainingSec - dt);
    this.screenShake = Math.max(0, this.screenShake - dt * 24);
    this.multiplier = this.getMultiplier();

    // Update dash trails, particles, floating score popups
    for (let i = this.cursor.dashTrail.length - 1; i >= 0; i -= 1) {
      this.cursor.dashTrail[i].ttl -= dt;
      if (this.cursor.dashTrail[i].ttl <= 0) this.cursor.dashTrail.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      ft.y -= 36 * dt;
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

    // Update targets + continuous laser tracking on strafe_shield targets
    this.#updateTargets(dt);

    // Update EMP Shockwaves in Phase 2 & 3
    this.#updateShockwaves(dt);

    // Spawn cadence (with 0.22s minimum respawn floor so rapid clears stay balanced)
    this.spawnTimerSec -= dt;
    const minActive = this.phaseIndex === 1 ? 3 : (this.phaseIndex === 2 ? 4 : 5);
    const activeNonDecoys = this.targets.filter((t) => t.kind !== 'decoy_hazard').length;
    if (this.spawnTimerSec <= 0 || (activeNonDecoys < minActive && this.spawnTimerSec <= 0.22)) {
      this.#spawnWaveTargets(1);
      const baseCadence = this.phaseIndex === 1 ? 0.68 : (this.phaseIndex === 2 ? 0.60 : 0.46);
      this.spawnTimerSec = activeNonDecoys < minActive
        ? 0.24
        : baseCadence * this.rng.range(0.82, 1.15);
    }

    // Autonomous AI Attract Bot when in kiosk attract loop
    if (this.attractMode) {
      this.#stepAttractBot(dt);
    }

    // End of round check
    if (this.elapsedSec >= this.mode.durationSec) {
      this.finished = true;
      this.remainingSec = 0;
      const summary = this.getSummary();
      this.#emit('match_complete', summary);
    }

    return this.events;
  }

  getSummary() {
    const report = evaluateMatchTelemetry({
      ...this.stats,
      score: this.score,
      peakCombo: this.peakCombo,
      durationSec: this.mode.durationSec
    });
    return {
      callsign: this.callsign,
      modeId: this.mode.id,
      modeLabel: this.mode.label,
      seed: this.seed,
      durationSec: this.mode.durationSec,
      completedAtIso: new Date().toISOString(),
      ...report
    };
  }

  getLiveSnapshot() {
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

    // Check 3-kill Sky-Surge Overdrive window (within 0.95s)
    this.recentKillTimestamps.push(this.elapsedSec);
    this.recentKillTimestamps = this.recentKillTimestamps.filter((ts) => this.elapsedSec - ts <= 0.95);
    if (this.recentKillTimestamps.length >= 3 && this.skySurgeRemainingSec <= 0.1) {
      this.skySurgeRemainingSec = 4.2;
      this.stats.skySurgesTriggered += 1;
      this.screenShake = Math.max(this.screenShake, 8);
      this.#addFloatingText(ARENA_WIDTH / 2, 118, 'SKY-SURGE 2.5x OVERDRIVE!', '#00AEEF');
      this.#emit('sky_surge', { combo: this.combo });
    }

    this.multiplier = this.getMultiplier();
    const critMult = isBullseye ? 1.6 : 1.0;
    const points = Math.round(target.basePoints * critMult * this.multiplier);
    this.score += points;

    const label = isBullseye ? `BULLSEYE +${points}` : `+${points}`;
    const popupColor = isBullseye ? '#FACC15' : target.color;
    this.#addFloatingText(target.x, target.y - 8, label, popupColor);
    this.#spawnBurst(target.x, target.y, popupColor, target.kind === 'stratos_boss' ? 32 : 16);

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
      bullseye: isBullseye
    });

    // Respawn orbiting glitch nodes if boss was cleared while overtime remains
    if (target.kind === 'stratos_boss' && this.remainingSec > 5) {
      this.#spawnWaveTargets(3);
    }

    return { hit: true, kind: target.kind, bullseye: isBullseye, destroyed: true, points };
  }

  #updateTargets(dt) {
    const marginX = 92;
    const marginYTop = 128;
    const marginYBottom = 96;

    for (let i = this.targets.length - 1; i >= 0; i -= 1) {
      const t = this.targets[i];
      t.ageSec += dt;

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

      // Continuous tracking laser check for armored strafe shields
      if (t.kind === 'strafe_shield') {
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
          // Passive laser lock drains shield smoothly even without click spamming (accessible one-hand booth play!)
          const lockDps = this.cursor.isFiring ? 2.35 : 1.45;
          t.hp -= lockDps * dt;
          if (t.hp <= 0.01) {
            this.stats.shotsFired += 1;
            this.stats.shotsHit += 1;
            this.#completeTargetKill(t, d <= t.radius * 0.42);
            continue;
          }
        }
      }

      // Expire timed targets
      if (t.ageSec >= t.ttlSec) {
        this.targets.splice(i, 1);
        if (t.kind !== 'decoy_hazard' && t.kind !== 'stratos_boss') {
          this.combo = Math.max(0, this.combo - 1);
        }
      }
    }
  }

  #updateShockwaves(dt) {
    if (this.phaseIndex >= 2) {
      this.shockwaveTimerSec -= dt;
      if (this.shockwaveTimerSec <= 0) {
        this.#spawnShockwave();
        this.shockwaveTimerSec = this.phaseIndex === 2 ? 4.4 : 3.7;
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
        const bandHalfWidth = 18;
        if (Math.abs(d - sw.radius) <= bandHalfWidth) {
          sw.resolved = true;
          this.stats.shockwavesFaced += 1;
          if (this.cursor.dashActiveSec > 0) {
            this.stats.shockwavesDodged += 1;
            const bonus = Math.round(160 * this.getMultiplier());
            this.score += bonus;
            this.#addFloatingText(this.cursor.x, this.cursor.y - 16, `SKY-DASH DODGE +${bonus}`, '#38BDF8');
            this.#emit('shockwave_dodge', { bonus, dashed: true });
          } else {
            // Non-lethal shield graze: halves combo instead of ending session
            this.combo = Math.floor(this.combo * 0.5);
            this.screenShake = Math.max(this.screenShake, 7);
            this.#addFloatingText(this.cursor.x, this.cursor.y - 16, 'EMP GRAZE · RIGHT-CLICK TO DASH', '#F59E0B');
            this.#emit('shockwave_clip', { x: this.cursor.x, y: this.cursor.y });
          }
        }
      }

      if (sw.radius >= sw.maxRadius) {
        if (!sw.resolved) {
          this.stats.shockwavesFaced += 1;
          this.stats.shockwavesDodged += 1;
          const bonus = 90;
          this.score += bonus;
          this.#emit('shockwave_dodge', { bonus, dashed: false });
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
      firstHitRecorded: false
    };
    this.targets.push(boss);

    // Spawn 3 orbiting Golden 0-Day Glitch nodes around the boss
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
        firstHitRecorded: false
      });
    }
  }

  #spawnWaveTargets(count = 1) {
    if (this.targets.length >= 10) return;

    for (let n = 0; n < count; n += 1) {
      if (this.targets.length >= 10) break;

      const x = this.rng.range(125, ARENA_WIDTH - 125);
      const y = this.rng.range(150, ARENA_HEIGHT - 125);
      const roll = this.rng.nextFloat();

      let spec;
      if (this.phaseIndex === 1) {
        if (roll < 0.13 && this.targets.filter((t) => t.kind === 'decoy_hazard').length === 0) {
          spec = { kind: 'decoy_hazard', radius: 30, hp: 1, speed: 35, basePoints: 0, ttlSec: 2.6, color: '#EF4444' };
        } else if (roll < 0.42) {
          spec = { kind: 'micro_flick', radius: 22, hp: 1, speed: 105, basePoints: 230, ttlSec: 3.4, color: '#E0F7FF' };
        } else {
          spec = { kind: 'sky_orb', radius: 33, hp: 1, speed: 75, basePoints: 150, ttlSec: 4.0, color: '#00AEEF' };
        }
      } else if (this.phaseIndex === 2) {
        if (roll < 0.46) {
          spec = { kind: 'strafe_shield', radius: 38, hp: 2.2, speed: 150, basePoints: 290, ttlSec: 5.2, color: '#38BDF8', waveAmp: 55 };
        } else if (roll < 0.6) {
          spec = { kind: 'decoy_hazard', radius: 29, hp: 1, speed: 55, basePoints: 0, ttlSec: 2.4, color: '#EF4444' };
        } else {
          spec = { kind: 'sky_orb', radius: 30, hp: 1, speed: 118, basePoints: 175, ttlSec: 3.6, color: '#00AEEF' };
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

      const angle = this.rng.range(0, Math.PI * 2);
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
        isTrackingLocked: false,
        firstHitRecorded: false
      });
    }
  }

  #stepAttractBot(dt) {
    // Auto Sky-Dash if an active shockwave ring approaches the bot cursor
    for (const sw of this.shockwaves) {
      if (sw.telegraphSec <= 0 && !sw.resolved) {
        const d = dist(this.cursor.x, this.cursor.y, sw.x, sw.y);
        if (Math.abs(d - sw.radius) < 28 && this.cursor.dashCooldownSec <= 0) {
          this.triggerDash(this.cursor.x + 120, this.cursor.y - 60);
        }
      }
    }

    const validTargets = this.targets.filter((t) => t.kind !== 'decoy_hazard');
    if (validTargets.length === 0) return;

    // Pick priority target (glitch_node > strafe_shield > micro_flick > sky_orb > boss)
    let chosen = validTargets.find((t) => t.id === this.botState.targetId);
    if (!chosen) {
      chosen = validTargets.sort((a, b) => b.basePoints - a.basePoints)[0];
      this.botState.targetId = chosen.id;
      this.botState.aimJitterRad = this.rng.range(-0.25, 0.25);
    }

    const lerpRate = clamp(dt * 10.5, 0, 1);
    const nx = this.cursor.x + (chosen.x - this.cursor.x) * lerpRate;
    const ny = this.cursor.y + (chosen.y - this.cursor.y) * lerpRate;
    this.setCursor(nx, ny);
    this.setFiring(chosen.kind === 'strafe_shield');

    this.botState.fireCooldownSec -= dt;
    const d = dist(this.cursor.x, this.cursor.y, chosen.x, chosen.y);
    if (d <= chosen.radius * 0.72 && this.botState.fireCooldownSec <= 0) {
      this.fireShot(this.cursor.x, this.cursor.y);
      this.botState.fireCooldownSec = chosen.kind === 'stratos_boss' ? 0.16 : 0.24;
    }
  }

  #removeTarget(id) {
    const idx = this.targets.findIndex((t) => t.id === id);
    if (idx !== -1) this.targets.splice(idx, 1);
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
