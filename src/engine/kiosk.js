/**
 * Offline-First Event Booth Kiosk Store, Ghost Replay Vault, 1v1 Friend Duel Coordinator,
 * Sustained Booth Endurance Verifier, and Dual-Monitor Live Spectator Broadcaster.
 */

import { getDailyBoothSeed } from './prng.js';
import { SkyPulseArena, GAME_MODES, DIFFICULTY_TIERS } from './arena.js';
import { buildSyntheticProGhost } from './ghost.js';

export const STORAGE_KEY = 'skypulse_c9_booth_store_v2';
export const BROADCAST_CHANNEL_NAME = 'skypulse_c9_live_booth';

const DEFAULT_PACESETTERS = Object.freeze([
  {
    id: 'pace-1',
    callsign: 'C9-OXY-SIM',
    score: 94850,
    skyRating: 8240,
    tierId: 'C9_CHAMPIONSHIP',
    tierLabel: 'C9 PRO TIER',
    medianReactionMs: 188,
    accuracyPct: 91,
    peakCombo: 38,
    apm: 168,
    modeId: 'combine_75',
    seed: 'C9-PACESETTER',
    isPacesetter: true,
    completedAtIso: '2026-12-24T09:00:00.000Z'
  },
  {
    id: 'pace-2',
    callsign: 'JUNIE-AGENT',
    score: 76420,
    skyRating: 6980,
    tierId: 'CHALLENGER',
    tierLabel: 'CHALLENGER',
    medianReactionMs: 214,
    accuracyPct: 87,
    peakCombo: 31,
    apm: 149,
    modeId: 'combine_75',
    seed: 'C9-PACESETTER',
    isPacesetter: true,
    completedAtIso: '2026-12-24T09:05:00.000Z'
  },
  {
    id: 'pace-3',
    callsign: 'SKY-STRIKER',
    score: 58620,
    skyRating: 5790,
    tierId: 'CHALLENGER',
    tierLabel: 'CHALLENGER',
    medianReactionMs: 239,
    accuracyPct: 83,
    peakCombo: 24,
    apm: 134,
    modeId: 'tactical_45',
    seed: 'C9-PACESETTER',
    isPacesetter: true,
    completedAtIso: '2026-12-24T09:10:00.000Z'
  },
  {
    id: 'pace-4',
    callsign: 'QODANA-DEV',
    score: 41450,
    skyRating: 4520,
    tierId: 'ACADEMY',
    tierLabel: 'ACADEMY',
    medianReactionMs: 268,
    accuracyPct: 78,
    peakCombo: 18,
    apm: 122,
    modeId: 'apm_30',
    seed: 'C9-PACESETTER',
    isPacesetter: true,
    completedAtIso: '2026-12-24T09:15:00.000Z'
  },
  {
    id: 'pace-5',
    callsign: 'BOOTH-ACE',
    score: 25380,
    skyRating: 3410,
    tierId: 'VARSITY',
    tierLabel: 'VARSITY',
    medianReactionMs: 304,
    accuracyPct: 73,
    peakCombo: 13,
    apm: 105,
    modeId: 'combine_75',
    seed: 'C9-PACESETTER',
    isPacesetter: true,
    completedAtIso: '2026-12-24T09:20:00.000Z'
  }
]);

export function sanitizeCallsign(raw) {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 12);
  return cleaned || 'FAN-01';
}

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

export class BoothKioskManager {
  constructor(options = {}) {
    this.storage = options.storage || (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage
      : createMemoryStorage());
    this.channel = null;
    this.listeners = new Set();

    const ChannelCtor = options.BroadcastChannelCtor
      || (typeof globalThis !== 'undefined' ? globalThis.BroadcastChannel : null);
    if (ChannelCtor) {
      try {
        this.channel = new ChannelCtor(BROADCAST_CHANNEL_NAME);
        if (typeof this.channel.unref === 'function') {
          this.channel.unref();
        }
        this.channel.onmessage = (ev) => {
          if (ev && ev.data) {
            for (const fn of this.listeners) fn(ev.data);
          }
        };
      } catch {
        this.channel = null;
      }
    }

    this.state = this.#loadOrInitialize();
  }

