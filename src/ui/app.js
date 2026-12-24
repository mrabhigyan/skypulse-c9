/**
 * SkyPulse C9 — Main Booth Kiosk Application & Dual-Monitor Live Spectator Controller
 *
 * Supports two runtime views from the exact same offline PWA bundle:
 *   1. Default Kiosk Player Station (`index.html`)
 *   2. 2nd-Monitor Big-Screen Booth Spectator TV (`index.html?mode=spectator`)
 */

import { SkyPulseArena, ARENA_WIDTH, ARENA_HEIGHT } from '../engine/arena.js';
import { BoothKioskManager, sanitizeCallsign, STORAGE_KEY } from '../engine/kiosk.js';
import { SkyPulseAudioSynth } from '../audio/synth.js';
import { SkyPulseRenderer, renderSkillRadarChart, exportPlayerCardPng } from './renderer.js';

const IDLE_RESET_SECONDS = 35;

export function bootSkyPulseApp() {
  const params = new URLSearchParams(window.location.search);
  const isSpectatorMode = params.get('mode') === 'spectator';

  const kiosk = new BoothKioskManager();

  if (isSpectatorMode) {
    bootSpectatorView(kiosk);
    return;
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

  const arena = new SkyPulseArena({
    mode: initialState.defaultModeId,
    seed: initialState.activeTournamentSeed,
    callsign: 'C9-FAN',
    attractMode: true
  });

  // UI DOM references
  const attractOverlay = document.getElementById('attract-overlay');
  const resultsOverlay = document.getElementById('results-overlay');
  const adminModal = document.getElementById('admin-modal');
  const callsignInput = document.getElementById('callsign-input');
  const modeSelect = document.getElementById('mode-select');
  const seedInput = document.getElementById('seed-input');
  const startBtn = document.getElementById('start-match-btn');
  const quick30Btn = document.getElementById('quick-30-btn');
  const nextFanBtn = document.getElementById('next-fan-btn');
  const replaySameBtn = document.getElementById('replay-same-btn');
  const downloadCardBtn = document.getElementById('download-card-btn');
  const openSpectatorBtn = document.getElementById('open-spectator-btn');
  const muteBtn = document.getElementById('mute-btn');
  const adminBtn = document.getElementById('admin-btn');
  const closeAdminBtn = document.getElementById('close-admin-btn');
  const saveAdminBtn = document.getElementById('save-admin-btn');
  const resetBoothBtn = document.getElementById('reset-booth-btn');
  const exportJsonBtn = document.getElementById('export-json-btn');

  let lifecycle = 'ATTRACT'; // ATTRACT | COUNTDOWN | PLAYING | RESULTS
  let countdownSec = 0;
  let lastCountdownWhole = 0;
  let idleResetRemaining = IDLE_RESET_SECONDS;
  let lastSummary = null;
  let lastRank = null;
  let lastBroadcastMs = 0;

  // Populate initial booth form values
  seedInput.value = initialState.activeTournamentSeed;
  modeSelect.value = initialState.defaultModeId;
  renderSidebarLeaderboard(kiosk);
  renderBoothTelemetryBar(kiosk);

  function enterAttractMode() {
    lifecycle = 'ATTRACT';
    synth.stopMusicLoop();
    const st = kiosk.getState();
    arena.configure({
      mode: st.defaultModeId,
      seed: st.activeTournamentSeed,
      callsign: 'AI-DEMO',
      attractMode: true
    });
    attractOverlay.classList.remove('hidden');
    resultsOverlay.classList.add('hidden');
    kiosk.broadcastIdleStatus('ATTRACT');
  }

  function startFanSession(overrideModeId = null, keepCallsign = false) {
    synth.unlock();
    const st = kiosk.getState();
    const chosenMode = overrideModeId || modeSelect.value || st.defaultModeId;
    const callsign = sanitizeCallsign(callsignInput.value || 'C9-FAN');
    if (!keepCallsign) {
      callsignInput.value = callsign;
    }
    const chosenSeed = st.lockTournamentSeed
      ? st.activeTournamentSeed
      : (seedInput.value.trim().toUpperCase() || st.activeTournamentSeed);

    arena.configure({
      mode: chosenMode,
      seed: chosenSeed,
      callsign,
      attractMode: false
    });

    attractOverlay.classList.add('hidden');
    resultsOverlay.classList.add('hidden');
    lifecycle = 'COUNTDOWN';
    countdownSec = 2.4;
    lastCountdownWhole = 3;
    synth.playCountdownTick(false);
    kiosk.broadcastIdleStatus(`COUNTDOWN · ${callsign}`);
  }

  function handleMatchCompleted(summary) {
    lifecycle = 'RESULTS';
    idleResetRemaining = IDLE_RESET_SECONDS;
    const recorded = kiosk.recordCompletedMatch(summary);
    lastSummary = summary;
    lastRank = recorded.rank;

    renderSidebarLeaderboard(kiosk, recorded.entry.id);
    renderBoothTelemetryBar(kiosk);
    populateResultsOverlay(summary, recorded);
    resultsOverlay.classList.remove('hidden');
  }

  // Pointer & keyboard mapping inside 1280x720 virtual arena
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
    if (ev.button === 2) {
      const dashed = arena.triggerDash(pt.x, pt.y);
      if (dashed) synth.handleArenaEvents([{ type: 'dash' }]);
      return;
    }
    arena.setFiring(true);
    arena.fireShot(pt.x, pt.y);
    synth.handleArenaEvents(arena.events);
  });

  window.addEventListener('pointerup', () => {
    arena.setFiring(false);
  });

  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  window.addEventListener('keydown', (ev) => {
    idleResetRemaining = IDLE_RESET_SECONDS;
    if (document.activeElement === callsignInput || document.activeElement === seedInput) {
      if (ev.key === 'Enter' && lifecycle === 'ATTRACT') {
        ev.preventDefault();
        startFanSession();
      }
      return;
    }

    if (ev.code === 'Space') {
      if (lifecycle === 'PLAYING') {
        ev.preventDefault();
        const dashed = arena.triggerDash();
        if (dashed) synth.handleArenaEvents([{ type: 'dash' }]);
      } else if (lifecycle === 'RESULTS') {
        ev.preventDefault();
        resetForNextFanInLine();
      } else if (lifecycle === 'ATTRACT' && adminModal.classList.contains('hidden')) {
        ev.preventDefault();
        startFanSession();
      }
    }
  });

  function resetForNextFanInLine() {
    callsignInput.value = '';
    enterAttractMode();
    setTimeout(() => callsignInput.focus(), 40);
  }

  // Button bindings
  startBtn.addEventListener('click', () => startFanSession());
  quick30Btn.addEventListener('click', () => {
    modeSelect.value = 'lightning_30';
    startFanSession('lightning_30');
  });
  nextFanBtn.addEventListener('click', () => resetForNextFanInLine());
  replaySameBtn.addEventListener('click', () => startFanSession(null, true));
  downloadCardBtn.addEventListener('click', () => {
    if (lastSummary) exportPlayerCardPng(lastSummary, lastRank);
  });

  openSpectatorBtn.addEventListener('click', () => {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'spectator');
    window.open(url.toString(), 'skypulse_c9_spectator', 'width=1280,height=800');
  });

  muteBtn.addEventListener('click', () => {
    const muted = synth.toggleMute();
    muteBtn.textContent = muted ? 'AUDIO: MUTED' : 'AUDIO: SYNTH ON';
    if (!muted && lifecycle === 'PLAYING') synth.startMusicLoop();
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
      defaultModeId: modeSelect.value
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

  // Expose deterministic test/demo hook for automated verification & 1080p capture
  window.__SKYPULSE_KIOSK__ = {
    arena,
    kiosk,
    startFanSession,
    enterAttractMode,
    getLifecycle: () => lifecycle
  };

  if (params.get('autostart') === '1') {
    callsignInput.value = params.get('callsign') || 'C9-PRO';
    startFanSession(params.get('gameMode') || 'combine_75');
  }

  // Main 60-144Hz RequestAnimationFrame Loop
  let prevTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - prevTime) / 1000);
    prevTime = now;

    let countdownLabel = '';
    if (lifecycle === 'COUNTDOWN') {
      countdownSec -= dt;
      const whole = Math.ceil(countdownSec * 1.25);
      if (whole !== lastCountdownWhole && whole > 0) {
        lastCountdownWhole = whole;
        synth.playCountdownTick(false);
      }
      countdownLabel = countdownSec > 0.35 ? String(Math.max(1, Math.ceil(countdownSec))) : "SKY'S THE LIMIT!";
      if (countdownSec <= 0) {
        lifecycle = 'PLAYING';
        synth.playCountdownTick(true);
        synth.startMusicLoop();
      }
    } else if (lifecycle === 'PLAYING') {
      const events = arena.step(dt);
      if (events.length > 0) {
        synth.handleArenaEvents(events);
        const doneEv = events.find((e) => e.type === 'match_complete');
        if (doneEv) {
          handleMatchCompleted(arena.getSummary());
        }
      }
      // Stream 15Hz live telemetry to 2nd-Monitor Booth Spectator TV over zero-Wi-Fi BroadcastChannel
      if (now - lastBroadcastMs >= 66) {
        lastBroadcastMs = now;
        kiosk.broadcastLiveTelemetry(arena.getLiveSnapshot());
      }
    } else if (lifecycle === 'ATTRACT') {
      const events = arena.step(dt);
      if (events.some((e) => e.type === 'match_complete')) {
        arena.reset();
      }
    } else if (lifecycle === 'RESULTS') {
      idleResetRemaining -= dt;
      const autoResetEl = document.getElementById('auto-reset-timer');
      if (autoResetEl) {
        autoResetEl.textContent = `Auto-resetting kiosk for next fan in ${Math.max(1, Math.ceil(idleResetRemaining))}s`;
      }
      if (idleResetRemaining <= 0) {
        enterAttractMode();
      }
    }

    renderer.renderArena(arena, { countdownLabel });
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

