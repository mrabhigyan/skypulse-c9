import test from 'node:test';
import assert from 'node:assert/strict';

import { createSeededRng, hashSeedString, getDailyBoothSeed } from '../src/engine/prng.js';
import { SkyPulseArena } from '../src/engine/arena.js';
import { evaluateMatchTelemetry, computeMedian } from '../src/engine/telemetry.js';

test('deterministic tournament seed PRNG produces identical target sequences on two booth stations', () => {
  const rngA = createSeededRng('C9-GDC-FINALS');
  const rngB = createSeededRng('C9-GDC-FINALS');
  const seqA = Array.from({ length: 12 }, () => rngA.nextFloat());
  const seqB = Array.from({ length: 12 }, () => rngB.nextFloat());
  assert.deepEqual(seqA, seqB);
  assert.equal(hashSeedString('c9-gdc-finals'), hashSeedString('C9-GDC-FINALS'));
  assert.match(getDailyBoothSeed(new Date('2026-12-24T10:00:00Z')), /^C9-BOOTH-20261224$/);

  const arena1 = new SkyPulseArena({ seed: 'C9-GDC-FINALS', mode: 'combine_75' });
  const arena2 = new SkyPulseArena({ seed: 'C9-GDC-FINALS', mode: 'combine_75' });
  arena1.step(0.016);
  arena2.step(0.016);
  assert.deepEqual(
    arena1.targets.map((t) => ({ kind: t.kind, x: t.x, y: t.y })),
    arena2.targets.map((t) => ({ kind: t.kind, x: t.x, y: t.y }))
  );
});

test('hitscan bullseye crit, 3-kill Sky-Surge Overdrive, and crimson decoy penalty operate accurately', () => {
  const arena = new SkyPulseArena({ seed: 'C9-HITSCAN-SPEC', mode: 'combine_75' });
  arena.targets = [
    { id: 101, kind: 'sky_orb', x: 300, y: 300, vx: 0, vy: 0, waveAmp: 0, waveFreq: 1, radius: 34, hp: 1, maxHp: 1, basePoints: 150, color: '#00AEEF', spawnedAtSec: 0, ageSec: 0.18, ttlSec: 4, firstHitRecorded: false },
    { id: 102, kind: 'micro_flick', x: 420, y: 300, vx: 0, vy: 0, waveAmp: 0, waveFreq: 1, radius: 24, hp: 1, maxHp: 1, basePoints: 230, color: '#E0F7FF', spawnedAtSec: 0, ageSec: 0.2, ttlSec: 4, firstHitRecorded: false },
    { id: 103, kind: 'glitch_node', x: 540, y: 300, vx: 0, vy: 0, waveAmp: 0, waveFreq: 1, radius: 24, hp: 1, maxHp: 1, basePoints: 320, color: '#FF318C', spawnedAtSec: 0, ageSec: 0.22, ttlSec: 4, firstHitRecorded: false },
    { id: 104, kind: 'decoy_hazard', x: 660, y: 300, vx: 0, vy: 0, waveAmp: 0, waveFreq: 1, radius: 30, hp: 1, maxHp: 1, basePoints: 0, color: '#EF4444', spawnedAtSec: 0, ageSec: 0.2, ttlSec: 3, firstHitRecorded: false }
  ];

  arena.elapsedSec = 0.21;
  const r1 = arena.fireShot(300, 300); // exact center -> bullseye
  assert.equal(r1.hit, true);
  assert.equal(r1.bullseye, true);
  assert.ok(r1.points >= 240);

  arena.elapsedSec = 0.45;
  arena.fireShot(420, 300);
  arena.elapsedSec = 0.72;
  arena.fireShot(540, 300); // 3rd kill within 0.95s -> triggers 2.5x Sky-Surge!

  assert.equal(arena.stats.skySurgesTriggered, 1);
  assert.ok(arena.skySurgeRemainingSec > 3.5);
  assert.ok(arena.getMultiplier() >= 2.5);

  // Hitting crimson decoy resets combo and Sky-Surge cleanly
  const scoreBeforeDecoy = arena.score;
  const decoyRes = arena.fireShot(660, 300);
  assert.equal(decoyRes.kind, 'decoy_hazard');
  assert.equal(arena.combo, 0);
  assert.equal(arena.skySurgeRemainingSec, 0);
  assert.equal(arena.score, scoreBeforeDecoy - 140);
});

