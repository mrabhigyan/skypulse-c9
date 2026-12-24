/**
 * Pro Esports Biomechanics Telemetry & Skill Radar Engine (v3 Pro Championship Edition)
 *
 * Benchmarks player booth telemetry against open-access esports combine norms
 * (Tier-1 Tactical FPS & MOBA reflex / flick / tracking / counter-strafe baselines).
 */

export const PRO_BENCHMARKS = Object.freeze({
  proMedianReactionMs: 195,
  challengerReactionMs: 255,
  academyReactionMs: 325,
  proFlickAccuracyPct: 88,
  proTrackingEfficiencyPct: 82,
  proDodgeRatePct: 92,
  proClutchChainTarget: 5
});

export const SKILL_TIERS = Object.freeze([
  {
    id: 'C9_CHAMPIONSHIP',
    label: 'C9 CHAMPIONSHIP ROSTER',
    shortLabel: 'C9 PRO TIER',
    minRating: 7600,
    accent: '#00AEEF',
    badge: 'SKY APEX',
    summary: 'Tournament-stage reflex latency, counter-snipe priority, and clutch composure.'
  },
  {
    id: 'CHALLENGER',
    label: 'CHALLENGER CONTENDER',
    shortLabel: 'CHALLENGER',
    minRating: 5600,
    accent: '#38BDF8',
    badge: 'TIER-1 READY',
    summary: 'Crisp first-shot flick precision, strafe reads, and strong tracking under EMP pressure.'
  },
  {
    id: 'ACADEMY',
    label: 'C9 ACADEMY PROSPECT',
    shortLabel: 'ACADEMY',
    minRating: 3800,
    accent: '#FF318C',
    badge: 'RISING TALENT',
    summary: 'Solid target acquisition speed and clean recoil discipline across multi-wave transitions.'
  },
  {
    id: 'VARSITY',
    label: 'VARSITY STRIKER',
    shortLabel: 'VARSITY',
    minRating: 2200,
    accent: '#A855F7',
    badge: 'CONTENDER',
    summary: 'Reliable booth reflexes with room to sharpen bullseye micro-adjustments.'
  },
  {
    id: 'ROOKIE',
    label: 'BOOTH CHALLENGER ROOKIE',
    shortLabel: 'ROOKIE',
    minRating: 0,
    accent: '#94A3B8',
    badge: 'WARMING UP',
    summary: 'First combine pass logged — step back in line to beat your reaction benchmark!'
  }
]);

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function computeMedian(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = [...values].filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? Math.round(sorted[mid])
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function computeP90Fastest(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = [...values].filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const idx = Math.max(0, Math.floor(sorted.length * 0.1));
  return Math.round(sorted[idx]);
}

/**
 * Evaluates full post-match esports combine scorecard + 5-axis skill radar (0..100 each).
 */
export function evaluateMatchTelemetry(stats) {
  const shotsFired = Math.max(0, stats.shotsFired || 0);
  const shotsHit = Math.max(0, stats.shotsHit || 0);
  const bullseyes = Math.max(0, stats.bullseyes || 0);
  const decoysHit = Math.max(0, stats.decoysHit || 0);
  const targetsCleared = Math.max(0, stats.targetsCleared || 0);
  const counterSnipes = Math.max(0, stats.counterSnipes || 0);
  const sniperHitsTaken = Math.max(0, stats.sniperHitsTaken || 0);
  const jukersRead = Math.max(0, stats.jukersRead || 0);
  const chainSweeps = Math.max(0, stats.chainSweeps || 0);
  const novasTriggered = Math.max(0, stats.novasTriggered || 0);
  const peakHeatLevel = clamp(Math.round(stats.peakHeatLevel || 1), 1, 5);
  const flawlessAegis = Boolean(stats.flawlessAegis);
  const suddenDeathEliminated = Boolean(stats.suddenDeathEliminated);
  const difficultyRatingBonus = Number(stats.difficultyRatingBonus || 0);

  const trackingTicksPossible = Math.max(1, stats.trackingTicksPossible || 1);
  const trackingTicksLocked = Math.max(0, stats.trackingTicksLocked || 0);
  const shockwavesFaced = Math.max(0, stats.shockwavesFaced || 0);
  const shockwavesDodged = Math.max(0, stats.shockwavesDodged || 0);
  const skySurgesTriggered = Math.max(0, stats.skySurgesTriggered || 0);
  const glitchNodesSquashed = Math.max(0, stats.glitchNodesSquashed || 0);
  const peakCombo = Math.max(0, stats.peakCombo || 0);
  const durationSec = Math.max(10, stats.durationSec || 75);
  const score = Math.max(0, Math.round(stats.score || 0));

  const accuracyPct = shotsFired > 0
    ? Math.round(clamp((shotsHit / shotsFired) * 100, 0, 100))
    : 0;
  const bullseyePct = shotsHit > 0
    ? Math.round(clamp((bullseyes / shotsHit) * 100, 0, 100))
    : 0;
  const trackingPct = stats.trackingTicksPossible > 0
    ? Math.round(clamp((trackingTicksLocked / trackingTicksPossible) * 100, 0, 100))
    : clamp(Math.round(accuracyPct * 0.82), 0, 100);
  const dodgePct = shockwavesFaced > 0
    ? Math.round(clamp((shockwavesDodged / shockwavesFaced) * 100, 0, 100))
    : 100;

  const medianReactionMs = computeMedian(stats.reactionSamplesMs || []);
  const bestReactionMs = computeP90Fastest(stats.reactionSamplesMs || []);
  const targetsPerMin = Number(((targetsCleared / durationSec) * 60).toFixed(1));

  // 5-Axis normalized radar scores (0 - 100)
  const flickSpeedAxis = medianReactionMs > 0
    ? Math.round(clamp(100 - ((medianReactionMs - 175) / 5.2) + chainSweeps * 2.5, 18, 99))
    : 25;
  const precisionAxis = Math.round(
    clamp(accuracyPct * 0.72 + bullseyePct * 0.42 + counterSnipes * 2 - decoysHit * 7, 12, 99)
  );
  const trackingAxis = Math.round(clamp(trackingPct * 1.04 + jukersRead * 2.2, 15, 99));
  const dodgeAxis = shockwavesFaced > 0
    ? Math.round(clamp(dodgePct - sniperHitsTaken * 8 + (flawlessAegis ? 6 : 0), 15, 99))
    : Math.round(clamp(55 + peakCombo * 1.4 - sniperHitsTaken * 8, 20, 94));
  const clutchAxis = Math.round(
    clamp(
      24 + skySurgesTriggered * 13 + glitchNodesSquashed * 4.5 + chainSweeps * 6 + novasTriggered * 6 + peakCombo * 1.25,
      15,
      99
    )
  );

  // Composite SkyRating (0 - 9999 SR) calibrated across modes & difficulty tiers
  const paceNormalizedScore = Math.min(145000, score * (75 / durationSec));
  const radarAverage = (flickSpeedAxis + precisionAxis + trackingAxis + dodgeAxis + clutchAxis) / 5;
  const skyRating = Math.round(
    clamp(
      paceNormalizedScore * 0.041
        + radarAverage * 46
        + difficultyRatingBonus
        + (flawlessAegis ? 280 : 0)
        - decoysHit * 140
        - (suddenDeathEliminated ? 450 : 0),
      250,
      9999
    )
  );

  const tier = SKILL_TIERS.find((t) => skyRating >= t.minRating) || SKILL_TIERS[SKILL_TIERS.length - 1];

  // Actionable 1-line esports coach insight
  let coachCallout = 'Balanced mechanics across counter-strafe reads, tracking, and EMP evasion.';
  if (suddenDeathEliminated) {
    coachCallout = 'Sky Nightmare Sudden Death! Prioritize violet Lock-On Snipers and save Sky-Dash for EMP rings.';
  } else if (sniperHitsTaken >= 2) {
    coachCallout = 'Eliminate violet Lock-On Snipers first (or Sky-Dash their beam) to protect your 1.15x Flawless Aegis bonus.';
  } else if (decoysHit >= 2) {
    coachCallout = 'Trigger discipline: skip crimson X-octagon decoys to keep Heat Lv.5 Sky Inferno burning.';
  } else if (accuracyPct < 60 && shotsFired >= 12) {
    coachCallout = 'Pace rapid taps to let crosshair recoil bloom settle — tight bursts convert 2x bullseyes.';
  } else {
    const axes = [
      { key: 'flick', val: flickSpeedAxis, msg: 'Razor-sharp first-shot snap latency and 1-2-3 Flick Chain execution.' },
      { key: 'precision', val: precisionAxis, msg: 'Surgical recoil discipline with elite bullseye and Counter-Snipe conversion.' },
      { key: 'tracking', val: trackingAxis, msg: 'Pro-grade counter-strafe reads on evasive Juker drones and armored shields.' },
      { key: 'clutch', val: clutchAxis, msg: 'Ice-cold Overtime composure shattering Stratos Boss armor at peak Arena Heat.' }
    ].sort((a, b) => b.val - a.val);
    if (axes[0].val >= 70) {
      coachCallout = axes[0].msg;
    }
  }

  return {
    score,
    skyRating,
    tier,
    accuracyPct,
    bullseyePct,
    trackingPct,
    dodgePct,
    medianReactionMs: medianReactionMs || 420,
    bestReactionMs: bestReactionMs || medianReactionMs || 420,
    targetsCleared,
    targetsPerMin,
    peakCombo,
    decoysHit,
    counterSnipes,
    sniperHitsTaken,
    jukersRead,
    chainSweeps,
    novasTriggered,
    peakHeatLevel,
    flawlessAegis,
    suddenDeathEliminated,
    skySurgesTriggered,
    glitchNodesSquashed,
    radar: {
      flickSpeed: flickSpeedAxis,
      precision: precisionAxis,
      strafeTrack: trackingAxis,
      utilityDodge: dodgeAxis,
      clutchComposure: clutchAxis
    },
    proComparison: {
      reactionDeltaMs: (medianReactionMs || 420) - PRO_BENCHMARKS.proMedianReactionMs,
      accuracyDeltaPct: accuracyPct - PRO_BENCHMARKS.proFlickAccuracyPct,
      proBaselineReactionMs: PRO_BENCHMARKS.proMedianReactionMs,
      proBaselineAccuracyPct: PRO_BENCHMARKS.proFlickAccuracyPct
    },
    coachCallout
  };
}