function populateResultsOverlay(summary, recorded) {
  document.getElementById('res-callsign').textContent = summary.callsign;
  const tierEl = document.getElementById('res-tier');
  tierEl.textContent = `${summary.tier.label} · ${summary.skyRating} SR`;
  tierEl.style.color = summary.tier.accent;

  const rankBadge = document.getElementById('res-rank-badge');
  if (recorded.isNewBoothRecord) {
    rankBadge.textContent = 'NEW #1 BOOTH CHAMPIONSHIP RECORD!';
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
  document.getElementById('res-tpm').textContent = `${summary.targetsPerMin}/min`;
  document.getElementById('res-coach').textContent = summary.coachCallout;

  const delta = summary.proComparison.reactionDeltaMs;
  document.getElementById('res-pro-bench').textContent = delta <= 0
    ? `${Math.abs(delta)} ms faster than Tier-1 Pro Combine baseline (${summary.proComparison.proBaselineReactionMs} ms)!`
    : `+${delta} ms vs Tier-1 Pro Combine baseline (${summary.proComparison.proBaselineReactionMs} ms) · Bullseyes: ${summary.bullseyePct}%`;

  const radarCanvas = document.getElementById('skill-radar-canvas');
  renderSkillRadarChart(radarCanvas, summary.radar);
}

/**
 * Dual-Monitor Big-Screen Spectator TV Mode (`?mode=spectator`)
 * Designed for overhead 55"-75" Cloud9 convention booth displays with zero Wi-Fi!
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
              <div class="spec-phase-name" id="spec-live-phase">75s Booth Combine Gauntlet</div>
            </div>
            <div class="spec-big-score" id="spec-live-score">0</div>
          </div>
          <canvas id="spec-mini-arena" width="640" height="360"></canvas>
          <div class="spec-live-metrics">
            <div><span>COMBO</span><strong id="spec-live-combo">0x</strong></div>
            <div><span>MULTIPLIER</span><strong id="spec-live-mult">1.00x</strong></div>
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
      document.getElementById('spec-live-mult').textContent = `${s.multiplier.toFixed(2)}x`;
      document.getElementById('spec-live-acc').textContent = `${s.accuracyPct}%`;
      document.getElementById('spec-live-time').textContent = `${s.remainingSec.toFixed(1)}s`;
      drawMiniRadar(s);
    } else if (msg.type === 'LEADERBOARD_UPDATED') {
      document.getElementById('spec-live-status').textContent = `MATCH COMPLETE · ${msg.latestEntry.callsign} SCORED ${msg.latestEntry.score.toLocaleString()}`;
      refreshBoard(msg.latestEntry?.id);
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

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
