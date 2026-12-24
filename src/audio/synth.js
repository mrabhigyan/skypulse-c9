/**
 * SkyPulse C9 — Spatial Stereo Procedural WebAudio Synthesizer (v2 Championship Edition)
 *
 * - Zero external MP3/WAV files & zero copyright risk.
 * - Spatial stereo panning (`StereoPannerNode`) maps arena target X-coordinates (-0.85..+0.85)
 *   so left/right drone spawns chime directionally in booth speakers or esports headsets!
 * - Master `DynamicsCompressorNode` prevents clipping during rapid Overtime multi-kills.
 * - Phase-escalating synthwave bassline (`126 BPM` -> `132 BPM` -> `140 BPM` Overtime!).
 */

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

export class SkyPulseAudioSynth {
  constructor() {
    this.ctx = null;
    this.masterBus = null;
    this.muted = false;
    this.musicEnabled = true;
    this.musicTimer = null;
    this.currentPhase = 1;
    this.beatStep = 0;
  }

  unlock() {
    if (this.muted) return;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      if (typeof this.ctx.createDynamicsCompressor === 'function') {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, this.ctx.currentTime);
        comp.knee.setValueAtTime(18, this.ctx.currentTime);
        comp.ratio.setValueAtTime(4, this.ctx.currentTime);
        comp.attack.setValueAtTime(0.004, this.ctx.currentTime);
        comp.release.setValueAtTime(0.18, this.ctx.currentTime);
        comp.connect(this.ctx.destination);
        this.masterBus = comp;
      } else {
        this.masterBus = this.ctx.destination;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted) {
      this.stopMusicLoop();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  startMusicLoop(phaseIndex = 1) {
    this.currentPhase = phaseIndex;
    if (this.muted || !this.musicEnabled) return;
    this.unlock();
    if (!this.ctx) return;
    this.stopMusicLoop();

    const bassPattern = [130.81, 130.81, 155.56, 174.61, 196.0, 196.0, 174.61, 155.56];
    const stepMs = phaseIndex === 3 ? 214 : (phaseIndex === 2 ? 227 : 238);

    this.musicTimer = setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const idx = this.beatStep % bassPattern.length;
      const freq = bassPattern[idx] * (this.currentPhase === 3 ? 1.122 : 1.0);
      this.beatStep += 1;

      this.#tone({
        freq,
        endFreq: freq * 0.98,
        type: 'triangle',
        duration: 0.15,
        gain: 0.042,
        pan: 0
      });

