/**
 * SkyPulse C9 — 60-FPS Vector Arena Renderer (v3 Pro Championship Edition)
 *
 * Renders:
 * - Live #1 Golden Ghost Cursor & Split Delta
 * - 1 -> 2 -> 3 Tethered Flick Chain Constellations
 * - Threat Sniper Tightening Laser Sightlines & Zap Traces
 * - Winged Counter-Strafe `evasive_juker` Drones & Emerald `splitter_core` Shards
 * - Armored Stratos Boss Glitch-Shield Tethers & Shattered 2.2x Gold Core
 * - 3-Bar Aegis Shield HUD, Live Heat I-V Meter, Sky-Nova Bullet-Time Vignette & Dynamic Recoil Crosshair
 */

import { ARENA_WIDTH, ARENA_HEIGHT } from '../engine/arena.js';
import { buildCardShareUrl, drawQrToCanvas } from './qrcode.js';

const PALETTES = Object.freeze({
  standard: {
    primary: '#00AEEF',
    secondary: '#38BDF8',
    overdrive: '#FF318C',
    sniper: '#C084FC',
    splitter: '#34D399',
    gold: '#FACC15',
    decoy: '#EF4444',
    decoyFill: 'rgba(239, 68, 68, 0.22)',
    ahead: '#34D399',
    behind: '#FB7185'
  },
  cvd: {
    primary: '#56B4E9',
    secondary: '#0072B2',
    overdrive: '#CC79A7',
    sniper: '#E69F00',
    splitter: '#009E73',
    gold: '#F0E442',
    decoy: '#D55E00',
    decoyFill: 'rgba(213, 94, 0, 0.28)',
    ahead: '#56B4E9',
    behind: '#E69F00'
  }
});

