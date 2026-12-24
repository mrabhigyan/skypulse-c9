import test from 'node:test';
import assert from 'node:assert/strict';

import { GhostRecorder, sampleGhostAtTime, buildSyntheticProGhost } from '../src/engine/ghost.js';
import { SkyPulseArena } from '../src/engine/arena.js';
import { BoothKioskManager, runSustainedBoothEnduranceBenchmark } from '../src/engine/kiosk.js';
import {
  encodeShareableCardToken,
  decodeShareableCardToken,
  buildCardShareUrl,
  generateQrMatrix
} from '../src/ui/qrcode.js';

test('GhostRecorder records 10Hz keyframes, interpolates live split deltas, and updates #1 Booth Champion Ghost', () => {
  const rec = new GhostRecorder({ callsign: 'C9-ABHI', modeId: 'combine_75', seed: 'C9-GDC27' });
  rec.sample(0, 640, 360, 0);
  rec.markAction(3);
  rec.sample(0.2, 740, 300, 1200);
  rec.sample(0.4, 840, 240, 2800);
  const ghost = rec.finalize(2800, 7900);

  const mid = sampleGhostAtTime(ghost, 0.1);
  assert.equal(mid.callsign, 'C9-ABHI');
  assert.equal(Math.round(mid.x), 690);
  assert.equal(mid.score, 600);

  const kiosk = new BoothKioskManager();
  const synthGhost = kiosk.getChampionGhostForMode('combine_75');
  assert.equal(synthGhost.callsign, 'C9-OXY-SIM');

  // Beating the #1 score saves the human challenger's Ghost Replay for subsequent fans!
  kiosk.recordCompletedMatch({
    callsign: 'C9-ABHI',
    score: 128400,
    skyRating: 8950,
    tier: { id: 'C9_CHAMPIONSHIP', shortLabel: 'C9 PRO TIER' },
    medianReactionMs: 184,
    accuracyPct: 94,
    peakCombo: 42,
    apm: 172,
    modeId: 'combine_75',
    seed: 'C9-GDC27'
  }, { ...ghost, finalScore: 128400 });

  const savedGhost = kiosk.getChampionGhostForMode('combine_75');
  assert.equal(savedGhost.callsign, 'C9-ABHI');
  assert.equal(savedGhost.finalScore, 128400);
  kiosk.close();

  // Build synthetic pro ghost sanity check
  const apmGhost = buildSyntheticProGhost('apm_30', 30, 'C9-GDC27');
  assert.ok(apmGhost.frames.length >= 300);
});

test('tactical_45 cover barriers block shots harmlessly and award 1.35x PEEK SNAP bonus on cover emergence', () => {
  const arena = new SkyPulseArena({ mode: 'tactical_45', seed: 'C9-PEEK-SPEC', attractMode: false });
  assert.equal(arena.coverWalls.length, 2);

  const leftWall = arena.coverWalls[0]; // x: 355..433, y: 275..500
  arena.combo = 6;

  // Shooting directly into A-PILLAR cover blocks shot without dropping combo
  const blocked = arena.fireShot(leftWall.x + 20, leftWall.y + 40);
  assert.equal(blocked.hit, false);
  assert.equal(blocked.coverBlocked, true);
  assert.equal(arena.combo, 6, 'Cover block must preserve active combo');

  // Place a target inside cover moving right so it emerges cleanly out of cover
  arena.targets = [{
    id: 501,
    kind: 'micro_flick',
    x: leftWall.x + leftWall.w - 4,
    y: leftWall.y + 60,
    vx: 220,
    vy: 0,
    waveAmp: 0,
    waveFreq: 1,
    radius: 24,
    hp: 1,
    maxHp: 1,
    basePoints: 235,
    color: '#E0F7FF',
    spawnedAtSec: 0,
    ageSec: 0.1,
    ttlSec: 4,
    isOccluded: true,
    emergedFromCover: false,
    lastUnoccludedAtSec: 0,
    firstHitRecorded: false
  }];

  // While center is still inside cover, shot cannot wall-bang it
  const wallBangAttempt = arena.fireShot(leftWall.x + leftWall.w + 10, leftWall.y + 60);
  assert.equal(wallBangAttempt.hit, false);

  // Step 0.05s -> target emerges past x=433 -> immediate shot triggers PEEK SNAP 1.35x crit!
  arena.step(0.05);
  const targetAfterPeek = arena.targets.find((t) => t.id === 501);
  assert.ok(targetAfterPeek && !targetAfterPeek.isOccluded && targetAfterPeek.emergedFromCover);

  const peekKill = arena.fireShot(targetAfterPeek.x, targetAfterPeek.y);
  assert.equal(peekKill.hit, true);
  assert.equal(peekKill.peekSnap, true);
  assert.equal(arena.stats.peekSnaps, 1);
});

test('air-gapped signed QR Player Card token verifies integrity, rejects tampering, and encodes valid ISO/IEC 18004 QR matrix', () => {
  const sampleSummary = {
    callsign: 'C9-ABHI',
    score: 142650,
    skyRating: 8890,
    tier: { id: 'C9_CHAMPIONSHIP', label: 'C9 CHAMPIONSHIP ROSTER', accent: '#00AEEF' },
    medianReactionMs: 186,
    accuracyPct: 94,
    trackingPct: 87,
    peakCombo: 45,
    modeId: 'combine_75',
    seed: 'C9-BOOTH-20261224'
  };

  const token = encodeShareableCardToken(sampleSummary, 1);
  const decoded = decodeShareableCardToken(token);
  assert.ok(decoded && decoded.verified);
  assert.equal(decoded.callsign, 'C9-ABHI');
  assert.equal(decoded.score, 142650);
  assert.equal(decoded.skyRating, 8890);
  assert.equal(decoded.medianReactionMs, 186);
  assert.equal(decoded.rank, 1);
  assert.equal(decoded.seed, 'C9-BOOTH-20261224');

  // 1-char score tampering must fail FNV-1a signature check
  const parts = token.split('.');
  parts[1] = 'zzzzz';
  assert.equal(decodeShareableCardToken(parts.join('.')), null);

  // Full HTTPS share URL must fit cleanly into QR Version 5-L (37x37) or 6-L (41x41)
  const shareUrl = buildCardShareUrl(sampleSummary, 1);
  assert.ok(shareUrl.length <= 110, `Expected compact URL <= 110 chars, got ${shareUrl.length}`);
  const qr = generateQrMatrix(shareUrl);
  assert.ok(qr.size === 37 || qr.size === 41);
  assert.equal(qr.formatHex, '77c4'); // ISO/IEC 18004 Level-L Mask-0 BCH format word
  assert.equal(qr.modules[0][0], 1); // Top-left finder corner
  assert.equal(qr.modules[qr.size - 8][8], 1); // Mandatory ISO dark module
});

test('500-session sustained booth endurance benchmark passes with zero residual leaked entities', () => {
  const report = runSustainedBoothEnduranceBenchmark(500);
  assert.equal(report.passed, true);
  assert.equal(report.leakedEntities, 0);
  assert.equal(report.sessionsSimulated, 500);
});