test('3-phase progression, Stratos Boss spawn, Sky-Dash blink i-frames, and 30s/75s match completion work cleanly', () => {
  const arena = new SkyPulseArena({ seed: 'C9-FULL-LOOP', mode: 'lightning_30', callsign: 'ABHI', attractMode: true });

  // Advance across all 3 phases (30s total at 30ms ticks)
  let sawPhase2 = false;
  let sawPhase3 = false;
  let sawMatchComplete = false;

  for (let tick = 0; tick < 1050 && !arena.finished; tick += 1) {
    const evs = arena.step(0.03);
    if (evs.some((e) => e.type === 'phase_change' && e.phaseIndex === 2)) sawPhase2 = true;
    if (evs.some((e) => e.type === 'phase_change' && e.phaseIndex === 3)) sawPhase3 = true;
    if (evs.some((e) => e.type === 'match_complete')) sawMatchComplete = true;
  }

  assert.equal(sawPhase2, true);
  assert.equal(sawPhase3, true);
  assert.equal(arena.bossSpawned, true);
  assert.equal(sawMatchComplete, true);
  assert.equal(arena.finished, true);

  const summary = arena.getSummary();
  assert.equal(summary.callsign, 'ABHI');
  assert.ok(summary.score > 0, 'Autonomous attract bot should score points across a full match');
  assert.ok(summary.skyRating >= 250 && summary.skyRating <= 9999);
});

test('Sky-Dash phase blink grants EMP shockwave dodge bonus and enforces cooldown', () => {
  const arena = new SkyPulseArena({ seed: 'C9-DASH', mode: 'combine_75' });
  arena.setCursor(500, 360);
  const firstDash = arena.triggerDash(620, 360);
  assert.equal(firstDash, true);
  assert.equal(arena.triggerDash(700, 360), false, 'Immediate second dash must respect cooldown');

  // Place active shockwave ring directly crossing cursor while dash i-frames are active
  arena.shockwaves.push({
    id: 999,
    x: arena.cursor.x - 95,
    y: arena.cursor.y,
    radius: 90,
    maxRadius: 250,
    expandSpeed: 200,
    telegraphSec: 0,
    resolved: false
  });
  const evs = arena.step(0.03);
  assert.equal(evs.some((e) => e.type === 'shockwave_dodge' && e.dashed === true), true);
  assert.equal(arena.stats.shockwavesDodged, 1);
});

test('esports biomechanics telemetry computes median reaction ms, 5-axis radar, and pro tier classifications', () => {
  assert.equal(computeMedian([240, 180, 210, 195, 205]), 205);

  const proReport = evaluateMatchTelemetry({
    score: 108200,
    shotsFired: 64,
    shotsHit: 59,
    bullseyes: 26,
    decoysHit: 0,
    targetsCleared: 56,
    trackingTicksPossible: 120,
    trackingTicksLocked: 104,
    shockwavesFaced: 5,
    shockwavesDodged: 5,
    skySurgesTriggered: 4,
    glitchNodesSquashed: 7,
    peakCombo: 38,
    durationSec: 75,
    reactionSamplesMs: [176, 184, 191, 188, 196]
  });

  assert.equal(proReport.tier.id, 'C9_CHAMPIONSHIP');
  assert.equal(proReport.medianReactionMs, 188);
  assert.ok(proReport.radar.flickSpeed >= 90);
  assert.ok(proReport.radar.precision >= 80);
});
