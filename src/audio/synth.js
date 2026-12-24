/**
 * SkyPulse C9 — 100% Original Procedural WebAudio Esports Synthesizer
 *
 * Generates zero-latency hit-confirm plucks, combo pentatonic harmonic climbs,
 * bullseye crystal chimes, EMP Sky-Dash whooshes, Sky-Surge sub-bass drops,
 * and an optional 128-BPM convention-booth synthwave pulse — with zero external
 * audio files and zero third-party copyright dependencies.
 */

const PENTATONIC_HZ = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0];

export class SkyPulseAudioSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicEnabled = true;
    this.musicInterval = null;
    this.beatStep = 0;
  }

  unlock() {
    if (this.muted) return;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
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

  startMusicLoop() {
    if (this.muted || !this.musicEnabled || this.musicInterval) return;
    this.unlock();
    if (!this.ctx) return;

    const bassPattern = [130.81, 130.81, 155.56, 174.61, 196.0, 196.0, 174.61, 155.56];
    this.beatStep = 0;
    // 128 BPM eighth-note pulse (~234ms)
    this.musicInterval = setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const freq = bassPattern[this.beatStep % bassPattern.length];
      this.beatStep += 1;
      this.#tone({
        freq,
        endFreq: freq * 0.98,
        type: 'triangle',
        duration: 0.16,
        gain: 0.038
      });
    }, 234);
  }

  stopMusicLoop() {
    if (this.musicInterval) {
      clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
  }

  handleArenaEvents(events = []) {
    if (this.muted || !Array.isArray(events) || events.length === 0) return;
    this.unlock();
    if (!this.ctx) return;

    for (const ev of events) {
      switch (ev.type) {
        case 'hit': {
          const note = PENTATONIC_HZ[(ev.combo || 0) % PENTATONIC_HZ.length];
          this.#tone({ freq: note, endFreq: note * 1.18, type: 'sine', duration: 0.11, gain: 0.12 });
          break;
        }
        case 'bullseye': {
          const note = PENTATONIC_HZ[(ev.combo || 2) % PENTATONIC_HZ.length];
          this.#tone({ freq: note * 1.5, endFreq: note * 2.0, type: 'triangle', duration: 0.16, gain: 0.15 });
          this.#tone({ freq: note * 2.0, endFreq: note * 2.5, type: 'sine', duration: 0.2, gain: 0.09, delay: 0.035 });
          break;
        }
        case 'glitch_squash': {
          this.#tone({ freq: 587.33, endFreq: 1174.66, type: 'sawtooth', duration: 0.15, gain: 0.09 });
          break;
        }
        case 'boss_break': {
          this.#tone({ freq: 196.0, endFreq: 65.41, type: 'sawtooth', duration: 0.42, gain: 0.16 });
          this.#tone({ freq: 523.25, endFreq: 1046.5, type: 'triangle', duration: 0.36, gain: 0.14, delay: 0.06 });
          break;
        }
        case 'decoy_hit':
        case 'shockwave_clip': {
          this.#tone({ freq: 145, endFreq: 72, type: 'sawtooth', duration: 0.24, gain: 0.14 });
          break;
        }
        case 'dash':
        case 'shockwave_dodge': {
          this.#tone({ freq: 310, endFreq: 920, type: 'sine', duration: 0.18, gain: 0.11 });
          break;
        }
        case 'sky_surge': {
          this.#tone({ freq: 261.63, endFreq: 523.25, type: 'triangle', duration: 0.28, gain: 0.14 });
          this.#tone({ freq: 392.0, endFreq: 783.99, type: 'sine', duration: 0.32, gain: 0.12, delay: 0.06 });
          break;
        }
        case 'phase_change': {
          this.#tone({ freq: 330, endFreq: 660, type: 'triangle', duration: 0.3, gain: 0.12 });
          break;
        }
        case 'match_complete': {
          this.stopMusicLoop();
          [523.25, 659.25, 783.99, 1046.5].forEach((hz, idx) => {
            this.#tone({ freq: hz, endFreq: hz * 1.01, type: 'triangle', duration: 0.24, gain: 0.11, delay: idx * 0.08 });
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
      gain: 0.13
    });
  }

  #tone({ freq, endFreq = freq, type = 'sine', duration = 0.12, gain = 0.1, delay = 0 }) {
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
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }
}
