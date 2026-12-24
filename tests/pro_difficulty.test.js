import test from 'node:test';
import assert from 'node:assert/strict';

import { SkyPulseArena, DIFFICULTY_TIERS } from '../src/engine/arena.js';

test('difficulty tiers (varsity, pro, nightmare) scale target hitboxes, velocities, multipliers, and Adaptive Heat Lv.1-5', () => {
  const varsity = new SkyPulseArena({ seed: 'C9-DIFF', difficulty: 'varsity', attractMode: false });
  const pro = new SkyPulseArena({ seed: 'C9-DIFF', difficulty: 'pro', attractMode: false });
  const nightmare = new SkyPulseArena({ seed: 'C9-DIFF', difficulty: 'nightmare', attractMode: false });

  assert.equal(DIFFICULTY_TIERS.pro.scoreMult, 1.35);
  assert.equal(DIFFICULTY_TIERS.nightmare.suddenDeath, true);
  assert.ok(pro.getMultiplier() > varsity.getMultiplier());
  assert.ok(nightmare.getMultiplier() > pro.getMultiplier());

  // Drive consecutive bullseyes on Pro to climb Adaptive Heat from Lv.1 to Lv.5 (SKY INFERNO)
  for (let i = 0; i < 12; i += 1) {
    pro.targets = [{
      id: 2000 + i,
      kind: 'sky_orb',
      x: 500,
      y: 360,
      vx: 0,
      vy: 0,
      waveAmp: 0,
      waveFreq: 1,
      radius: 26,
      hp: 1,
      maxHp: 1,
      basePoints: 180,
      color: '#00AEEF',
      spawnedAtSec: pro.elapsedSec,
      ageSec: 0.15,
      ttlSec: 3,
      firstHitRecorded: false
    }];
    pro.fireShot(500, 360);
  }

  assert.equal(pro.heatLevel, 5);
  assert.match(pro.getHeatLabel(), /SKY INFERNO/);
});

test('4 pro archetypes: Evasive Juker cursor dodge, Threat Sniper lock/zap, Splitter Core shards, and 1-2-3 Flick Chain', () => {
  const arena = new SkyPulseArena({ seed: 'C9-ARCHETYPES', difficulty: 'pro', attractMode: false });

  // 1. Evasive Juker dodges away when cursor enters cursorJukeRadius
  arena.targets = [{
    id: 301,
    kind: 'evasive_juker',
    x: 600,
    y: 360,
    vx: 100,
    vy: 0,
    waveAmp: 0,
    waveFreq: 1,
    radius: 22,
    hp: 1,
    maxHp: 1,
    basePoints: 300,
    color: '#38BDF8',
    jukeTimerSec: 5.0,
    jukeCooldownSec: 0,
    spawnedAtSec: 0,
    ageSec: 0.1,
    ttlSec: 4,
    firstHitRecorded: false
  }];
  arena.setCursor(540, 360); // 60px away (< 96px pro cursorJukeRadius)
  arena.step(0.03);
  assert.notEqual(arena.targets[0].vy, 0, 'Juker should snap lateral velocity away from approaching crosshair');

  // 2. Splitter Core shatters into 2 outward-flying mini_shard fragments
  arena.targets = [{
    id: 302,
    kind: 'splitter_core',
    x: 640,
    y: 360,
    vx: 0,
    vy: 0,
    waveAmp: 0,
    waveFreq: 1,
    radius: 26,
    hp: 1,
    maxHp: 1,
    basePoints: 240,
    color: '#34D399',
    spawnedAtSec: 0,
    ageSec: 0.1,
    ttlSec: 4,
    firstHitRecorded: false
  }];
  arena.fireShot(640, 360);
  const shards = arena.targets.filter((t) => t.kind === 'mini_shard');
  assert.equal(shards.length, 2);

  // 3. 1 -> 2 -> 3 Tethered Flick Chain enforces order harmlessly and awards chain sweep on #3
  arena.targets = [1, 2, 3].map((step) => ({
    id: 400 + step,
    kind: 'chain_relay',
    chainGroupId: 77,
    chainOrder: step,
    chainActiveStep: 1,
    chainUnlocked: step === 1,
    x: 300 + step * 110,
    y: 340,
    vx: 0,
    vy: 0,
    waveAmp: 0,
    waveFreq: 1,
    radius: 22,
    hp: 1,
    maxHp: 1,
    basePoints: 220,
    color: '#FACC15',
    spawnedAtSec: 0,
    ageSec: 0.1,
    ttlSec: 4,
    firstHitRecorded: false
  }));
  arena.combo = 5;
  const outOfOrder = arena.fireShot(520, 340); // Node #2 while locked
  assert.equal(outOfOrder.chainLocked, true);
  assert.equal(arena.combo, 5, 'Out-of-order chain ping must not drop combo');

  arena.fireShot(410, 340); // Node #1 -> unlocks #2
  arena.fireShot(520, 340); // Node #2 -> unlocks #3
  arena.fireShot(630, 340); // Node #3 -> TRIPLE FLICK CHAIN sweep!
  assert.equal(arena.stats.chainSweeps, 1);

  // 4. Threat Sniper counter-snipe vs lock-on Aegis zap
  arena.targets = [{
    id: 501,
    kind: 'threat_sniper',
    x: 700,
    y: 300,
    vx: 0,
    vy: 0,
    waveAmp: 0,
    waveFreq: 1,
    radius: 22,
    hp: 1,
    maxHp: 1,
    basePoints: 380,
    color: '#C084FC',
    sniperChargeSec: 0.10,
    lockProgress: 0.8,
    spawnedAtSec: 0,
    ageSec: 0.08,
    ttlSec: 2,
    firstHitRecorded: false
  }];
  const aegisBefore = arena.aegisCharges;
  arena.step(0.04); // Sniper finishes lock and fires!
  assert.equal(arena.aegisCharges, aegisBefore - 1);
  assert.equal(arena.stats.sniperHitsTaken, 1);
});