export class SkyPulseRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.gridOffset = 0;
    this.cvdMode = false;
  }

  setCvdMode(enabled) {
    this.cvdMode = Boolean(enabled);
  }

  renderArena(arena, uiState = {}) {
    const ctx = this.ctx;
    const w = ARENA_WIDTH;
    const h = ARENA_HEIGHT;
    const pal = this.cvdMode ? PALETTES.cvd : PALETTES.standard;

    const gridStep = arena.bulletTimeRemainingSec > 0 ? 0.18 : (0.42 + (arena.heatLevel - 1) * 0.15);
    this.gridOffset = (this.gridOffset + gridStep) % 48;

    ctx.save();

    if (arena.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * arena.screenShake * 1.35;
      const sy = (Math.random() - 0.5) * arena.screenShake * 1.35;
      ctx.translate(sx, sy);
    }

    // 1. Deep Stratosphere Background Gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#040917');
    bg.addColorStop(0.55, arena.heatLevel >= 4 ? '#0B1533' : '#07142B');
    bg.addColorStop(1, '#040B1A');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Chronos Bullet-Time or Sky-Surge ambient vignette
    if (arena.bulletTimeRemainingSec > 0) {
      const btGrad = ctx.createRadialGradient(w / 2, h / 2, h * 0.18, w / 2, h / 2, w * 0.65);
      btGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      btGrad.addColorStop(1, 'rgba(250, 204, 21, 0.20)');
      ctx.fillStyle = btGrad;
      ctx.fillRect(0, 0, w, h);
    } else if (arena.skySurgeRemainingSec > 0 || arena.heatLevel >= 5) {
      const surgeGrad = ctx.createRadialGradient(w / 2, h / 2, h * 0.22, w / 2, h / 2, w * 0.62);
      surgeGrad.addColorStop(0, 'rgba(0, 174, 239, 0)');
      surgeGrad.addColorStop(1, arena.heatLevel >= 5 ? 'rgba(255, 49, 140, 0.18)' : 'rgba(0, 174, 239, 0.22)');
      ctx.fillStyle = surgeGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // 2. Animated Perspective Cyber-Grid
    ctx.strokeStyle = arena.heatLevel >= 4 ? 'rgba(255, 49, 140, 0.09)' : 'rgba(0, 174, 239, 0.085)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = (this.gridOffset % 64); x < w; x += 64) {
      ctx.moveTo(x, 82);
      ctx.lineTo(x, h);
    }
    for (let y = 82 + (this.gridOffset % 48); y < h; y += 48) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Subtle center tactical horizon rings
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

    // 3. Render EMP Shockwaves
    for (const sw of arena.shockwaves) {
      this.#drawShockwave(ctx, sw, pal);
    }

    // 4. Render Impact Shock-Rings
    for (const ring of arena.impactRings || []) {
      const alpha = Math.max(0, ring.ttl / 0.30);
      ctx.save();
      ctx.strokeStyle = ring.color;
      ctx.globalAlpha = alpha * 0.74;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Render Dash Afterimage Trails & Sniper Discharge Beams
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

    for (const sb of arena.sniperBeams || []) {
      const alpha = Math.max(0, sb.ttl / 0.32);
      ctx.save();
      ctx.strokeStyle = sb.dodged ? `rgba(56, 189, 248, ${alpha})` : `rgba(239, 68, 68, ${alpha})`;
      ctx.lineWidth = 5 * alpha;
      ctx.beginPath();
      ctx.moveTo(sb.x1, sb.y1);
      ctx.lineTo(sb.x2, sb.y2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Render Tether Connectors: (a) 1->2->3 Flick Chains, (b) Boss Glitch Shield Tethers, (c) Sniper Sightlines
    this.#drawTetherSystems(ctx, arena, pal);

    // 7. Render Targets (drawn BEFORE cover walls so occluded targets sit behind barriers)
    for (const target of arena.targets) {
      if (target.kind === 'strafe_shield' && target.isTrackingLocked && !target.isOccluded) {
        this.#drawTrackingBeam(ctx, arena.cursor, target, pal);
      }
      this.#drawTarget(ctx, target, pal);
    }

    // 8. Render Tactical Cover Walls ON TOP of occluded targets
    for (const wall of arena.coverWalls || []) {
      this.#drawCoverWall(ctx, wall, pal);
    }

    // 9. Render Live #1 Champion Ghost Reticle
    const ghostCmp = !arena.attractMode ? arena.getLiveGhostComparison() : null;
    if (ghostCmp) {
      this.#drawGhostReticle(ctx, ghostCmp, pal);
    }

    // 10. Render Particles
    for (const p of arena.particles) {
      const alpha = Math.max(0, Math.min(1, p.ttl * 2.2));
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 11. Render Floating Score Popups
    ctx.font = '700 17px "JetBrains Mono", "Segoe UI", monospace';
    ctx.textAlign = 'center';
    for (const ft of arena.floatingTexts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.ttl / 0.85));
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // Screen Flashes (Sky-Nova / Aegis Damage)
    if (arena.hitFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(56, 189, 248, ${arena.hitFlashAlpha * 0.32})`;
      ctx.fillRect(0, 80, w, h - 80);
    }
    if (arena.damageFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(239, 68, 68, ${arena.damageFlashAlpha * 0.32})`;
      ctx.fillRect(0, 80, w, h - 80);
    }

    // 12. Top Broadcast HUD + Bottom Tactical Combat Strip (Aegis, Heat Lv.1-5, Sky-Nova Bar)
    this.#drawTopHud(ctx, arena, uiState, ghostCmp, pal);
    this.#drawBottomCombatBar(ctx, arena, pal);

    // 13. Stratos Boss Health & Shield Bar when active
    const boss = arena.targets.find((t) => t.kind === 'stratos_boss');
    if (boss) {
      this.#drawBossBar(ctx, boss, pal);
    }

    // 14. Dynamic Recoil-Aware Tactical Crosshair
    this.#drawReticle(ctx, arena.cursor, arena.skySurgeRemainingSec > 0 || arena.bulletTimeRemainingSec > 0, pal);

    ctx.restore();
  }

  #drawTetherSystems(ctx, arena, pal) {
    // A) 1 -> 2 -> 3 Flick Chain Constellation Lines
    const chainGroups = new Map();
    for (const t of arena.targets) {
      if (t.kind === 'chain_relay') {
        if (!chainGroups.has(t.chainGroupId)) chainGroups.set(t.chainGroupId, []);
        chainGroups.get(t.chainGroupId).push(t);
      }
    }
    for (const nodes of chainGroups.values()) {
      nodes.sort((a, b) => a.chainOrder - b.chainOrder);
      if (nodes.length >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.setLineDash([7, 5]);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        nodes.forEach((n, idx) => {
          if (idx === 0) ctx.moveTo(n.x, n.y);
          else ctx.lineTo(n.x, n.y);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // B) Armored Stratos Boss Shield Tethers from Orbiting 0-Day Glitch Nodes
    const boss = arena.targets.find((t) => t.kind === 'stratos_boss');
    if (boss && boss.bossShielded) {
      const orbiters = arena.targets.filter((t) => t.kind === 'glitch_node' && t.orbitCenter?.id === boss.id);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 49, 140, 0.55)';
      ctx.lineWidth = 2.4;
      for (const g of orbiters) {
        ctx.beginPath();
        ctx.moveTo(g.x, g.y);
        ctx.lineTo(boss.x, boss.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // C) Threat Sniper Tightening Laser Sightline to Player Cursor!
    for (const sn of arena.targets) {
      if (sn.kind === 'threat_sniper' && !sn.isOccluded) {
        const prog = sn.lockProgress || 0;
        const critical = prog >= 0.68;
        ctx.save();
        ctx.strokeStyle = critical
          ? `rgba(239, 68, 68, ${0.45 + prog * 0.5})`
          : `rgba(192, 132, 252, ${0.30 + prog * 0.45})`;
        ctx.lineWidth = critical ? 2.8 : 1.7;
        if (!critical) ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(sn.x, sn.y);
        ctx.lineTo(arena.cursor.x, arena.cursor.y);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  #drawBottomCombatBar(ctx, arena, pal) {
    const y = ARENA_HEIGHT - 34;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 10, 24, 0.84)';
    ctx.fillRect(0, y, ARENA_WIDTH, 34);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(ARENA_WIDTH, y);
    ctx.stroke();

    // Left: 3-Bar Aegis Shield Integrity + Flawless / Sudden Death Indicator
    ctx.textAlign = 'left';
    ctx.font = '700 11.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('AEGIS SHIELD:', 24, y + 21);

    for (let i = 0; i < arena.maxAegisCharges; i += 1) {
      const filled = i < arena.aegisCharges;
      ctx.fillStyle = filled
        ? (arena.difficulty.suddenDeath ? pal.overdrive : pal.ahead)
        : 'rgba(148, 163, 184, 0.18)';
      ctx.fillRect(126 + i * 28, y + 10, 22, 13);
      ctx.strokeStyle = filled ? '#FFFFFF' : 'rgba(148, 163, 184, 0.35)';
      ctx.strokeRect(126 + i * 28, y + 10, 22, 13);
    }

    const aegisStatus = arena.aegisRebootSec > 0
      ? `REBOOTING ${arena.aegisRebootSec.toFixed(1)}s`
      : (arena.difficulty.suddenDeath
        ? 'SUDDEN DEATH ACTIVE'
        : (!arena.aegisEverDamaged ? '+15% FLAWLESS BONUS' : 'ACTIVE'));
    ctx.fillStyle = arena.aegisRebootSec > 0 ? '#F59E0B' : (arena.difficulty.suddenDeath ? pal.overdrive : '#7DD3FC');
    ctx.fillText(aegisStatus, 218, y + 21);

    // Center: Live Adaptive HEAT Director (`HEAT I` .. `HEAT V · SKY INFERNO`)
    const heatX = ARENA_WIDTH / 2 - 155;
    ctx.fillStyle = arena.heatLevel >= 4 ? pal.overdrive : pal.primary;
    ctx.fillText(arena.getHeatLabel(), heatX, y + 21);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.fillRect(heatX + 165, y + 11, 140, 11);
    ctx.fillStyle = arena.heatLevel >= 5 ? pal.gold : (arena.heatLevel >= 3 ? pal.overdrive : pal.primary);
    ctx.fillRect(heatX + 165, y + 11, 140 * (arena.heatMeter / 100), 11);

    // Right: Chargeable SKY-NOVA Bullet-Time Ultimate Meter (`[E / Q / MMB]`)
    const novaReady = arena.novaCharge >= 100;
    const novaX = ARENA_WIDTH - 340;
    ctx.fillStyle = novaReady ? pal.gold : '#CBD5E1';
    ctx.fillText(
      arena.bulletTimeRemainingSec > 0
        ? `BULLET-TIME ${arena.bulletTimeRemainingSec.toFixed(1)}s`
        : (novaReady ? '★ SKY-NOVA READY [PRESS E]' : `SKY-NOVA [E]: ${Math.floor(arena.novaCharge)}%`),
      novaX,
      y + 21
    );

    ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.fillRect(ARENA_WIDTH - 134, y + 11, 110, 11);
    ctx.fillStyle = novaReady ? pal.gold : pal.secondary;
    ctx.fillRect(ARENA_WIDTH - 134, y + 11, 110 * (Math.min(100, arena.novaCharge) / 100), 11);
    ctx.restore();
  }

  #drawCoverWall(ctx, wall, pal) {
    ctx.save();
    ctx.fillStyle = 'rgba(8, 22, 48, 0.94)';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let sy = wall.y + 16; sy < wall.y + wall.h; sy += 24) {
      ctx.moveTo(wall.x + 4, sy);
      ctx.lineTo(wall.x + wall.w - 4, Math.min(wall.y + wall.h - 4, sy + 18));
    }
    ctx.stroke();

    ctx.strokeStyle = pal.primary;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);

    ctx.fillStyle = pal.secondary;
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(wall.label, wall.x + wall.w / 2, wall.y + wall.h / 2 + 3);
    ctx.restore();
  }

  #drawGhostReticle(ctx, ghost, pal) {
    ctx.save();
    ctx.translate(ghost.x, ghost.y);
    ctx.globalAlpha = 0.62;

    ctx.strokeStyle = pal.gold;
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, ghost.flag === 3 ? 20 : 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = pal.gold;
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`GHOST: ${ghost.callsign}`, 16, -10);
    ctx.restore();
  }

  #drawTopHud(ctx, arena, uiState, ghostCmp, pal) {
    const phase = arena.getCurrentPhase();
    ctx.fillStyle = 'rgba(4, 10, 24, 0.86)';
    ctx.fillRect(0, 0, ARENA_WIDTH, 80);
    ctx.strokeStyle = 'rgba(0, 174, 239, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 80);
    ctx.lineTo(ARENA_WIDTH, 80);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '600 11.5px "JetBrains Mono", monospace';
    const headerLabel = arena.attractMode
      ? 'KIOSK ATTRACT DEMO · AI BOT'
      : (uiState.duelLabel
        ? `${uiState.duelLabel} · ${arena.callsign} · ${arena.difficulty.shortTag}`
        : `${arena.callsign} · ${arena.difficulty.shortTag} · ${arena.mode.shortTag}`);
    ctx.fillText(headerLabel, 24, 23);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 30px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(arena.score.toLocaleString(), 24, 58);

    const multText = `${arena.multiplier.toFixed(2)}x`;
    ctx.fillStyle = arena.skySurgeRemainingSec > 0 ? pal.overdrive : pal.primary;
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText(`COMBO ${arena.combo} [${multText}]`, 185, 44);

    if (ghostCmp) {
      const ahead = ghostCmp.deltaScore >= 0;
      const sign = ahead ? '+' : '';
      const arrow = ahead ? '▲' : '▼';
      ctx.fillStyle = ahead ? pal.ahead : pal.behind;
      ctx.font = '700 11.5px "JetBrains Mono", monospace';
      ctx.fillText(
        `VS ${ghostCmp.callsign}: ${sign}${ghostCmp.deltaScore.toLocaleString()} ${arrow}`,
        185,
        64
      );
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = phase.accent;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText(phase.title, ARENA_WIDTH / 2, 23);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 11.5px "Segoe UI", sans-serif';
    ctx.fillText(phase.subtitle, ARENA_WIDTH / 2, 43);

    const pct = 1 - (arena.remainingSec / arena.mode.durationSec);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.fillRect(ARENA_WIDTH / 2 - 190, 56, 380, 7);
    ctx.fillStyle = phase.accent;
    ctx.fillRect(ARENA_WIDTH / 2 - 190, 56, 380 * Math.max(0, Math.min(1, pct)), 7);

    ctx.textAlign = 'right';
    const acc = arena.stats.shotsFired > 0
      ? Math.round((arena.stats.shotsHit / arena.stats.shotsFired) * 100)
      : 100;
    const dashReady = arena.cursor.dashCooldownSec <= 0.02;
    ctx.fillStyle = dashReady ? pal.secondary : '#64748B';
    ctx.font = '600 11.5px "JetBrains Mono", monospace';
    ctx.fillText(
      `ACC ${acc}% · DASH ${dashReady ? 'READY [RMB/SPACE]' : `${arena.cursor.dashCooldownSec.toFixed(1)}s`}`,
      ARENA_WIDTH - 24,
      23
    );

    ctx.fillStyle = arena.remainingSec <= 10 ? pal.overdrive : '#F8FAFC';
    ctx.font = '800 30px "JetBrains Mono", monospace';
    ctx.fillText(`${arena.remainingSec.toFixed(1)}s`, ARENA_WIDTH - 24, 58);

    if (uiState.countdownLabel) {
      ctx.fillStyle = 'rgba(4, 9, 23, 0.74)';
      ctx.fillRect(0, 80, ARENA_WIDTH, ARENA_HEIGHT - 114);
      ctx.textAlign = 'center';
      ctx.fillStyle = pal.primary;
      ctx.font = '900 80px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(uiState.countdownLabel, ARENA_WIDTH / 2, ARENA_HEIGHT / 2 + 12);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '600 16px "JetBrains Mono", monospace';
      ctx.fillText(
        uiState.countdownSub || 'LMB: SHOOT · RMB/SPACE: SKY-DASH · [E / Q]: SKY-NOVA BULLET-TIME',
        ARENA_WIDTH / 2,
        ARENA_HEIGHT / 2 + 62
      );
    }
  }

  #drawBossBar(ctx, boss, pal) {
    const bw = 460;
    const bx = (ARENA_WIDTH - bw) / 2;
    const by = 92;
    const ratio = Math.max(0, boss.hp / boss.maxHp);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
    ctx.fillRect(bx, by, bw, 24);
    ctx.fillStyle = boss.bossShielded ? '#64748B' : pal.gold;
    ctx.fillRect(bx + 2, by + 2, (bw - 4) * ratio, 20);
    ctx.strokeStyle = boss.bossShielded ? pal.overdrive : pal.gold;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(bx, by, bw, 24);

    ctx.textAlign = 'center';
    ctx.fillStyle = boss.bossShielded ? '#F8FAFC' : '#021024';
    ctx.font = '800 11.5px "JetBrains Mono", monospace';
    const title = boss.bossShielded
      ? `${boss.label || 'STRATOS NEXUS'} · ARMOR SHIELDED (SQUASH BUGS!)`
      : `${boss.label || 'STRATOS NEXUS'} · ARMOR SHATTERED (2.2x CRIT CORE!)`;
    ctx.fillText(title, ARENA_WIDTH / 2, by + 16);
  }

  #drawShockwave(ctx, sw, pal) {
    ctx.save();
    if (sw.telegraphSec > 0) {
      ctx.strokeStyle = pal.gold;
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, 38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = pal.gold;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('EMP PULSE', sw.x, sw.y + 4);
    } else {
      const alpha = Math.max(0.2, 1 - sw.radius / sw.maxRadius);
      ctx.strokeStyle = pal.gold;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  #drawTrackingBeam(ctx, cursor, target, pal) {
    ctx.save();
    const grad = ctx.createLinearGradient(cursor.x, cursor.y, target.x, target.y);
    grad.addColorStop(0, pal.primary);
    grad.addColorStop(1, pal.overdrive);
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cursor.x, cursor.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.restore();
  }

  #drawTarget(ctx, t, pal) {
    ctx.save();
    ctx.translate(t.x, t.y);
    if (t.isOccluded) {
      ctx.globalAlpha = 0.25;
    }
    const lifeRatio = Math.max(0, 1 - t.ageSec / t.ttlSec);

    // 1. Crimson Hazard Decoy (Octagon + Bold X)
    if (t.kind === 'decoy_hazard') {
      ctx.fillStyle = pal.decoyFill;
      ctx.strokeStyle = pal.decoy;
      ctx.lineWidth = this.cvdMode ? 3.5 : 2.6;
      this.#polygon(ctx, 8, t.radius);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = this.cvdMode ? 3.8 : 3;
      const r = t.radius * 0.42;
      ctx.beginPath();
      ctx.moveTo(-r, -r); ctx.lineTo(r, r);
      ctx.moveTo(r, -r); ctx.lineTo(-r, r);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 2. Threat Sniper (Lock-On Laser Scope Reticle)
    if (t.kind === 'threat_sniper') {
      const prog = t.lockProgress || 0;
      const urgent = prog >= 0.68;
      ctx.fillStyle = urgent ? 'rgba(239, 68, 68, 0.28)' : 'rgba(192, 132, 252, 0.22)';
      ctx.strokeStyle = urgent ? pal.decoy : pal.sniper;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tightening lock-on outer ring
      ctx.strokeStyle = pal.gold;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius + 14 * (1 - prog), 0, Math.PI * 2);
      ctx.stroke();

      // Sniper scope crosshairs
      ctx.beginPath();
      ctx.moveTo(-t.radius - 5, 0); ctx.lineTo(t.radius + 5, 0);
      ctx.moveTo(0, -t.radius - 5); ctx.lineTo(0, t.radius + 5);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SNIPE', 0, 3.5);
      ctx.restore();
      return;
    }

    // 3. Evasive Juker (Winged Counter-Strafe Drone)
    if (t.kind === 'evasive_juker') {
      const heading = Math.atan2(t.vy || 0, t.vx || 1);
      ctx.rotate(heading);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.26)';
      ctx.strokeStyle = pal.secondary;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(t.radius * 1.15, 0);
      ctx.lineTo(-t.radius * 0.85, -t.radius * 0.92);
      ctx.lineTo(-t.radius * 0.38, 0);
      ctx.lineTo(-t.radius * 0.85, t.radius * 0.92);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.rotate(-heading);
      ctx.fillStyle = pal.gold;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 4. Splitter Core & Mini-Shards (Emerald Prism)
    if (t.kind === 'splitter_core' || t.kind === 'mini_shard') {
      ctx.rotate(t.ageSec * (t.kind === 'mini_shard' ? 5.5 : 2.2));
      ctx.fillStyle = 'rgba(52, 211, 153, 0.24)';
      ctx.strokeStyle = pal.splitter;
      ctx.lineWidth = 2.6;
      this.#polygon(ctx, 3, t.radius * 1.12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 5. 1 -> 2 -> 3 Tethered Flick Chain Node
    if (t.kind === 'chain_relay') {
      const unlocked = t.chainUnlocked !== false;
      ctx.fillStyle = unlocked ? 'rgba(250, 204, 21, 0.28)' : 'rgba(15, 23, 42, 0.80)';
      ctx.strokeStyle = unlocked ? pal.gold : 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = unlocked ? 3.2 : 2.0;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = unlocked ? '#FFFFFF' : '#94A3B8';
      ctx.font = '900 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(t.chainOrder || 1), 0, 5.5);
      ctx.restore();
      return;
    }

    // 6. 0-Day Glitch Diamond
    if (t.kind === 'glitch_node') {
      ctx.rotate(t.ageSec * 2.8);
      ctx.fillStyle = 'rgba(255, 49, 140, 0.24)';
      ctx.strokeStyle = this.cvdMode ? pal.gold : t.color;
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

    // 7. Armored Strafe Shield
    if (t.kind === 'strafe_shield') {
      ctx.fillStyle = t.isTrackingLocked ? 'rgba(56, 189, 248, 0.34)' : 'rgba(56, 189, 248, 0.16)';
      ctx.strokeStyle = t.isTrackingLocked ? pal.gold : pal.secondary;
      ctx.lineWidth = 3;
      this.#polygon(ctx, 6, t.radius);
      ctx.fill();
      ctx.stroke();

      const hpPct = Math.max(0, t.hp / t.maxHp);
      ctx.strokeStyle = pal.overdrive;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpPct);
      ctx.stroke();

      ctx.fillStyle = '#E0F7FF';
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 8. Multi-Stage Armored Stratos Nexus Boss
    if (t.kind === 'stratos_boss') {
      const shielded = Boolean(t.bossShielded);
      ctx.fillStyle = shielded ? 'rgba(0, 174, 239, 0.18)' : 'rgba(250, 204, 21, 0.28)';
      ctx.strokeStyle = shielded ? pal.primary : pal.gold;
      ctx.lineWidth = shielded ? 4 : 4.5;
      this.#polygon(ctx, 6, t.radius);
      ctx.fill();
      ctx.stroke();

      if (shielded) {
        // Outer rotating hex barrier ring
        ctx.rotate(-t.ageSec * 1.4);
        ctx.strokeStyle = pal.overdrive;
        ctx.setLineDash([10, 6]);
        ctx.lineWidth = 2.6;
        this.#polygon(ctx, 6, t.radius + 11);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.rotate(t.ageSec * 1.4);
      }

      ctx.fillStyle = shielded ? '#94A3B8' : pal.gold;
      ctx.beginPath();
      ctx.arc(0, 0, t.radius * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 9. Standard `sky_orb` & `micro_flick`
    const orbColor = this.cvdMode ? pal.primary : t.color;
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, t.radius);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(0.38, orbColor);
    grad.addColorStop(1, 'rgba(0, 174, 239, 0.14)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = orbColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, t.radius + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lifeRatio);
    ctx.stroke();

    ctx.strokeStyle = pal.gold;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.arc(0, 0, t.radius * 0.38, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  #drawReticle(ctx, cursor, surgeActive, pal) {
    ctx.save();
    ctx.translate(cursor.x, cursor.y);

    if (cursor.dashActiveSec > 0) {
      ctx.strokeStyle = pal.secondary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.stroke();
    }

    const bloom = cursor.recoilBloom || 0;
    const ringColor = surgeActive ? pal.overdrive : pal.primary;
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.arc(0, 0, 13 + bloom * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    const inner = 7 + bloom * 0.45;
    const outer = 20 + bloom * 0.65;
    ctx.beginPath();
    ctx.moveTo(-outer, 0); ctx.lineTo(-inner, 0);
    ctx.moveTo(inner, 0); ctx.lineTo(outer, 0);
    ctx.moveTo(0, -outer); ctx.lineTo(0, -inner);
    ctx.moveTo(0, inner); ctx.lineTo(0, outer);
    ctx.stroke();

    ctx.fillStyle = pal.gold;
    ctx.beginPath();
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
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
  ctx.fillText('SKYPULSE C9 · VERIFIED EVENT BOOTH ESPORTS COMBINE SCORECARD', 64, 82);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 56px "Segoe UI", sans-serif';
  ctx.fillText(summary.callsign, 64, 156);

  ctx.fillStyle = summary.tier.accent;
  ctx.font = '800 23px "JetBrains Mono", monospace';
  ctx.fillText(
    `${summary.tier.label} · ${summary.skyRating} SR · ${summary.difficultyShortTag || 'C9 PRO'}${rank ? ` · RANK #${rank}` : ''}`,
    64,
    200
  );

  const metrics = [
    ['FINAL SCORE', summary.score.toLocaleString()],
    ['MEDIAN REACTION', `${summary.medianReactionMs} ms`],
    ['FLICK ACCURACY', `${summary.accuracyPct}%`],
    ['PEAK HEAT / AEGIS', `LV.${summary.peakHeatLevel || 1} / ${summary.flawlessAegis ? 'FLAWLESS' : 'ACTIVE'}`],
    ['PEAK COMBO', `${summary.peakCombo}x`],
    ['TOURNAMENT SEED', summary.seed]
  ];

  metrics.forEach(([label, val], idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = 64 + col * 292;
    const y = 260 + row * 124;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(x, y, 274, 96);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, 274, 96);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(label, x + 16, y + 32);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.fillText(String(val), x + 16, y + 72);
  });

  try {
    const qrCanvas = document.createElement('canvas');
    qrCanvas.width = 188;
    qrCanvas.height = 188;
    drawQrToCanvas(qrCanvas, buildCardShareUrl(summary, rank || 0));
    ctx.drawImage(qrCanvas, 956, 262);
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SCAN VERIFIED CARD', 1050, 474);
    ctx.textAlign = 'left';
  } catch {
    // fallback
  }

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