      // Subtle off-beat cyber hi-tick in Phase 2 & 3
      if (this.currentPhase >= 2 && idx % 2 === 1) {
        this.#tone({
          freq: 1320,
          endFreq: 880,
          type: 'sine',
          duration: 0.04,
          gain: 0.022,
          pan: idx % 4 === 1 ? -0.35 : 0.35
        });
      }
    }, stepMs);
  }

  stopMusicLoop() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  handleArenaEvents(events = []) {
    if (this.muted || !Array.isArray(events) || events.length === 0) return;
    this.unlock();
    if (!this.ctx) return;

    for (const ev of events) {
      const pan = Number(ev.pan) || 0;
      switch (ev.type) {
        case 'hit': {
          const note = PENTATONIC_HZ[(ev.combo || 0) % PENTATONIC_HZ.length];
          this.#tone({ freq: note, endFreq: note * 1.18, type: 'sine', duration: 0.11, gain: 0.125, pan });
          break;
        }
        case 'bullseye': {
          const note = PENTATONIC_HZ[(ev.combo || 2) % PENTATONIC_HZ.length];
          this.#tone({ freq: note * 1.5, endFreq: note * 2.0, type: 'triangle', duration: 0.16, gain: 0.15, pan });
          this.#tone({ freq: note * 2.0, endFreq: note * 2.5, type: 'sine', duration: 0.21, gain: 0.095, delay: 0.035, pan });
          break;
        }
        case 'glitch_squash': {
          this.#tone({ freq: 587.33, endFreq: 1174.66, type: 'sawtooth', duration: 0.14, gain: 0.09, pan });
          break;
        }
        case 'counter_snipe': {
          this.#tone({ freq: 740, endFreq: 1480, type: 'triangle', duration: 0.16, gain: 0.15, pan });
          this.#tone({ freq: 1108.73, endFreq: 1760, type: 'sine', duration: 0.18, gain: 0.10, delay: 0.03, pan });
          break;
        }
        case 'sniper_lock': {
          this.#tone({ freq: 880, endFreq: 1174.66, type: 'sine', duration: 0.09, gain: 0.075, pan });
          this.#tone({ freq: 1174.66, endFreq: 1396.91, type: 'sine', duration: 0.09, gain: 0.075, delay: 0.10, pan });
          break;
        }
        case 'boss_armor_break': {
          this.#tone({ freq: 220, endFreq: 82.41, type: 'sawtooth', duration: 0.36, gain: 0.16, pan: 0 });
          this.#tone({ freq: 659.25, endFreq: 1318.5, type: 'triangle', duration: 0.32, gain: 0.14, delay: 0.04, pan });
          break;
        }
        case 'sky_nova': {
          this.#tone({ freq: 196, endFreq: 783.99, type: 'triangle', duration: 0.38, gain: 0.16, pan: -0.25 });
          this.#tone({ freq: 293.66, endFreq: 1174.66, type: 'sine', duration: 0.42, gain: 0.13, delay: 0.05, pan: 0.25 });
          break;
        }
        case 'heat_up': {
          const base = 392 + (ev.heatLevel || 2) * 80;
          this.#tone({ freq: base, endFreq: base * 1.35, type: 'triangle', duration: 0.18, gain: 0.09, pan: 0 });
          break;
        }
        case 'sniper_zap':
        case 'shield_break': {
          this.#tone({ freq: 185, endFreq: 58, type: 'sawtooth', duration: 0.28, gain: 0.16, pan });
          break;
        }
        case 'cover_block': {
          this.#tone({ freq: 240, endFreq: 175, type: 'triangle', duration: 0.07, gain: 0.07, pan });
          break;
        }
        case 'boss_break': {
          this.#tone({ freq: 196.0, endFreq: 65.41, type: 'sawtooth', duration: 0.42, gain: 0.16, pan: 0 });
          this.#tone({ freq: 523.25, endFreq: 1046.5, type: 'triangle', duration: 0.36, gain: 0.14, delay: 0.06, pan: 0 });
          break;
        }
        case 'decoy_hit':
        case 'shockwave_clip': {
          this.#tone({ freq: 145, endFreq: 72, type: 'sawtooth', duration: 0.24, gain: 0.135, pan });
          break;
        }
        case 'dash':
        case 'shockwave_dodge': {
          this.#tone({ freq: 310, endFreq: 940, type: 'sine', duration: 0.18, gain: 0.115, pan });
          break;
        }
        case 'sky_surge': {
          this.#tone({ freq: 261.63, endFreq: 523.25, type: 'triangle', duration: 0.28, gain: 0.145, pan: -0.3 });
          this.#tone({ freq: 392.0, endFreq: 783.99, type: 'sine', duration: 0.32, gain: 0.125, delay: 0.055, pan: 0.3 });
          break;
        }
        case 'phase_change': {
          this.#tone({ freq: 330, endFreq: 660, type: 'triangle', duration: 0.3, gain: 0.12, pan: 0 });
          this.startMusicLoop(ev.phaseIndex || 2);
          break;
        }
        case 'match_complete': {
          this.stopMusicLoop();
          [523.25, 659.25, 783.99, 1046.5].forEach((hz, idx) => {
            this.#tone({
              freq: hz,
              endFreq: hz * 1.01,
              type: 'triangle',
              duration: 0.25,
              gain: 0.115,
              delay: idx * 0.08,
              pan: (idx - 1.5) * 0.25
            });
          });
          break;
        }
        default:
          break;
      }
    }
  }

  playCountdownTick(finalGo = false) {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    this.#tone({
      freq: finalGo ? 880 : 440,
      endFreq: finalGo ? 1046.5 : 440,
      type: 'triangle',
      duration: finalGo ? 0.24 : 0.11,
      gain: 0.13,
      pan: 0
    });
  }

  #tone({ freq, endFreq = freq, type = 'sine', duration = 0.12, gain = 0.1, delay = 0, pan = 0 }) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    if (typeof this.ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
      amp.connect(panner);
      panner.connect(this.masterBus || this.ctx.destination);
    } else {
      amp.connect(this.masterBus || this.ctx.destination);
    }

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
