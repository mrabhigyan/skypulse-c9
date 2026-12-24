/**
 * SkyPulse C9 — Championship Booth Kiosk Controller, 1v1 Friend Duel Showdown,
 * HTML5 Gamepad Haptics, Dual-Monitor Spectator TV & Mobile QR Card Verifier.
 *
 * Supports three runtime views from the exact same offline PWA bundle:
 *   1. Default Kiosk Player Station (`index.html`)
 *   2. 2nd-Monitor Big-Screen Booth Spectator TV (`index.html?mode=spectator`)
 *   3. Smartphone QR Take-Home Verified Player Card (`index.html?c=<signed-token>`)
 */

import { SkyPulseArena, ARENA_WIDTH, ARENA_HEIGHT } from '../engine/arena.js';
import {
  BoothKioskManager,
  sanitizeCallsign,
  STORAGE_KEY,
  runSustainedBoothEnduranceBenchmark
} from '../engine/kiosk.js';
import { SkyPulseAudioSynth } from '../audio/synth.js';
import { SkyPulseRenderer, renderSkillRadarChart, exportPlayerCardPng } from './renderer.js';
import { buildCardShareUrl, decodeShareableCardToken, drawQrToCanvas } from './qrcode.js';

const IDLE_RESET_SECONDS = 38;

export function bootSkyPulseApp() {
  const params = new URLSearchParams(window.location.search);
  const kiosk = new BoothKioskManager();

  if (params.get('mode') === 'spectator') {
    bootSpectatorView(kiosk);
    return;
  }

  const cardToken = params.get('c');
  if (cardToken) {
    const decoded = decodeShareableCardToken(cardToken);
    if (decoded) {
      bootMobileVerifiedCardView(decoded);
      return;
    }
  }

  bootKioskPlayerStation(kiosk, params);
}

