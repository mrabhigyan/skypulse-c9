/**
 * SkyPulse C9 — 60-FPS Vector Arena Renderer, 5-Axis Skill Radar & PNG Player Card Exporter
 *
 * 100% original procedural vector artwork (zero external images or Riot IP).
 * Designed for high readability including shape-coded targets for color-vision accessibility.
 */

import { ARENA_WIDTH, ARENA_HEIGHT } from '../engine/arena.js';

export class SkyPulseRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.gridOffset = 0;
  }

  renderArena(arena, uiState = {}) {
    const ctx = this.ctx;
    const w = ARENA_WIDTH;
    const h = ARENA_HEIGHT;

    this.gridOffset = (this.gridOffset + 0.45) % 48;

    ctx.save();

    // Screen shake transform on clutch impacts
    if (arena.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * arena.screenShake * 1.3;
      const sy = (Math.random() - 0.5) * arena.screenShake * 1.3;
      ctx.translate(sx, sy);
    }

    // 1. Deep Stratosphere Background Gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#040917');
    bg.addColorStop(0.55, '#07142B');
    bg.addColorStop(1, '#040B1A');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Sky-Surge Overdrive ambient border glow
    if (arena.skySurgeRemainingSec > 0) {
      const surgeGrad = ctx.createRadialGradient(w / 2, h / 2, h * 0.22, w / 2, h / 2, w * 0.62);
      surgeGrad.addColorStop(0, 'rgba(0, 174, 239, 0)');
      surgeGrad.addColorStop(1, 'rgba(0, 174, 239, 0.20)');
      ctx.fillStyle = surgeGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Animated Perspective Cyber-Grid
    ctx.strokeStyle = 'rgba(0, 174, 239, 0.085)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (this.gridOffset % 64); x < w; x += 64) {
      ctx.moveTo(x, 84);
      ctx.lineTo(x, h);
    }
    for (let y = 84 + (this.gridOffset % 48); y < h; y += 48) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Subtle center Cloud9-sky tactical horizon emblem (geometric rings)
    ctx.save();
    ctx.translate(w / 2, h / 2 + 12);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1.5;
    for (const r of [95, 185, 275]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // 3. Render EMP Shockwaves (Telegraph & Expanding Ring)
    for (const sw of arena.shockwaves) {
      this.#drawShockwave(ctx, sw);
    }

    // 4. Render Dash Afterimage Trails
    for (const tr of arena.cursor.dashTrail) {
      const alpha = Math.max(0, tr.ttl / 0.36);
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.85})`;
      ctx.lineWidth = 7 * alpha;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tr.x1, tr.y1);
      ctx.lineTo(tr.x2, tr.y2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Render Targets + Active Tracking Laser Tethers
    for (const target of arena.targets) {
      if (target.kind === 'strafe_shield' && target.isTrackingLocked) {
        this.#drawTrackingBeam(ctx, arena.cursor, target);
      }
      this.#drawTarget(ctx, target);
    }

    // 6. Render Particles
    for (const p of arena.particles) {
      const alpha = Math.max(0, Math.min(1, p.ttl * 2.2));
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 7. Render Floating Score Popups
    ctx.font = '700 17px "JetBrains Mono", "Segoe UI", monospace';
    ctx.textAlign = 'center';
    for (const ft of arena.floatingTexts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.ttl / 0.85));
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // 8. Top In-Canvas Esports Broadcast HUD Bar
    this.#drawTopHud(ctx, arena, uiState);

    // 9. Stratos Boss Health Bar when active
    const boss = arena.targets.find((t) => t.kind === 'stratos_boss');
    if (boss) {
      this.#drawBossBar(ctx, boss);
    }

    // 10. Precision Tactical Crosshair
    this.#drawReticle(ctx, arena.cursor, arena.skySurgeRemainingSec > 0);

    ctx.restore();
  }

  #drawTopHud(ctx, arena, uiState) {
    const phase = arena.getCurrentPhase();
    ctx.fillStyle = 'rgba(4, 10, 24, 0.84)';
    ctx.fillRect(0, 0, ARENA_WIDTH, 78);
    ctx.strokeStyle = 'rgba(0, 174, 239, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 78);
    ctx.lineTo(ARENA_WIDTH, 78);
    ctx.stroke();

    // Left: Player Callsign & Score
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(
      arena.attractMode ? 'KIOSK ATTRACT DEMO · AI BOT' : `PLAYER: ${arena.callsign} · SEED ${arena.seed}`,
      24,
      24
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(arena.score.toLocaleString(), 24, 58);

    // Combo & Multiplier Pill
    const multText = `${arena.multiplier.toFixed(2)}x`;
    ctx.fillStyle = arena.skySurgeRemainingSec > 0 ? '#FF318C' : '#00AEEF';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText(`COMBO ${arena.combo}  [${multText}]`, 185, 55);

    // Center: Phase Banner & Countdown Clock
    ctx.textAlign = 'center';
    ctx.fillStyle = phase.accent;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText(phase.title, ARENA_WIDTH / 2, 24);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 12px "Segoe UI", sans-serif';
    ctx.fillText(phase.subtitle, ARENA_WIDTH / 2, 44);

    // Progress bar inside HUD
    const pct = 1 - (arena.remainingSec / arena.mode.durationSec);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.fillRect(ARENA_WIDTH / 2 - 190, 56, 380, 7);
    ctx.fillStyle = phase.accent;
    ctx.fillRect(ARENA_WIDTH / 2 - 190, 56, 380 * Math.max(0, Math.min(1, pct)), 7);

    // Right: Remaining Seconds + Live Accuracy + Dash Status
    ctx.textAlign = 'right';
    const acc = arena.stats.shotsFired > 0
      ? Math.round((arena.stats.shotsHit / arena.stats.shotsFired) * 100)
      : 100;
    const dashReady = arena.cursor.dashCooldownSec <= 0.02;
    ctx.fillStyle = dashReady ? '#38BDF8' : '#64748B';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(
      `ACC ${acc}% · DASH ${dashReady ? 'READY [RMB/SPACE]' : `${arena.cursor.dashCooldownSec.toFixed(1)}s`}`,
      ARENA_WIDTH - 24,
      24
    );

    ctx.fillStyle = arena.remainingSec <= 10 ? '#FF318C' : '#F8FAFC';
    ctx.font = '800 30px "JetBrains Mono", monospace';
    ctx.fillText(`${arena.remainingSec.toFixed(1)}s`, ARENA_WIDTH - 24, 58);

    if (uiState.countdownLabel) {
      ctx.fillStyle = 'rgba(4, 9, 23, 0.68)';
      ctx.fillRect(0, 78, ARENA_WIDTH, ARENA_HEIGHT - 78);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#00AEEF';
      ctx.font = '900 84px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(uiState.countdownLabel, ARENA_WIDTH / 2, ARENA_HEIGHT / 2 + 18);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.fillText('LEFT-CLICK: SHOOT / TRACK BEAM   ·   RIGHT-CLICK OR SPACE: SKY-DASH', ARENA_WIDTH / 2, ARENA_HEIGHT / 2 + 68);
    }
  }

  #drawBossBar(ctx, boss) {
    const bw = 420;
    const bx = (ARENA_WIDTH - bw) / 2;
    const by = 92;
    const ratio = Math.max(0, boss.hp / boss.maxHp);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(bx, by, bw, 22);
    ctx.fillStyle = '#FF318C';
    ctx.fillRect(bx + 2, by + 2, (bw - 4) * ratio, 18);
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, bw, 22);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText('OVERTIME BOSS · STRATOS NEXUS CORE', ARENA_WIDTH / 2, by + 15);
  }

  #drawShockwave(ctx, sw) {
    ctx.save();
    if (sw.telegraphSec > 0) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#F59E0B';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('EMP PULSE', sw.x, sw.y + 4);
    } else {
      const alpha = Math.max(0.18, 1 - sw.radius / sw.maxRadius);
      ctx.strokeStyle = `rgba(245, 158, 11, ${alpha})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  #drawTrackingBeam(ctx, cursor, target) {
    ctx.save();
    const grad = ctx.createLinearGradient(cursor.x, cursor.y, target.x, target.y);
    grad.addColorStop(0, 'rgba(0, 174, 239, 0.92)');
    grad.addColorStop(1, 'rgba(168, 85, 247, 0.95)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cursor.x, cursor.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.restore();
  }

  #drawTarget(ctx, t) {
    ctx.save();
    ctx.translate(t.x, t.y);
    const lifeRatio = Math.max(0, 1 - t.ageSec / t.ttlSec);

    if (t.kind === 'decoy_hazard') {
      // Shape-coded crimson octagon + bold X hazard icon
      ctx.fillStyle = 'rgba(239, 68, 68, 0.20)';
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 2.6;
      this.#polygon(ctx, 8, t.radius);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FCA5A5';
      ctx.lineWidth = 3;
      const r = t.radius * 0.42;
      ctx.beginPath();
      ctx.moveTo(-r, -r);
      ctx.lineTo(r, r);
      ctx.moveTo(r, -r);
      ctx.lineTo(-r, r);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (t.kind === 'glitch_node') {
      // Rotating diamond bug target (JetBrains 0-Day Glitch squash)
      ctx.rotate(t.ageSec * 2.8);
      ctx.fillStyle = 'rgba(255, 49, 140, 0.24)';
      ctx.strokeStyle = t.color;
      ctx.lineWidth = 2.8;
      this.#polygon(ctx, 4, t.radius * 1.08);
      ctx.fill();
      ctx.stroke();

      ctx.rotate(-t.ageSec * 2.8);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BUG', 0, 3.5);
      ctx.restore();
      return;
    }

    if (t.kind === 'strafe_shield') {
      // Hexagon armored drone + HP ring
      ctx.fillStyle = t.isTrackingLocked ? 'rgba(56, 189, 248, 0.34)' : 'rgba(56, 189, 248, 0.16)';
      ctx.strokeStyle = t.isTrackingLocked ? '#FACC15' : '#38BDF8';
      ctx.lineWidth = 3;
      this.#polygon(ctx, 6, t.radius);
      ctx.fill();
      ctx.stroke();

      // Remaining shield HP arc
      const hpPct = Math.max(0, t.hp / t.maxHp);
      ctx.strokeStyle = '#A855F7';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpPct);
      ctx.stroke();

      // Bullseye core
      ctx.fillStyle = '#E0F7FF';
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (t.kind === 'stratos_boss') {
      ctx.fillStyle = 'rgba(0, 174, 239, 0.22)';
      ctx.strokeStyle = '#00AEEF';
      ctx.lineWidth = 4;
      this.#polygon(ctx, 6, t.radius);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FF318C';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.65, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // Standard `sky_orb` & `micro_flick`
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, t.radius);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.38, t.color);
    grad.addColorStop(1, 'rgba(0, 174, 239, 0.14)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
    ctx.fill();

    // TTL outer countdown arc
    ctx.strokeStyle = t.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, t.radius + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lifeRatio);
    ctx.stroke();

    // Inner 2x Bullseye ring
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, t.radius * 0.38, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  #drawReticle(ctx, cursor, surgeActive) {
    ctx.save();
    ctx.translate(cursor.x, cursor.y);

    if (cursor.dashActiveSec > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.stroke();
    }

    const ringColor = surgeActive ? '#FF318C' : '#00AEEF';
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();

    // Crosshair ticks
    ctx.beginPath();
    ctx.moveTo(-21, 0); ctx.lineTo(-8, 0);
    ctx.moveTo(8, 0); ctx.lineTo(21, 0);
    ctx.moveTo(0, -21); ctx.lineTo(0, -8);
    ctx.moveTo(0, 8); ctx.lineTo(0, 21);
    ctx.stroke();

    // Center precision dot
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  #polygon(ctx, sides, radius) {
    ctx.beginPath();
    for (let i = 0; i < sides; i += 1) {
      const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
      const px = Math.cos(a) * radius;
      const py = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}

/**
 * Draws the 5-Axis Esports Biomechanics Skill Radar comparing Fan vs Pro Combine Baseline.
 */
export function renderSkillRadarChart(canvas, radar) {
  if (!canvas || !radar) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2 + 6;
  const maxR = Math.min(w, h) * 0.285;

  ctx.clearRect(0, 0, w, h);

  const axes = [
    { label: 'FLICK', value: radar.flickSpeed || 50, pro: 88 },
    { label: 'PRECISION', value: radar.precision || 50, pro: 86 },
    { label: 'TRACKING', value: radar.strafeTrack || 50, pro: 82 },
    { label: 'EMP DODGE', value: radar.utilityDodge || 50, pro: 90 },
    { label: 'CLUTCH', value: radar.clutchComposure || 50, pro: 84 }
  ];

  // Concentric pentagon rings
  for (const level of [0.25, 0.5, 0.75, 1.0]) {
    ctx.beginPath();
    axes.forEach((_, idx) => {
      const a = (Math.PI * 2 * idx) / axes.length - Math.PI / 2;
      const x = cx + Math.cos(a) * maxR * level;
      const y = cy + Math.sin(a) * maxR * level;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Pro Combine reference polygon (dashed gold)
  ctx.save();
  ctx.beginPath();
  axes.forEach((ax, idx) => {
    const a = (Math.PI * 2 * idx) / axes.length - Math.PI / 2;
    const r = maxR * (ax.pro / 100);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  // Player telemetry polygon (Cloud9 Sky Blue)
  ctx.beginPath();
  axes.forEach((ax, idx) => {
    const a = (Math.PI * 2 * idx) / axes.length - Math.PI / 2;
    const r = maxR * (Math.max(10, Math.min(100, ax.value)) / 100);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(0, 174, 239, 0.30)';
  ctx.strokeStyle = '#00AEEF';
  ctx.lineWidth = 2.4;
  ctx.fill();
  ctx.stroke();

  // Axis labels
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  axes.forEach((ax, idx) => {
    const a = (Math.PI * 2 * idx) / axes.length - Math.PI / 2;
    const lx = cx + Math.cos(a) * (maxR + 25);
    const ly = cy + Math.sin(a) * (maxR + 22);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillText(`${ax.label} ${ax.value}`, lx, ly);
  });
}

/**
 * Generates an offline-downloadable 1200x630 Booth Combine Player Card PNG.
 */
export function exportPlayerCardPng(summary, rank) {
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 1200, 630);
  bg.addColorStop(0, '#040917');
  bg.addColorStop(0.55, '#081A38');
  bg.addColorStop(1, '#050D1F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 630);

  ctx.strokeStyle = '#00AEEF';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 1152, 582);

  ctx.fillStyle = '#00AEEF';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('SKYPULSE C9 · EVENT BOOTH ESPORTS COMBINE SCORECARD', 64, 82);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 58px "Segoe UI", sans-serif';
  ctx.fillText(summary.callsign, 64, 158);

  ctx.fillStyle = summary.tier.accent;
  ctx.font = '800 26px "JetBrains Mono", monospace';
  ctx.fillText(`${summary.tier.label}  ·  ${summary.skyRating} SR${rank ? `  ·  BOOTH RANK #${rank}` : ''}`, 64, 204);

  const metrics = [
    ['FINAL SCORE', summary.score.toLocaleString()],
    ['MEDIAN REACTION', `${summary.medianReactionMs} ms`],
    ['FLICK ACCURACY', `${summary.accuracyPct}%`],
    ['STRAFE TRACKING', `${summary.trackingPct}%`],
    ['PEAK COMBO', `${summary.peakCombo}x`],
    ['TOURNAMENT SEED', summary.seed]
  ];

  metrics.forEach(([label, val], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 64 + col * 365;
    const y = 265 + row * 125;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(x, y, 335, 96);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, 335, 96);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(label, x + 20, y + 32);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 30px "JetBrains Mono", monospace';
    ctx.fillText(String(val), x + 20, y + 74);
  });

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 14px "Segoe UI", sans-serif';
  ctx.fillText(
    'Independent Cloud9 x JetBrains Hackathon entry by Abhigyan Singh (Indratos). Not officially endorsed by Cloud9 or JetBrains.',
    64,
    576
  );

  const link = document.createElement('a');
  link.download = `skypulse-c9-${summary.callsign.toLowerCase()}-${summary.score}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
