/**
 * Offline-First Event Booth Kiosk Store & Dual-Monitor Live Spectator Broadcaster
 *
 * Designed specifically for convention-center esports booths (DreamHack, VCT, LCS, GDC)
 * where venue Wi-Fi is unreliable or unavailable.
 * - Stores Top-25 leaderboard & daily booth throughput metrics locally in `localStorage`.
 * - Broadcasts live 20-Hz match telemetry & leaderboard updates across monitors via
 *   `BroadcastChannel('skypulse_c9_live_booth')` with zero network dependency.
 */

import { getDailyBoothSeed } from './prng.js';

export const STORAGE_KEY = 'skypulse_c9_booth_store_v1';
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
    modeId: 'combine_75',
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
    modeId: 'combine_75',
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
    this.storage = options.storage || (typeof globalThis !== 'undefined' && globalThis.localStorage
      ? globalThis.localStorage
      : createMemoryStorage());
    this.channel = null;
    this.listeners = new Set();

    const ChannelCtor = options.BroadcastChannelCtor
      || (typeof globalThis !== 'undefined' ? globalThis.BroadcastChannel : null);
    if (ChannelCtor) {
      try {
        this.channel = new ChannelCtor(BROADCAST_CHANNEL_NAME);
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
      totalSessionsPlayed: 0,
      fastestReactionMs: 188,
      highestScore: 94850,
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
   * Records a completed fan session, updates booth analytics, sorts Top-25 leaderboard,
   * and broadcasts immediately to any connected 2nd-monitor Spectator Display.
   */
  recordCompletedMatch(summary) {
    const callsign = sanitizeCallsign(summary.callsign);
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
      modeId: summary.modeId || 'combine_75',
      seed: summary.seed || this.state.activeTournamentSeed,
      isPacesetter: false,
      completedAtIso: summary.completedAtIso || new Date().toISOString()
    };

    const nextLeaderboard = [...this.state.leaderboard, entry]
      .sort((a, b) => (b.score - a.score) || (b.skyRating - a.skyRating) || (a.medianReactionMs - b.medianReactionMs))
      .slice(0, 25);

    const rank = nextLeaderboard.findIndex((item) => item.id === entry.id) + 1;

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
    if (['combine_75', 'clutch_45', 'lightning_30'].includes(patch.defaultModeId)) {
      this.state.defaultModeId = patch.defaultModeId;
    }
    this.#persist(this.state);
    this.broadcast({ type: 'CONFIG_UPDATED', state: this.getState() });
    return this.getState();
  }

  /**
   * Resets live fan scores for a fresh event day while optionally keeping pacesetters.
   */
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
