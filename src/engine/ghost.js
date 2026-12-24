/**
 * SkyPulse C9 — Compact Deterministic Ghost Replay Recorder & Live Split Comparator
 *
 * Records quantized 10-Hz cursor positions, shot/dash flashes, and cumulative score splits
 * in < 3.5 KB of JSON so every new fan at the Cloud9 booth can race against the translucent
 * Golden Ghost Reticle and live `+/-` score pace of the current #1 Booth Champion (or Player 1
 * during a 1v1 Friend Booth Duel) — 100% offline in localStorage!
 */

const SAMPLE_INTERVAL_SEC = 0.10; // 10 Hz keyframes, Hermite/linear interpolated at 60-144 FPS

export class GhostRecorder {
  constructor(meta = {}) {
    this.reset(meta);
  }

  reset(meta = {}) {
    this.callsign = String(meta.callsign || 'C9-GHOST').toUpperCase().slice(0, 12);
    this.modeId = String(meta.modeId || 'combine_75');
    this.seed = String(meta.seed || 'C9-BOOTH');
    this.frames = []; // Compact tuples: [timeTenths, xInt, yInt, scoreInt, eventFlag (0=move,1=shot,2=dash,3=crit)]
    this.nextSampleSec = 0;
    this.pendingFlag = 0;
  }

  markAction(flag) {
    // Keep highest-priority visual flag within the 100ms bucket (3=crit > 2=dash > 1=shot)
    this.pendingFlag = Math.max(this.pendingFlag, flag);
  }

  sample(elapsedSec, x, y, score) {
    if (elapsedSec + 1e-6 < this.nextSampleSec && this.frames.length > 0) return;
    const tTenths = Math.round(elapsedSec * 10);
    this.frames.push([
      tTenths,
      Math.round(x),
      Math.round(y),
      Math.round(score),
      this.pendingFlag
    ]);
    this.pendingFlag = 0;
    this.nextSampleSec = elapsedSec + SAMPLE_INTERVAL_SEC;
    if (this.frames.length > 900) {
      this.frames.shift();
    }
  }

  finalize(finalScore, skyRating = 0) {
    return {
      v: 1,
      callsign: this.callsign,
      modeId: this.modeId,
      seed: this.seed,
      finalScore: Math.round(finalScore || 0),
      skyRating: Math.round(skyRating || 0),
      frames: this.frames
    };
  }
}

/**
 * Interpolates a recorded Ghost track at arbitrary timestamp `elapsedSec` for 60-144 FPS rendering.
 */
export function sampleGhostAtTime(ghostData, elapsedSec) {
  if (!ghostData || !Array.isArray(ghostData.frames) || ghostData.frames.length === 0) {
    return null;
  }
  const frames = ghostData.frames;
  const targetTenths = Math.max(0, elapsedSec * 10);

  if (targetTenths <= frames[0][0]) {
    const [, x, y, score, flag] = frames[0];
    return { callsign: ghostData.callsign, x, y, score, flag, finalScore: ghostData.finalScore };
  }

  const last = frames[frames.length - 1];
  if (targetTenths >= last[0]) {
    const [, x, y, score] = last;
    return { callsign: ghostData.callsign, x, y, score, flag: 0, finalScore: ghostData.finalScore };
  }

  // Binary search bracket
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid][0] <= targetTenths) lo = mid;
    else hi = mid;
  }

  const a = frames[lo];
  const b = frames[hi];
  const span = Math.max(0.0001, b[0] - a[0]);
  const t = Math.max(0, Math.min(1, (targetTenths - a[0]) / span));

  return {
    callsign: ghostData.callsign,
    x: a[1] + (b[1] - a[1]) * t,
    y: a[2] + (b[2] - a[2]) * t,
    score: Math.round(a[3] + (b[3] - a[3]) * t),
    flag: t < 0.45 ? a[4] : 0,
    finalScore: ghostData.finalScore
  };
}

/**
 * Generates a realistic Pacesetter Ghost Replay for a given mode & duration so even the very
 * first challenger at a freshly booted booth kiosk gets to race a smooth 94,850-pt Pro Ghost!
 */
export function buildSyntheticProGhost(modeId = 'combine_75', durationSec = 75, seed = 'C9-PACESETTER') {
  const frames = [];
  const targetFinal = Math.round(94850 * (durationSec / 75));
  const totalSteps = Math.floor(durationSec * 10);

  for (let i = 0; i <= totalSteps; i += 1) {
    const sec = i * 0.1;
    const progress = sec / Math.max(1, durationSec);
    // Smooth Lissajous pro aim sweep across 1280x720 arena
    const x = Math.round(640 + Math.sin(sec * 2.15) * 370 + Math.cos(sec * 3.7) * 95);
    const y = Math.round(395 + Math.cos(sec * 1.75) * 185 + Math.sin(sec * 4.2) * 45);
    // Slightly accelerating score curve (Phase 3 overtime multiplier boost)
    const curve = Math.pow(progress, 1.18);
    const score = Math.round(targetFinal * curve);
    const flag = (i % 7 === 0) ? ((i % 21 === 0) ? 3 : 1) : 0;
    frames.push([i, x, y, score, flag]);
  }

  return {
    v: 1,
    callsign: 'C9-OXY-SIM',
    modeId,
    seed,
    finalScore: targetFinal,
    skyRating: 8240,
    frames
  };
}