function bootKioskPlayerStation(kiosk, params) {
  const canvas = document.getElementById('arena-canvas');
  canvas.width = ARENA_WIDTH;
  canvas.height = ARENA_HEIGHT;

  const renderer = new SkyPulseRenderer(canvas);
  const synth = new SkyPulseAudioSynth();
  const initialState = kiosk.getState();
  renderer.setCvdMode(initialState.cvdHighContrast);

  const arena = new SkyPulseArena({
    mode: initialState.defaultModeId,
    difficulty: initialState.defaultDifficultyId || 'pro',
    seed: initialState.activeTournamentSeed,
    callsign: 'C9-FAN',
    attractMode: true
  });

  // UI DOM elements
  const attractOverlay = document.getElementById('attract-overlay');
  const handoffOverlay = document.getElementById('duel-handoff-overlay');
  const resultsOverlay = document.getElementById('results-overlay');
  const adminModal = document.getElementById('admin-modal');
  const callsignInput = document.getElementById('callsign-input');
  const p2FieldWrap = document.getElementById('p2-field-wrap');
  const callsignP2Input = document.getElementById('callsign-p2-input');
  const difficultySelect = document.getElementById('difficulty-select');
  const modeSelect = document.getElementById('mode-select');
  const seedInput = document.getElementById('seed-input');
  const soloTabBtn = document.getElementById('tab-solo-btn');
  const duelTabBtn = document.getElementById('tab-duel-btn');
  const startBtn = document.getElementById('start-match-btn');
  const quickDuelBtn = document.getElementById('quick-duel-btn');
  const launchP2Btn = document.getElementById('launch-p2-btn');
  const nextFanBtn = document.getElementById('next-fan-btn');
  const replaySameBtn = document.getElementById('replay-same-btn');
  const downloadCardBtn = document.getElementById('download-card-btn');
  const touchActionBar = document.getElementById('touch-action-bar');
  const touchNovaBtn = document.getElementById('touch-nova-btn');
  const touchDashBtn = document.getElementById('touch-dash-btn');
  const openSpectatorBtn = document.getElementById('open-spectator-btn');
  const cvdBtn = document.getElementById('cvd-btn');
  const muteBtn = document.getElementById('mute-btn');
  const adminBtn = document.getElementById('admin-btn');
  const closeAdminBtn = document.getElementById('close-admin-btn');
  const saveAdminBtn = document.getElementById('save-admin-btn');
  const resetBoothBtn = document.getElementById('reset-booth-btn');
  const exportJsonBtn = document.getElementById('export-json-btn');
  const runEnduranceBtn = document.getElementById('run-endurance-btn');
  const gamepadBadge = document.getElementById('gamepad-badge');

  let lifecycle = 'ATTRACT'; // ATTRACT | COUNTDOWN | PLAYING | DUEL_HANDOFF | RESULTS
  let isDuelSelected = false;
  let duelSession = null; // { active: true, stage: 1|2, modeId, seed, p1Tag, p2Tag, p1Summary, p1Ghost }
  let countdownSec = 0;
  let lastCountdownWhole = 0;
  let idleResetRemaining = IDLE_RESET_SECONDS;
  let lastSummary = null;
  let lastRank = null;
  let lastBroadcastMs = 0;
  let prevGamepadShoot = false;
  let prevGamepadDash = false;
  let prevGamepadNova = false;

  // Initialize controls
  seedInput.value = params.get('seed') || initialState.activeTournamentSeed;
  modeSelect.value = initialState.defaultModeId;
  if (difficultySelect) {
    difficultySelect.value = params.get('difficulty') || initialState.defaultDifficultyId || 'pro';
  }
  updateCvdButtonLabel(initialState.cvdHighContrast);
  renderSidebarLeaderboard(kiosk);
  renderBoothTelemetryBar(kiosk);

  function updateCvdButtonLabel(on) {
    cvdBtn.textContent = on ? 'CVD PALETTE: ON' : 'CVD PALETTE: OFF';
    cvdBtn.classList.toggle('accent-border', on);
  }

  function setDuelTab(enabled) {
    isDuelSelected = Boolean(enabled);
    soloTabBtn.classList.toggle('tab-active', !isDuelSelected);
    duelTabBtn.classList.toggle('tab-active', isDuelSelected);
    p2FieldWrap.classList.toggle('hidden', !isDuelSelected);
    startBtn.textContent = isDuelSelected
      ? 'START 1v1 BOOTH DUEL (ENTER / SPACE)'
      : 'START BOOTH GAUNTLET (ENTER / SPACE)';
  }

  function enterAttractMode() {
    lifecycle = 'ATTRACT';
    duelSession = null;
    synth.stopMusicLoop();
    const st = kiosk.getState();
    arena.configure({
      mode: st.defaultModeId,
      difficulty: st.defaultDifficultyId || 'pro',
      seed: st.activeTournamentSeed,
      callsign: 'AI-DEMO',
      attractMode: true,
      ghost: null
    });
    attractOverlay.classList.remove('hidden');
    handoffOverlay.classList.add('hidden');
    resultsOverlay.classList.add('hidden');
    if (touchActionBar) touchActionBar.classList.add('hidden');
    kiosk.broadcastIdleStatus('ATTRACT');
  }

  function beginCountdownForArena({ callsign, modeId, difficultyId, seed, ghost, duelLabel = '' }) {
    arena.configure({
      mode: modeId,
      difficulty: difficultyId || 'pro',
      seed,
      callsign,
      attractMode: false,
      ghost
    });
    arena.duelLabel = duelLabel;
    attractOverlay.classList.add('hidden');
    handoffOverlay.classList.add('hidden');
    resultsOverlay.classList.add('hidden');
    if (touchActionBar) touchActionBar.classList.remove('hidden');

    lifecycle = 'COUNTDOWN';
    countdownSec = 2.3;
    lastCountdownWhole = 3;
    synth.playCountdownTick(false);
    kiosk.broadcastIdleStatus(`COUNTDOWN · ${callsign}`);
  }

  function startFanSession(overrideModeId = null, keepCallsign = false, forceDuel = null, overrideDiffId = null) {
    synth.unlock();
    const st = kiosk.getState();
    const chosenMode = overrideModeId || modeSelect.value || st.defaultModeId;
    const chosenDiff = overrideDiffId || (difficultySelect ? difficultySelect.value : null) || st.defaultDifficultyId || 'pro';
    const p1Tag = sanitizeCallsign(callsignInput.value || 'C9-P1');
    if (!keepCallsign) callsignInput.value = p1Tag;

    const chosenSeed = st.lockTournamentSeed
      ? st.activeTournamentSeed
      : (seedInput.value.trim().toUpperCase() || st.activeTournamentSeed);

    const runDuel = forceDuel !== null ? forceDuel : isDuelSelected;

    if (runDuel) {
      let p2Tag = sanitizeCallsign(callsignP2Input.value || 'C9-P2');
      if (p2Tag === p1Tag) p2Tag = `${p1Tag.slice(0, 9)}-2`;
      callsignP2Input.value = p2Tag;

      duelSession = {
        active: true,
        stage: 1,
        modeId: chosenMode,
        difficultyId: chosenDiff,
        seed: chosenSeed,
        p1Tag,
        p2Tag,
        p1Summary: null,
        p1Ghost: null
      };

      beginCountdownForArena({
        callsign: p1Tag,
        modeId: chosenMode,
        difficultyId: chosenDiff,
        seed: chosenSeed,
        ghost: kiosk.getChampionGhostForMode(chosenMode),
        duelLabel: '1v1 DUEL [P1/2]'
      });
      return;
    }

    duelSession = null;
    beginCountdownForArena({
      callsign: p1Tag,
      modeId: chosenMode,
      difficultyId: chosenDiff,
      seed: chosenSeed,
      ghost: kiosk.getChampionGhostForMode(chosenMode),
      duelLabel: ''
    });
  }

  function startDuelPlayerTwo() {
    if (!duelSession || duelSession.stage !== 1) return;
    synth.unlock();
    duelSession.stage = 2;
    beginCountdownForArena({
      callsign: duelSession.p2Tag,
      modeId: duelSession.modeId,
      difficultyId: duelSession.difficultyId,
      seed: duelSession.seed,
      ghost: duelSession.p1Ghost,
      duelLabel: `1v1 VS ${duelSession.p1Tag}`
    });
  }

  function handleMatchCompleted(summary) {
    if (touchActionBar) touchActionBar.classList.add('hidden');
    const recordedGhost = arena.getRecordedGhost();
    const recorded = kiosk.recordCompletedMatch(summary, recordedGhost);
    renderSidebarLeaderboard(kiosk, recorded.entry.id);
    renderBoothTelemetryBar(kiosk);

    // Check if we are halfway through a 1v1 Friend Booth Duel (Player 1 just finished!)
    if (duelSession && duelSession.active && duelSession.stage === 1) {
      duelSession.p1Summary = summary;
      duelSession.p1Ghost = recordedGhost;
      lifecycle = 'DUEL_HANDOFF';
      idleResetRemaining = 45;

      document.getElementById('handoff-p1-line').textContent =
        `${summary.callsign} SET TARGET: ${summary.score.toLocaleString()} PTS (${summary.medianReactionMs} ms · ${summary.accuracyPct}% ACC)`;
      document.getElementById('handoff-p2-title').textContent =
        `UP NEXT: ${duelSession.p2Tag} — RACE ${summary.callsign}'S LIVE GOLDEN GHOST!`;
      handoffOverlay.classList.remove('hidden');
      kiosk.broadcastIdleStatus(`1v1 HANDOFF · ${duelSession.p2Tag} UP NEXT`);
      return;
    }

    lifecycle = 'RESULTS';
    idleResetRemaining = IDLE_RESET_SECONDS;

    let duelReport = null;
    if (duelSession && duelSession.active && duelSession.stage === 2 && duelSession.p1Summary) {
      const p1 = duelSession.p1Summary;
      const p2 = summary;
      const p2Won = p2.score > p1.score || (p2.score === p1.score && p2.medianReactionMs < p1.medianReactionMs);
      const winner = p2Won ? p2 : p1;
      const loser = p2Won ? p1 : p2;
      duelReport = {
        winnerCallsign: winner.callsign,
        loserCallsign: loser.callsign,
        winnerScore: winner.score,
        loserScore: loser.score,
        margin: Math.abs(winner.score - loser.score),
        winnerReactionMs: winner.medianReactionMs
      };
      kiosk.broadcastDuelResult(duelReport);
    }

    lastSummary = summary;
    lastRank = recorded.rank;
    populateResultsOverlay(summary, recorded, duelReport);
    resultsOverlay.classList.remove('hidden');
  }

  function toArenaCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = ARENA_WIDTH / Math.max(1, rect.width);
    const scaleY = ARENA_HEIGHT / Math.max(1, rect.height);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  canvas.addEventListener('pointermove', (ev) => {
    if (lifecycle !== 'PLAYING' && lifecycle !== 'COUNTDOWN') return;
    const pt = toArenaCoords(ev.clientX, ev.clientY);
    arena.setCursor(pt.x, pt.y);
  });

  canvas.addEventListener('pointerdown', (ev) => {
    if (lifecycle === 'ATTRACT') {
      startFanSession();
      return;
    }
    if (lifecycle !== 'PLAYING') return;
    ev.preventDefault();
    const pt = toArenaCoords(ev.clientX, ev.clientY);
    if (ev.button === 1) {
      const nova = arena.triggerSkyNova();
      if (nova) synth.handleArenaEvents(arena.events);
      return;
    }
    if (ev.button === 2) {
      const dashed = arena.triggerDash(pt.x, pt.y);
      if (dashed) synth.handleArenaEvents([{ type: 'dash', pan: 0 }]);
      return;
    }
    arena.setFiring(true);
    arena.fireShot(pt.x, pt.y);
    synth.handleArenaEvents(arena.events);
    pulseGamepadHaptics(arena.events);
  });

  window.addEventListener('pointerup', () => arena.setFiring(false));
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  if (touchNovaBtn) {
    touchNovaBtn.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (lifecycle === 'PLAYING') {
        const nova = arena.triggerSkyNova();
        if (nova) synth.handleArenaEvents(arena.events);
      }
    });
  }

  touchDashBtn.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    if (lifecycle === 'PLAYING') {
      const dashed = arena.triggerDash(arena.cursor.x + 110, arena.cursor.y);
      if (dashed) synth.handleArenaEvents([{ type: 'dash', pan: 0 }]);
    }
  });

  window.addEventListener('keydown', (ev) => {
    idleResetRemaining = IDLE_RESET_SECONDS;
    const activeTag = document.activeElement;
    if (activeTag === callsignInput || activeTag === callsignP2Input || activeTag === seedInput) {
      if (ev.key === 'Enter' && lifecycle === 'ATTRACT') {
        ev.preventDefault();
        startFanSession();
      }
      return;
    }

    if (lifecycle === 'PLAYING' && (ev.code === 'KeyE' || ev.code === 'KeyQ' || ev.code === 'ShiftLeft' || ev.code === 'ShiftRight')) {
      ev.preventDefault();
      const nova = arena.triggerSkyNova();
      if (nova) {
        synth.handleArenaEvents(arena.events);
        pulseGamepadHaptics([{ type: 'sky_surge' }]);
      }
      return;
    }

    if (ev.code === 'Space') {
      if (lifecycle === 'PLAYING') {
        ev.preventDefault();
        const dashed = arena.triggerDash();
        if (dashed) synth.handleArenaEvents([{ type: 'dash', pan: 0 }]);
      } else if (lifecycle === 'DUEL_HANDOFF') {
        ev.preventDefault();
        startDuelPlayerTwo();
      } else if (lifecycle === 'RESULTS') {
        ev.preventDefault();
        resetForNextFanInLine();
      } else if (lifecycle === 'ATTRACT' && adminModal.classList.contains('hidden')) {
        ev.preventDefault();
        startFanSession();
      }
    }
  });

  // HTML5 Gamepad / Esports Controller Polling & Rumble Haptics
  window.addEventListener('gamepadconnected', () => {
    if (gamepadBadge) gamepadBadge.classList.remove('hidden');
  });
  window.addEventListener('gamepaddisconnected', () => {
    if (gamepadBadge) gamepadBadge.classList.add('hidden');
  });

  function pollGamepad(dt) {
    if (typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    const gp = pads && Array.from(pads).find((p) => p && p.connected);
    if (!gp) return;
    if (gamepadBadge && gamepadBadge.classList.contains('hidden')) {
      gamepadBadge.classList.remove('hidden');
    }

    const axX = Math.abs(gp.axes[0] || 0) > 0.12 ? gp.axes[0] : (Math.abs(gp.axes[2] || 0) > 0.12 ? gp.axes[2] : 0);
    const axY = Math.abs(gp.axes[1] || 0) > 0.12 ? gp.axes[1] : (Math.abs(gp.axes[3] || 0) > 0.12 ? gp.axes[3] : 0);

    if ((axX !== 0 || axY !== 0) && (lifecycle === 'PLAYING' || lifecycle === 'COUNTDOWN')) {
      const speed = 780;
      arena.setCursor(arena.cursor.x + axX * speed * dt, arena.cursor.y + axY * speed * dt);
    }

    const shootPressed = Boolean(gp.buttons[0]?.pressed || gp.buttons[7]?.pressed || gp.buttons[5]?.pressed);
    const dashPressed = Boolean(gp.buttons[1]?.pressed || gp.buttons[4]?.pressed || gp.buttons[6]?.pressed);
    const novaPressed = Boolean(gp.buttons[3]?.pressed || gp.buttons[2]?.pressed);
    const startPressed = Boolean(gp.buttons[9]?.pressed);

    if (lifecycle === 'PLAYING') {
      arena.setFiring(shootPressed);
      if (shootPressed && !prevGamepadShoot) {
        arena.fireShot(arena.cursor.x, arena.cursor.y);
        synth.handleArenaEvents(arena.events);
        pulseGamepadHaptics(arena.events, gp);
      }
      if (dashPressed && !prevGamepadDash) {
        const dashed = arena.triggerDash(arena.cursor.x + axX * 150, arena.cursor.y + axY * 150);
        if (dashed) synth.handleArenaEvents([{ type: 'dash', pan: 0 }]);
      }
      if (novaPressed && !prevGamepadNova) {
        const nova = arena.triggerSkyNova();
        if (nova) {
          synth.handleArenaEvents(arena.events);
          pulseGamepadHaptics([{ type: 'sky_surge' }], gp);
        }
      }
    } else if (startPressed && !prevGamepadShoot) {
      if (lifecycle === 'ATTRACT') startFanSession();
      else if (lifecycle === 'DUEL_HANDOFF') startDuelPlayerTwo();
      else if (lifecycle === 'RESULTS') resetForNextFanInLine();
    }

    prevGamepadShoot = shootPressed || startPressed;
    prevGamepadDash = dashPressed;
    prevGamepadNova = novaPressed;
  }

  function pulseGamepadHaptics(events = [], padOverride = null) {
    if (!events.some((e) => e.type === 'bullseye' || e.type === 'boss_break' || e.type === 'sky_surge')) return;
    if (typeof navigator.getGamepads !== 'function') return;
    const gp = padOverride || Array.from(navigator.getGamepads() || []).find((p) => p && p.connected);
    if (gp && gp.vibrationActuator && typeof gp.vibrationActuator.playEffect === 'function') {
      gp.vibrationActuator.playEffect('dual-rumble', {
        duration: 85,
        strongMagnitude: 0.45,
        weakMagnitude: 0.75
      }).catch(() => {});
    }
  }

  function resetForNextFanInLine() {
    callsignInput.value = '';
    callsignP2Input.value = '';
    enterAttractMode();
    setTimeout(() => callsignInput.focus(), 40);
  }

  // Button Bindings
  soloTabBtn.addEventListener('click', () => setDuelTab(false));
  duelTabBtn.addEventListener('click', () => setDuelTab(true));
  startBtn.addEventListener('click', () => startFanSession());
  quickDuelBtn.addEventListener('click', () => {
    setDuelTab(true);
    modeSelect.value = 'apm_30';
    if (!callsignInput.value.trim()) callsignInput.value = 'C9-BLUE';
    if (!callsignP2Input.value.trim()) callsignP2Input.value = 'JB-PINK';
    startFanSession('apm_30', true, true);
  });
  launchP2Btn.addEventListener('click', () => startDuelPlayerTwo());
  nextFanBtn.addEventListener('click', () => resetForNextFanInLine());
  replaySameBtn.addEventListener('click', () => startFanSession(null, true, Boolean(duelSession)));
  downloadCardBtn.addEventListener('click', () => {
    if (lastSummary) exportPlayerCardPng(lastSummary, lastRank);
  });

  openSpectatorBtn.addEventListener('click', () => {
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('mode', 'spectator');
    window.open(url.toString(), 'skypulse_c9_spectator', 'width=1280,height=800');
  });

  cvdBtn.addEventListener('click', () => {
    const on = kiosk.toggleCvdHighContrast();
    renderer.setCvdMode(on);
    updateCvdButtonLabel(on);
  });

  muteBtn.addEventListener('click', () => {
    const muted = synth.toggleMute();
    muteBtn.textContent = muted ? 'AUDIO: MUTED' : 'AUDIO: STEREO SYNTH';
    if (!muted && lifecycle === 'PLAYING') synth.startMusicLoop(arena.phaseIndex);
  });

  adminBtn.addEventListener('click', () => {
    const st = kiosk.getState();
    document.getElementById('admin-booth-name').value = st.boothName;
    document.getElementById('admin-seed').value = st.activeTournamentSeed;
    document.getElementById('admin-lock-seed').checked = st.lockTournamentSeed;
    adminModal.classList.remove('hidden');
  });

  closeAdminBtn.addEventListener('click', () => adminModal.classList.add('hidden'));

  saveAdminBtn.addEventListener('click', () => {
    const updated = kiosk.updateBoothConfig({
      boothName: document.getElementById('admin-booth-name').value,
      activeTournamentSeed: document.getElementById('admin-seed').value,
      lockTournamentSeed: document.getElementById('admin-lock-seed').checked,
      defaultModeId: modeSelect.value,
      defaultDifficultyId: difficultySelect ? difficultySelect.value : 'pro'
    });
    seedInput.value = updated.activeTournamentSeed;
    renderBoothTelemetryBar(kiosk);
    adminModal.classList.add('hidden');
  });

  resetBoothBtn.addEventListener('click', () => {
    kiosk.resetBoothDay({ keepPacesetters: true });
    renderSidebarLeaderboard(kiosk);
    renderBoothTelemetryBar(kiosk);
    adminModal.classList.add('hidden');
  });

  exportJsonBtn.addEventListener('click', () => {
    const blob = new Blob([kiosk.exportBoothBackupJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `skypulse-c9-booth-leaderboard-${Date.now()}.json`;
    a.click();
  });

  runEnduranceBtn.addEventListener('click', () => {
    const outEl = document.getElementById('endurance-result');
    const report = runSustainedBoothEnduranceBenchmark(500);
    outEl.classList.remove('hidden');
    outEl.textContent = `PASS · ${report.sessionsSimulated} consecutive player resets verified in ${report.elapsedMs} ms (${report.avgResetUs} µs/reset · ${report.leakedEntities} leaked entities).`;
  });

  // Expose deterministic test/capture hook
  window.__SKYPULSE_KIOSK__ = {
    arena,
    kiosk,
    renderer,
    startFanSession,
    startDuelPlayerTwo,
    setDuelTab,
    enterAttractMode,
    getLifecycle: () => lifecycle
  };

  if (params.get('autostart') === '1') {
    callsignInput.value = params.get('callsign') || 'C9-PRO';
    startFanSession(params.get('gameMode') || 'combine_75');
  }

  let prevTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    pollGamepad(dt);

    let countdownLabel = '';
    let countdownSub = '';
    if (lifecycle === 'COUNTDOWN') {
      countdownSec -= dt;
      const whole = Math.ceil(countdownSec * 1.25);
      if (whole !== lastCountdownWhole && whole > 0) {
        lastCountdownWhole = whole;
        synth.playCountdownTick(false);
      }
      countdownLabel = countdownSec > 0.35 ? String(Math.max(1, Math.ceil(countdownSec))) : "SKY'S THE LIMIT!";
      countdownSub = arena.activeGhost
        ? `RACING LIVE GOLDEN GHOST: ${arena.activeGhost.callsign} (${arena.activeGhost.finalScore.toLocaleString()} PTS)`
        : 'LEFT-CLICK: SHOOT / TRACK BEAM   ·   RIGHT-CLICK OR SPACE: SKY-DASH';
      if (countdownSec <= 0) {
        lifecycle = 'PLAYING';
        synth.playCountdownTick(true);
        synth.startMusicLoop(1);
      }
    } else if (lifecycle === 'PLAYING') {
      const events = arena.step(dt);
      if (touchNovaBtn) {
        const ready = arena.novaCharge >= 100;
        touchNovaBtn.classList.toggle('nova-ready', ready);
        touchNovaBtn.textContent = arena.bulletTimeRemainingSec > 0
          ? `BULLET-TIME ${arena.bulletTimeRemainingSec.toFixed(1)}s`
          : (ready ? '★ SKY-NOVA READY [E]' : `SKY-NOVA [E]: ${Math.floor(arena.novaCharge)}%`);
      }
      if (events.length > 0) {
        synth.handleArenaEvents(events);
        if (events.some((e) => e.type === 'match_complete')) {
          handleMatchCompleted(arena.getSummary());
        }
      }
      if (now - lastBroadcastMs >= 66) {
        lastBroadcastMs = now;
        kiosk.broadcastLiveTelemetry(arena.getLiveSnapshot());
      }
    } else if (lifecycle === 'ATTRACT') {
      const events = arena.step(dt);
      if (events.some((e) => e.type === 'match_complete')) {
        arena.reset();
      }
    } else if (lifecycle === 'RESULTS' || lifecycle === 'DUEL_HANDOFF') {
      idleResetRemaining -= dt;
      const autoResetEl = document.getElementById('auto-reset-timer');
      if (autoResetEl && lifecycle === 'RESULTS') {
        autoResetEl.textContent = `Auto-resetting kiosk for next fan in ${Math.max(1, Math.ceil(idleResetRemaining))}s`;
      }
      if (idleResetRemaining <= 0) {
        enterAttractMode();
      }
    }

    renderer.renderArena(arena, {
      countdownLabel,
      countdownSub,
      duelLabel: arena.duelLabel || ''
    });
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

function renderBoothTelemetryBar(kiosk) {
  const st = kiosk.getState();
  const titleEl = document.getElementById('booth-title');
  const sessionsEl = document.getElementById('stat-sessions');
  const highEl = document.getElementById('stat-highscore');
  const reflexEl = document.getElementById('stat-reflex');
  const seedEl = document.getElementById('stat-seed');

  if (titleEl) titleEl.textContent = st.boothName;
  if (sessionsEl) sessionsEl.textContent = String(st.totalSessionsPlayed);
  if (highEl) highEl.textContent = st.highestScore.toLocaleString();
  if (reflexEl) reflexEl.textContent = `${st.fastestReactionMs} ms`;
  if (seedEl) seedEl.textContent = st.activeTournamentSeed;
}

function renderSidebarLeaderboard(kiosk, highlightId = null) {
  const listEl = document.getElementById('leaderboard-list');
  if (!listEl) return;
  const top = kiosk.getTopLeaderboard(10);

  listEl.innerHTML = top.map((item, idx) => {
    const rank = idx + 1;
    const isHighlight = item.id === highlightId;
    const medalClass = rank === 1 ? 'rank-gold' : (rank === 2 ? 'rank-silver' : (rank === 3 ? 'rank-bronze' : ''));
    return `
      <li class="lb-row ${medalClass} ${isHighlight ? 'lb-highlight' : ''}">
        <span class="lb-rank">#${rank}</span>
        <div class="lb-main">
          <div class="lb-name">${escapeHtml(item.callsign)} ${item.isPacesetter ? '<span class="pace-tag">PACE</span>' : '<span class="live-tag">FAN</span>'}</div>
          <div class="lb-meta">${escapeHtml(item.tierLabel)} · ${item.medianReactionMs}ms · ${item.accuracyPct}%</div>
        </div>
        <span class="lb-score">${item.score.toLocaleString()}</span>
      </li>
    `;
  }).join('');
}

function populateResultsOverlay(summary, recorded, duelReport = null) {
  document.getElementById('res-callsign').textContent = summary.callsign;
  const tierEl = document.getElementById('res-tier');
  const aegisTag = summary.suddenDeathEliminated
    ? 'SUDDEN DEATH ELIMINATED'
    : (summary.flawlessAegis ? 'FLAWLESS AEGIS +15%' : `HEAT LV.${summary.peakHeatLevel || 1}`);
  tierEl.textContent = `${summary.tier.label} · ${summary.skyRating} SR · ${summary.difficultyShortTag || 'C9 PRO'} · ${aegisTag}`;
  tierEl.style.color = summary.suddenDeathEliminated ? '#EF4444' : summary.tier.accent;

  const duelBanner = document.getElementById('res-duel-banner');
  if (duelReport) {
    duelBanner.classList.remove('hidden');
    duelBanner.textContent =
      `1v1 BOOTH DUEL CHAMPION: ${duelReport.winnerCallsign} DEFEATED ${duelReport.loserCallsign} BY +${duelReport.margin.toLocaleString()} PTS!`;
  } else {
    duelBanner.classList.add('hidden');
  }

  const rankBadge = document.getElementById('res-rank-badge');
  if (recorded.isNewBoothRecord) {
    rankBadge.textContent = 'NEW #1 BOOTH CHAMPIONSHIP RECORD & GHOST SAVED!';
    rankBadge.className = 'rank-pill record';
  } else if (recorded.rank) {
    rankBadge.textContent = `BOOTH LEADERBOARD RANK #${recorded.rank}`;
    rankBadge.className = 'rank-pill';
  } else {
    rankBadge.textContent = 'COMBINE TELEMETRY LOGGED';
    rankBadge.className = 'rank-pill';
  }

  document.getElementById('res-score').textContent = summary.score.toLocaleString();
  document.getElementById('res-reaction').textContent = `${summary.medianReactionMs} ms`;
  document.getElementById('res-accuracy').textContent = `${summary.accuracyPct}%`;
  document.getElementById('res-tracking').textContent = `${summary.trackingPct}%`;
  document.getElementById('res-combo').textContent = `${summary.peakCombo}x`;
  document.getElementById('res-tpm').textContent = `${summary.apm || Math.round(summary.targetsPerMin)} APM`;
  document.getElementById('res-coach').textContent = summary.coachCallout;

  const delta = summary.proComparison.reactionDeltaMs;
  document.getElementById('res-pro-bench').textContent = delta <= 0
    ? `${Math.abs(delta)} ms faster than Pro baseline (${summary.proComparison.proBaselineReactionMs} ms)!`
    : `+${delta} ms vs Pro baseline (${summary.proComparison.proBaselineReactionMs} ms) · Crits: ${summary.bullseyePct}%`;

  renderSkillRadarChart(document.getElementById('skill-radar-canvas'), summary.radar);

  // Render 100% Air-Gapped Offline QR Code for smartphone take-home Player Card!
  const qrCanvas = document.getElementById('qr-card-canvas');
  const qrLink = document.getElementById('qr-verify-link');
  const shareUrl = buildCardShareUrl(summary, recorded.rank || 0);
  if (qrCanvas) {
    try {
      drawQrToCanvas(qrCanvas, shareUrl);
    } catch {
      // ignore
    }
  }
  if (qrLink) {
    qrLink.href = shareUrl;
  }
}

/**
 * View 2: Dual-Monitor Big-Screen Spectator TV (`?mode=spectator`)
 */
function bootSpectatorView(kiosk) {
  document.body.classList.add('spectator-body');
  const root = document.getElementById('app-shell');
  root.innerHTML = `
    <div class="spec-shell">
      <header class="spec-header">
        <div>
          <div class="spec-eyebrow">CLOUD9 x JETBRAINS · ZERO-WIFI DUAL-MONITOR BOOTH BROADCAST</div>
          <h1 id="spec-booth-title" class="spec-title">CLOUD9 EVENT BOOTH LIVE LEADERBOARD</h1>
        </div>
        <div class="spec-kpis">
          <div class="spec-kpi"><span>FANS PLAYED</span><strong id="spec-sessions">0</strong></div>
          <div class="spec-kpi"><span>BOOTH RECORD</span><strong id="spec-high">0</strong></div>
          <div class="spec-kpi"><span>FASTEST REFLEX</span><strong id="spec-reflex">-- ms</strong></div>
          <div class="spec-kpi"><span>ACTIVE SEED</span><strong id="spec-seed">--</strong></div>
        </div>
      </header>

      <main class="spec-grid">
        <section class="spec-live-card">
          <div class="spec-section-head">
            <span class="pulse-dot"></span>
            <span id="spec-live-status">KIOSK READY · WAITING FOR NEXT CHALLENGER</span>
          </div>
          <div class="spec-live-score-row">
            <div>
              <div class="spec-player-name" id="spec-live-player">ATTRACT DEMO</div>
              <div class="spec-phase-name" id="spec-live-phase">75s Cloud9 Pro Combine</div>
            </div>
            <div class="spec-big-score" id="spec-live-score">0</div>
          </div>
          <canvas id="spec-mini-arena" width="640" height="360"></canvas>
          <div class="spec-live-metrics">
            <div><span>COMBO</span><strong id="spec-live-combo">0x</strong></div>
            <div><span>VS #1 GHOST</span><strong id="spec-live-ghost">--</strong></div>
            <div><span>ACCURACY</span><strong id="spec-live-acc">100%</strong></div>
            <div><span>TIME LEFT</span><strong id="spec-live-time">75.0s</strong></div>
          </div>
        </section>

        <section class="spec-podium-card">
          <div class="spec-section-head">TODAY'S TOP 10 BOOTH CHAMPIONS (LOCAL OFFLINE SYNC)</div>
          <ol id="spec-podium-list" class="spec-podium-list"></ol>
        </section>
      </main>

      <footer class="compliance-footer">
        Independent hackathon project created by Abhigyan Singh (Indratos) for the Cloud9 x JetBrains: Sky's The Limit Hackathon.
        Not owned or officially endorsed by Cloud9, JetBrains, or Riot Games. 100% original procedural vector graphics &amp; WebAudio.
      </footer>
    </div>
  `;

  const miniCanvas = document.getElementById('spec-mini-arena');
  const mctx = miniCanvas.getContext('2d');

  function refreshBoard(highlightId = null) {
    const st = kiosk.reloadFromStorage();
    document.getElementById('spec-booth-title').textContent = st.boothName;
    document.getElementById('spec-sessions').textContent = String(st.totalSessionsPlayed);
    document.getElementById('spec-high').textContent = st.highestScore.toLocaleString();
    document.getElementById('spec-reflex').textContent = `${st.fastestReactionMs} ms`;
    document.getElementById('spec-seed').textContent = st.activeTournamentSeed;

    const top = kiosk.getTopLeaderboard(10);
    document.getElementById('spec-podium-list').innerHTML = top.map((item, idx) => `
      <li class="spec-lb-row ${idx < 3 ? `podium-${idx + 1}` : ''} ${item.id === highlightId ? 'lb-highlight' : ''}">
        <span class="spec-rank">#${idx + 1}</span>
        <div class="spec-who">
          <strong>${escapeHtml(item.callsign)}</strong>
          <span>${escapeHtml(item.tierLabel)} · ${item.medianReactionMs} ms · ${item.accuracyPct}% acc</span>
        </div>
        <strong class="spec-pts">${item.score.toLocaleString()}</strong>
      </li>
    `).join('');
  }

  function drawMiniRadar(snapshot) {
    mctx.fillStyle = '#040A18';
    mctx.fillRect(0, 0, 640, 360);
    mctx.strokeStyle = 'rgba(0, 174, 239, 0.14)';
    for (let x = 0; x < 640; x += 64) {
      mctx.beginPath(); mctx.moveTo(x, 0); mctx.lineTo(x, 360); mctx.stroke();
    }
    for (let y = 0; y < 360; y += 60) {
      mctx.beginPath(); mctx.moveTo(0, y); mctx.lineTo(640, y); mctx.stroke();
    }
    if (!snapshot) return;
    for (const t of snapshot.targets || []) {
      mctx.fillStyle = t.color || '#00AEEF';
      mctx.beginPath();
      mctx.arc(t.x * 0.5, t.y * 0.5, Math.max(6, t.r * 0.5), 0, Math.PI * 2);
      mctx.fill();
    }
    if (snapshot.cursor) {
      mctx.strokeStyle = '#FACC15';
      mctx.lineWidth = 2;
      mctx.beginPath();
      mctx.arc(snapshot.cursor.x * 0.5, snapshot.cursor.y * 0.5, 9, 0, Math.PI * 2);
      mctx.stroke();
    }
  }

  refreshBoard();
  drawMiniRadar(null);

  kiosk.subscribe((msg) => {
    if (msg.type === 'LIVE_MATCH_TICK' && msg.snapshot) {
      const s = msg.snapshot;
      document.getElementById('spec-live-status').textContent = s.skySurgeActive
        ? 'LIVE MATCH · 2.5x SKY-SURGE OVERDRIVE!'
        : 'LIVE ON KIOSK STAGE NOW';
      document.getElementById('spec-live-player').textContent = s.callsign;
      document.getElementById('spec-live-phase').textContent = s.phaseTitle;
      document.getElementById('spec-live-score').textContent = s.score.toLocaleString();
      document.getElementById('spec-live-combo').textContent = `${s.combo}x`;
      const ghostEl = document.getElementById('spec-live-ghost');
      if (typeof s.ghostDelta === 'number') {
        const sign = s.ghostDelta >= 0 ? '+' : '';
        ghostEl.textContent = `${sign}${s.ghostDelta.toLocaleString()}`;
        ghostEl.style.color = s.ghostDelta >= 0 ? '#34D399' : '#FB7185';
      } else {
        ghostEl.textContent = `${s.multiplier.toFixed(2)}x`;
      }
      document.getElementById('spec-live-acc').textContent = `${s.accuracyPct}%`;
      document.getElementById('spec-live-time').textContent = `${s.remainingSec.toFixed(1)}s`;
      drawMiniRadar(s);
    } else if (msg.type === 'LEADERBOARD_UPDATED') {
      document.getElementById('spec-live-status').textContent =
        `MATCH COMPLETE · ${msg.latestEntry.callsign} SCORED ${msg.latestEntry.score.toLocaleString()}`;
      refreshBoard(msg.latestEntry?.id);
    } else if (msg.type === 'DUEL_COMPLETED' && msg.duelReport) {
      document.getElementById('spec-live-status').textContent =
        `1v1 DUEL WINNER: ${msg.duelReport.winnerCallsign} (+${msg.duelReport.margin.toLocaleString()} PTS)!`;
      refreshBoard();
    } else if (msg.type === 'KIOSK_STATUS') {
      document.getElementById('spec-live-status').textContent = `KIOSK STATUS · ${msg.status}`;
    } else if (msg.type === 'CONFIG_UPDATED' || msg.type === 'BOOTH_RESET') {
      refreshBoard();
    }
  });

  window.addEventListener('storage', (ev) => {
    if (ev.key === STORAGE_KEY) refreshBoard();
  });
}

/**
 * View 3: Smartphone QR Take-Home Verified Player Card (`?c=<signed-token>`)
 */
function bootMobileVerifiedCardView(card) {
  const root = document.getElementById('app-shell');
  const challengeUrl = `./?seed=${encodeURIComponent(card.seed)}&autostart=1&gameMode=${encodeURIComponent(card.modeId)}`;
  root.innerHTML = `
    <div class="mobile-card-shell">
      <div class="verified-card">
        <div class="verified-top-row">
          <span class="badge-sky">SKYPULSE C9 BOOTH COMBINE</span>
          <span class="badge-offline">FNV-1A SIGNED · #${escapeHtml(card.signature)}</span>
        </div>
        <h1 class="verified-callsign">${escapeHtml(card.callsign)}</h1>
        <div class="verified-tier" style="color:${card.tier.accent}">
          ${escapeHtml(card.tier.label)} · ${card.skyRating} SR${card.rank ? ` · BOOTH RANK #${card.rank}` : ''}
        </div>
        <div class="verified-score-big">${card.score.toLocaleString()} <span>PTS</span></div>

        <canvas id="mobile-radar-canvas" width="295" height="235"></canvas>

        <div class="metrics-grid">
          <div class="metric-tile"><span>MEDIAN REFLEX</span><strong>${card.medianReactionMs} ms</strong></div>
          <div class="metric-tile"><span>FLICK ACCURACY</span><strong>${card.accuracyPct}%</strong></div>
          <div class="metric-tile"><span>STRAFE LOCK</span><strong>${card.trackingPct}%</strong></div>
          <div class="metric-tile"><span>PEAK COMBO</span><strong>${card.peakCombo}x</strong></div>
          <div class="metric-tile"><span>DRILL MODE</span><strong>${escapeHtml(card.modeId.toUpperCase())}</strong></div>
          <div class="metric-tile"><span>FAIRNESS SEED</span><strong>${escapeHtml(card.seed)}</strong></div>
        </div>

        <div class="cta-row" style="margin-top:14px;">
          <a href="${challengeUrl}" class="btn-primary" style="text-decoration:none;text-align:center;">
            CHALLENGE THIS EXACT SEED NOW
          </a>
        </div>
      </div>
      <footer class="compliance-footer">
        Independent Cloud9 x JetBrains Hackathon entry by Abhigyan Singh (Indratos). Not officially endorsed by Cloud9, JetBrains, or Riot Games.
      </footer>
    </div>
  `;

  renderSkillRadarChart(document.getElementById('mobile-radar-canvas'), card.radar);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