  #defaultState() {
    return {
      schemaVersion: 1,
      boothName: 'CLOUD9 x JETBRAINS · EVENT BOOTH ARENA #1',
      activeTournamentSeed: getDailyBoothSeed(),
      lockTournamentSeed: true,
      defaultModeId: 'combine_75',
      defaultDifficultyId: 'pro',
      cvdHighContrast: false,
      totalSessionsPlayed: 0,
      fastestReactionMs: 188,
      highestScore: 94850,
      championGhosts: {},
      leaderboard: DEFAULT_PACESETTERS.map((entry) => ({ ...entry }))
    };
  }

  #loadOrInitialize() {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) {
        const initial = this.#defaultState();
        this.#persist(initial);
        return initial;
      }
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.leaderboard)) {
        const fallback = this.#defaultState();
        this.#persist(fallback);
        return fallback;
      }
      parsed.championGhosts = parsed.championGhosts || {};
      parsed.defaultDifficultyId = DIFFICULTY_TIERS[parsed.defaultDifficultyId] ? parsed.defaultDifficultyId : 'pro';
      parsed.cvdHighContrast = Boolean(parsed.cvdHighContrast);
      return parsed;
    } catch {
      const recovered = this.#defaultState();
      this.#persist(recovered);
      return recovered;
    }
  }

  #persist(nextState = this.state) {
    this.state = nextState;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Quota or private-mode fallback stays consistent in memory
    }
  }

  getState() {
    return JSON.parse(JSON.stringify(this.state));
  }

  getTopLeaderboard(limit = 10) {
    return [...this.state.leaderboard]
      .sort((a, b) => (b.score - a.score) || (b.skyRating - a.skyRating) || (a.medianReactionMs - b.medianReactionMs))
      .slice(0, limit);
  }

  /**
   * Returns the recorded #1 Booth Champion Ghost for `modeId`, or a smooth synthetic
   * Pro Pacesetter Ghost so every challenger always has an exciting live rival cursor!
   */
  getChampionGhostForMode(modeId = 'combine_75') {
    const normalizedMode = GAME_MODES[modeId] ? modeId : 'combine_75';
    const saved = this.state.championGhosts?.[normalizedMode];
    if (saved && Array.isArray(saved.frames) && saved.frames.length > 2) {
      return saved;
    }
    const modeSpec = GAME_MODES[normalizedMode];
    return buildSyntheticProGhost(normalizedMode, modeSpec.durationSec, this.state.activeTournamentSeed);
  }

  /**
   * Records a completed fan session, stores new #1 Ghost Replay track if record broken,
   * updates booth analytics, and broadcasts immediately to 2nd-monitor Spectator TV.
   */
  recordCompletedMatch(summary, recordedGhost = null) {
    const callsign = sanitizeCallsign(summary.callsign);
    const modeId = GAME_MODES[summary.modeId] ? summary.modeId : 'combine_75';
    const entry = {
      id: `fan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      callsign,
      score: Math.max(0, Math.round(summary.score || 0)),
      skyRating: Math.max(0, Math.round(summary.skyRating || 0)),
      tierId: summary.tier?.id || 'ROOKIE',
      tierLabel: summary.tier?.shortLabel || 'ROOKIE',
      medianReactionMs: Math.max(90, Math.round(summary.medianReactionMs || 420)),
      accuracyPct: Math.max(0, Math.min(100, Math.round(summary.accuracyPct || 0))),
      peakCombo: Math.max(0, Math.round(summary.peakCombo || 0)),
      apm: Math.max(0, Math.round(summary.apm || 0)),
      modeId,
      seed: summary.seed || this.state.activeTournamentSeed,
      isPacesetter: false,
      completedAtIso: summary.completedAtIso || new Date().toISOString()
    };

    const nextLeaderboard = [...this.state.leaderboard, entry]
      .sort((a, b) => (b.score - a.score) || (b.skyRating - a.skyRating) || (a.medianReactionMs - b.medianReactionMs))
      .slice(0, 25);

    const rank = nextLeaderboard.findIndex((item) => item.id === entry.id) + 1;

    // Save new mode Champion Ghost whenever this run beats the existing mode ghost
    const prevModeGhost = this.state.championGhosts?.[modeId];
    if (
      recordedGhost &&
      Array.isArray(recordedGhost.frames) &&
      recordedGhost.frames.length > 2 &&
      (!prevModeGhost || entry.score >= (prevModeGhost.finalScore || 0))
    ) {
      this.state.championGhosts[modeId] = {
        ...recordedGhost,
        callsign,
        finalScore: entry.score
      };
    }

    this.state.totalSessionsPlayed += 1;
    this.state.highestScore = Math.max(this.state.highestScore, entry.score);
    if (entry.medianReactionMs > 0) {
      this.state.fastestReactionMs = Math.min(this.state.fastestReactionMs || 999, entry.medianReactionMs);
    }
    this.state.leaderboard = nextLeaderboard;
    this.#persist(this.state);

    this.broadcast({
      type: 'LEADERBOARD_UPDATED',
      latestEntry: entry,
      rank: rank > 0 ? rank : null,
      state: this.getState()
    });

    return {
      entry,
      rank: rank > 0 ? rank : null,
      isNewBoothRecord: rank === 1
    };
  }

  toggleCvdHighContrast() {
    this.state.cvdHighContrast = !this.state.cvdHighContrast;
    this.#persist(this.state);
    this.broadcast({ type: 'CONFIG_UPDATED', state: this.getState() });
    return this.state.cvdHighContrast;
  }

  updateBoothConfig(patch = {}) {
    if (typeof patch.boothName === 'string' && patch.boothName.trim()) {
      this.state.boothName = patch.boothName.trim().slice(0, 56);
    }
    if (typeof patch.activeTournamentSeed === 'string' && patch.activeTournamentSeed.trim()) {
      this.state.activeTournamentSeed = patch.activeTournamentSeed.trim().toUpperCase().slice(0, 24);
    }
    if (typeof patch.lockTournamentSeed === 'boolean') {
      this.state.lockTournamentSeed = patch.lockTournamentSeed;
    }
    if (typeof patch.cvdHighContrast === 'boolean') {
      this.state.cvdHighContrast = patch.cvdHighContrast;
    }
    if (GAME_MODES[patch.defaultModeId]) {
      this.state.defaultModeId = patch.defaultModeId;
    }
    if (DIFFICULTY_TIERS[patch.defaultDifficultyId]) {
      this.state.defaultDifficultyId = patch.defaultDifficultyId;
    }
    this.#persist(this.state);
    this.broadcast({ type: 'CONFIG_UPDATED', state: this.getState() });
    return this.getState();
  }

  resetBoothDay({ keepPacesetters = true } = {}) {
    const fresh = this.#defaultState();
    if (!keepPacesetters) {
      fresh.leaderboard = [];
      fresh.highestScore = 0;
      fresh.fastestReactionMs = 0;
    }
    this.#persist(fresh);
    this.broadcast({ type: 'BOOTH_RESET', state: this.getState() });
    return this.getState();
  }

  exportBoothBackupJson() {
    return JSON.stringify(this.state, null, 2);
  }

  broadcastLiveTelemetry(snapshot) {
    this.broadcast({
      type: 'LIVE_MATCH_TICK',
      snapshot,
      sentAtMs: Date.now()
    });
  }

  broadcastIdleStatus(status = 'ATTRACT') {
    this.broadcast({
      type: 'KIOSK_STATUS',
      status,
      state: this.getState(),
      sentAtMs: Date.now()
    });
  }

  broadcastDuelResult(duelReport) {
    this.broadcast({
      type: 'DUEL_COMPLETED',
      duelReport,
      state: this.getState(),
      sentAtMs: Date.now()
    });
  }

  broadcast(payload) {
    if (!this.channel) return;
    try {
      this.channel.postMessage(payload);
    } catch {
      // Ignore closed channel errors
    }
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  reloadFromStorage() {
    this.state = this.#loadOrInitialize();
    return this.getState();
  }

  close() {
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // Ignore
      }
      this.channel = null;
    }
  }
}

/**
 * Runs a live in-browser / CI 500-Session Sustained Booth Endurance Self-Test
 * proving clean state resets and zero residual entity leaks across an entire convention day.
 */
export function runSustainedBoothEnduranceBenchmark(sessions = 500) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const arena = new SkyPulseArena({ seed: 'C9-ENDURANCE-500', mode: 'apm_30' });
  let leakedEntities = 0;

  for (let i = 1; i <= sessions; i += 1) {
    arena.configure({
      seed: 'C9-ENDURANCE-500',
      mode: i % 3 === 0 ? 'tactical_45' : (i % 2 === 0 ? 'combine_75' : 'apm_30'),
      difficulty: i % 3 === 0 ? 'nightmare' : 'pro',
      callsign: `FAN-${i}`,
      attractMode: false
    });
    arena.step(0.04);
    if (arena.targets[0]) {
      arena.fireShot(arena.targets[0].x, arena.targets[0].y);
    }
    arena.triggerDash(760, 380);
    arena.reset();

    const residual = arena.particles.length
      + arena.shockwaves.length
      + arena.sniperBeams.length
      + arena.floatingTexts.length
      + arena.impactRings.length
      + arena.stats.shotsFired
      + arena.heatMeter
      + arena.novaCharge
      + arena.score;
    if (residual !== 0) {
      leakedEntities += residual;
    }
  }

  const elapsedMs = Number(
    ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1)
  );

  return {
    sessionsSimulated: sessions,
    elapsedMs,
    avgResetUs: Number(((elapsedMs * 1000) / Math.max(1, sessions)).toFixed(1)),
    leakedEntities,
    passed: leakedEntities === 0
  };
}