test('Armored Stratos Boss shield shatter, Sky-Nova Bullet-Time Ultimate, and Sky Nightmare 3-Hit Sudden Death work cleanly', () => {
  const arena = new SkyPulseArena({ seed: 'C9-BOSS-NOVA', difficulty: 'nightmare', attractMode: false });

  // Advance to Phase 3 Boss spawn
  arena.elapsedSec = 49.98;
  arena.phaseIndex = 2;
  arena.step(0.04);
  const boss = arena.targets.find((t) => t.kind === 'stratos_boss');
  assert.ok(boss && boss.bossShielded === true);

  // Direct shot while orbiting 0-Day Glitch nodes are alive deals reduced 30% armored chip damage
  const hpBefore = boss.hp;
  arena.fireShot(boss.x, boss.y);
  const armoredDamage = hpBefore - boss.hp;
  assert.ok(armoredDamage < 0.6, `Expected armored damage < 0.6, got ${armoredDamage}`);

  // Squash all orbiting 0-Day Glitch bugs -> shatters Boss Hex Armor!
  const orbiters = arena.targets.filter((t) => t.kind === 'glitch_node' && t.orbitCenter?.id === boss.id);
  assert.equal(orbiters.length, 4, 'Sky Nightmare spawns 4 orbiting 0-Day Glitch nodes');
  for (const bug of orbiters) {
    arena.fireShot(bug.x, bug.y);
  }
  assert.equal(boss.bossShielded, false);

  const hpUnshieldedBefore = boss.hp;
  arena.fireShot(boss.x, boss.y);
  const critCoreDamage = hpUnshieldedBefore - boss.hp;
  assert.ok(critCoreDamage > 2.5, `Expected exposed core crit damage > 2.5, got ${critCoreDamage}`);

  // Sky-Nova Bullet-Time Ultimate at 100% charge
  arena.novaCharge = 100;
  const novaRes = arena.triggerSkyNova();
  assert.equal(novaRes.triggered, true);
  assert.ok(arena.bulletTimeRemainingSec > 2.0);
  assert.equal(arena.novaCharge, 0);

  // Sky Nightmare 3-Hit Aegis Sudden Death elimination
  arena.aegisCharges = 1;
  arena.aegisGraceSec = 0;
  arena.targets.push({
    id: 999,
    kind: 'decoy_hazard',
    x: 400,
    y: 400,
    vx: 0,
    vy: 0,
    waveAmp: 0,
    waveFreq: 1,
    radius: 30,
    hp: 1,
    maxHp: 1,
    basePoints: 0,
    color: '#EF4444',
    spawnedAtSec: 0,
    ageSec: 0.1,
    ttlSec: 3,
    firstHitRecorded: false
  });
  arena.fireShot(400, 400);
  assert.equal(arena.finished, true);
  assert.equal(arena.suddenDeathEliminated, true);
});
