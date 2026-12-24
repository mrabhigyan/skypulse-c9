import test from 'node:test';
import assert from 'node:assert/strict';

import { BoothKioskManager, STORAGE_KEY, sanitizeCallsign } from '../src/engine/kiosk.js';
import { SkyPulseArena } from '../src/engine/arena.js';

function createFakeStorage(initialRaw = null) {
  const store = new Map();
  if (initialRaw !== null) store.set(STORAGE_KEY, initialRaw);
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
}

class FakeBroadcastHub {
  static peers = new Set();

  constructor(name) {
    this.name = name;
    this.onmessage = null;
    FakeBroadcastHub.peers.add(this);
  }

  postMessage(data) {
    for (const peer of FakeBroadcastHub.peers) {
      if (peer !== this && peer.name === this.name && typeof peer.onmessage === 'function') {
        peer.onmessage({ data: JSON.parse(JSON.stringify(data)) });
      }
    }
  }

  close() {
    FakeBroadcastHub.peers.delete(this);
  }
}

test('offline booth kiosk persists Top-25 leaderboard, recovers from corrupt storage, and syncs live to 2nd-monitor Spectator TV', () => {
  FakeBroadcastHub.peers.clear();
  const sharedStorage = createFakeStorage('{corrupt-json');

  const kioskStation = new BoothKioskManager({
    storage: sharedStorage,
    BroadcastChannelCtor: FakeBroadcastHub
  });
  const spectatorTv = new BoothKioskManager({
    storage: sharedStorage,
    BroadcastChannelCtor: FakeBroadcastHub
  });

  const receivedMessages = [];
  spectatorTv.subscribe((msg) => receivedMessages.push(msg));

  assert.equal(kioskStation.getTopLeaderboard(10).length, 5, 'Should self-heal corrupt storage with default pacesetters');

  const res = kioskStation.recordCompletedMatch({
    callsign: 'abhi!!@#c9',
    score: 112400,
    skyRating: 8910,
    tier: { id: 'C9_CHAMPIONSHIP', shortLabel: 'C9 PRO TIER' },
    medianReactionMs: 179,
    accuracyPct: 93,
    peakCombo: 41,
    modeId: 'combine_75',
    seed: 'C9-BOOTH-20261224'
  });

  assert.equal(res.entry.callsign, 'ABHIC9');
  assert.equal(res.rank, 1);
  assert.equal(res.isNewBoothRecord, true);
  assert.equal(kioskStation.getState().fastestReactionMs, 179);

  // Verify 2nd-monitor Spectator TV received zero-Wi-Fi BroadcastChannel update
  assert.equal(receivedMessages.length, 1);
  assert.equal(receivedMessages[0].type, 'LEADERBOARD_UPDATED');
  assert.equal(receivedMessages[0].latestEntry.score, 112400);

  kioskStation.close();
  spectatorTv.close();
});

test('sustained convention-booth reliability: 250 consecutive between-player resets leave zero leaked state', () => {
  const arena = new SkyPulseArena({ seed: 'C9-ENDURANCE', mode: 'lightning_30' });

  for (let playerIdx = 1; playerIdx <= 250; playerIdx += 1) {
    arena.configure({
      seed: 'C9-ENDURANCE',
      mode: 'lightning_30',
      callsign: `FAN-${playerIdx}`,
      attractMode: false
    });
    arena.step(0.5);
    if (arena.targets[0]) {
      arena.fireShot(arena.targets[0].x, arena.targets[0].y);
    }
    arena.triggerDash(800, 400);
    arena.reset();

    assert.equal(arena.score, 0);
    assert.equal(arena.combo, 0);
    assert.equal(arena.particles.length, 0);
    assert.equal(arena.shockwaves.length, 0);
    assert.equal(arena.floatingTexts.length, 0);
    assert.equal(arena.stats.shotsFired, 0);
    assert.equal(arena.stats.reactionSamplesMs.length, 0);
    assert.equal(arena.finished, false);
  }

  assert.equal(sanitizeCallsign('   ***   '), 'FAN-01');
});
