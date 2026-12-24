/**
 * SkyPulse C9 — 100% Air-Gapped Offline ISO/IEC 18004 QR Code Generator & Player Card Codec
 *
 * Enables fans at a convention booth with ZERO Wi-Fi on the kiosk laptop to scan the post-match
 * scorecard with their own smartphone camera and open their verified Cloud9 x JetBrains Combine
 * Scorecard (`?c=<signed-compact-token>`) with zero server or third-party QR API calls.
 */

import { hashSeedString } from '../engine/prng.js';
import { SKILL_TIERS } from '../engine/telemetry.js';

const MODE_CODES = ['combine_75', 'tactical_45', 'apm_30'];
const CARD_SALT = 'SKYPULSE-C9-2026-JB';

/**
 * Encodes a match summary into a compact, tamper-evident URL token (~48-56 ASCII chars)
 * so the entire HTTPS verification link fits cleanly inside a crisp 37x37 (Version 5-L) QR code.
 */
export function encodeShareableCardToken(summary, rank = 0) {
  const callsign = String(summary.callsign || 'C9FAN').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 10) || 'C9FAN';
  const score = Math.max(0, Math.round(summary.score || 0));
  const sr = Math.max(0, Math.round(summary.skyRating || 0));
  const tierIdx = Math.max(0, SKILL_TIERS.findIndex((t) => t.id === summary.tier?.id));
  const react = Math.max(90, Math.round(summary.medianReactionMs || 350));
  const acc = Math.max(0, Math.min(100, Math.round(summary.accuracyPct || 0)));
  const track = Math.max(0, Math.min(100, Math.round(summary.trackingPct || 0)));
  const combo = Math.max(0, Math.round(summary.peakCombo || 0));
  const modeIdx = Math.max(0, MODE_CODES.indexOf(summary.modeId));
  const rnk = Math.max(0, Math.min(99, Math.round(rank || 0)));
  const seedShort = String(summary.seed || 'C9BOOTH')
    .toUpperCase()
    .replace(/^C9-BOOTH-/, 'B')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10) || 'C9';

  const core = [
    callsign,
    score.toString(36),
    sr.toString(36),
    tierIdx,
    react.toString(36),
    acc,
    track,
    combo.toString(36),
    modeIdx,
    rnk,
    seedShort
  ].join('.');

  const sig = (hashSeedString(`${core}:${CARD_SALT}`) & 0xffffff).toString(36).toUpperCase();
  return `${core}.${sig}`;
}

export function decodeShareableCardToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 12) return null;

  const sigProvided = parts[11].toUpperCase();
  const core = parts.slice(0, 11).join('.');
  const expectedSig = (hashSeedString(`${core}:${CARD_SALT}`) & 0xffffff).toString(36).toUpperCase();
  if (sigProvided !== expectedSig) {
    return null;
  }

  const [callsign, score36, sr36, tierIdxStr, react36, accStr, trackStr, combo36, modeIdxStr, rankStr, seedShort] = parts;
  const score = parseInt(score36, 36) || 0;
  const skyRating = parseInt(sr36, 36) || 0;
  const tier = SKILL_TIERS[Number(tierIdxStr)] || SKILL_TIERS[SKILL_TIERS.length - 1];
  const medianReactionMs = parseInt(react36, 36) || 350;
  const accuracyPct = Number(accStr) || 0;
  const trackingPct = Number(trackStr) || 0;
  const peakCombo = parseInt(combo36, 36) || 0;
  const modeId = MODE_CODES[Number(modeIdxStr)] || 'combine_75';
  const rank = Number(rankStr) || null;
  const seed = seedShort.startsWith('B20') ? `C9-BOOTH-${seedShort.slice(1)}` : seedShort;

  return {
    verified: true,
    signature: sigProvided,
    callsign,
    score,
    skyRating,
    tier,
    medianReactionMs,
    accuracyPct,
    trackingPct,
    peakCombo,
    modeId,
    rank,
    seed,
    radar: {
      flickSpeed: Math.max(18, Math.min(99, Math.round(100 - (medianReactionMs - 175) / 5.2))),
      precision: Math.max(18, Math.min(99, accuracyPct)),
      strafeTrack: Math.max(18, Math.min(99, trackingPct)),
      utilityDodge: Math.max(35, Math.min(98, 65 + Math.min(30, peakCombo))),
      clutchComposure: Math.max(25, Math.min(99, Math.round(skyRating / 102)))
    }
  };
}

export function buildCardShareUrl(summary, rank = 0, baseOrigin = 'https://mrabhigyan.github.io/skypulse-c9/') {
  const token = encodeShareableCardToken(summary, rank);
  const cleanBase = baseOrigin.endsWith('/') ? baseOrigin : `${baseOrigin}/`;
  return `${cleanBase}?c=${token}`;
}

/* ============================================================================
 * Pure-JS ISO/IEC 18004 QR Matrix Encoder (Byte Mode, EC Level L, Versions 1..6)
 * ============================================================================ */

// Version 1..6 Level-L table: [size, totalDataCodewords, ecCodewordsPerBlock, numBlocks, alignmentCoordOrZero]
const QR_V1_TO_V6_L = [
  null,
  { v: 1, size: 21, dataCw: 19, ecCw: 7, blocks: 1, align: [] },
  { v: 2, size: 25, dataCw: 34, ecCw: 10, blocks: 1, align: [6, 18] },
  { v: 3, size: 29, dataCw: 55, ecCw: 15, blocks: 1, align: [6, 22] },
  { v: 4, size: 33, dataCw: 80, ecCw: 20, blocks: 1, align: [6, 26] },
  { v: 5, size: 37, dataCw: 108, ecCw: 26, blocks: 1, align: [6, 30] },
  { v: 6, size: 41, dataCw: 136, ecCw: 18, blocks: 2, align: [6, 34] }
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(dataBytes, ecDegree) {
  const gen = rsGeneratorPoly(ecDegree);
  const rem = new Uint8Array(ecDegree);
  for (const byte of dataBytes) {
    const factor = byte ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecDegree - 1] = 0;
    for (let j = 0; j < ecDegree; j += 1) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

function computeFormatBitsLevelL(maskPattern) {
  const data = (0b01 << 3) | (maskPattern & 0b111); // Level L = 01
  let rem = data << 10;
  for (let bit = 14; bit >= 10; bit -= 1) {
    if ((rem >> bit) & 1) {
      rem ^= 0x537 << (bit - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text));
  const spec = QR_V1_TO_V6_L.slice(1).find((s) => bytes.length + 2 <= s.dataCw);
  if (!spec) {
    throw new Error(`QR payload length ${bytes.length} exceeds Version 6-L capacity (134 bytes)`);
  }

  // 1. Build Byte-Mode data codewords
  const bitBuf = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bitBuf.push((val >> i) & 1);
  };
  pushBits(0b0100, 4); // Byte mode indicator
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.dataCw * 8;
  const term = Math.min(4, maxBits - bitBuf.length);
  pushBits(0, term);
  while (bitBuf.length % 8 !== 0) bitBuf.push(0);

  const dataCodewords = new Uint8Array(spec.dataCw);
  for (let i = 0; i < bitBuf.length / 8; i += 1) {
    let byte = 0;
    for (let b = 0; b < 8; b += 1) byte = (byte << 1) | bitBuf[i * 8 + b];
    dataCodewords[i] = byte;
  }
  const pads = [0xec, 0x11];
  for (let idx = bitBuf.length / 8, p = 0; idx < spec.dataCw; idx += 1, p += 1) {
    dataCodewords[idx] = pads[p % 2];
  }

  // 2. Reed-Solomon EC & Block Interleaving
  const blockLen = spec.dataCw / spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b += 1) {
    const slice = dataCodewords.subarray(b * blockLen, (b + 1) * blockLen);
    dataBlocks.push(slice);
    ecBlocks.push(rsComputeRemainder(slice, spec.ecCw));
  }

  const finalCodewords = [];
  for (let i = 0; i < blockLen; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) finalCodewords.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecCw; i += 1) {
    for (let b = 0; b < spec.blocks; b += 1) finalCodewords.push(ecBlocks[b][i]);
  }

  // 3. Construct Module Grid + Function Pattern Reservation
  const size = spec.size;
  const grid = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, dark) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    grid[r][c] = dark ? 1 : 0;
    isFunc[r][c] = 1;
  };

  const placeFinder = (topR, leftC) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(topR + dr, leftC + dc, inOuter && (onBorder || inCenter));
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment pattern (for V2..V6 only bottom-right center doesn't collide with finders)
  if (spec.align.length === 2) {
    const cr = spec.align[1];
    const cc = spec.align[1];
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
        setFunc(cr + dr, cc + dc, dark);
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
    if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
  }

  // Dark module & reserve Format Info slots
  setFunc(size - 8, 8, true);
  for (let i = 0; i <= 8; i += 1) {
    if (!isFunc[8][i]) isFunc[8][i] = 1;
    if (!isFunc[i][8]) isFunc[i][8] = 1;
  }
  for (let i = 0; i < 8; i += 1) {
    isFunc[8][size - 1 - i] = 1;
    if (i < 7) isFunc[size - 1 - i][8] = 1;
  }

  // 4. Zigzag Data Placement
  let bitIdx = 0;
  const totalStreamBits = finalCodewords.length * 8;
  let upward = true;
  for (let rightCol = size - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol = 5; // skip vertical timing line
    for (let step = 0; step < size; step += 1) {
      const r = upward ? (size - 1 - step) : step;
      for (let dc = 0; dc < 2; dc += 1) {
        const c = rightCol - dc;
        if (!isFunc[r][c]) {
          let dark = 0;
          if (bitIdx < totalStreamBits) {
            const cw = finalCodewords[bitIdx >> 3];
            dark = (cw >> (7 - (bitIdx & 7))) & 1;
            bitIdx += 1;
          }
          grid[r][c] = dark;
        }
      }
    }
    upward = !upward;
  }

  // 5. Apply Mask Pattern 0 `(r + c) % 2 === 0` and Stamp Format Information (`0x77C4` for L + Mask 0)
  const maskId = 0;
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (!isFunc[r][c] && ((r + c) % 2 === 0)) {
        grid[r][c] ^= 1;
      }
    }
  }

  const fmt = computeFormatBitsLevelL(maskId);
  const getFmtBit = (idx) => (fmt >> idx) & 1;

  // Top-left format copy (MSB bit 14 at (8,0) .. LSB bit 0 at (0,8))
  const tlCoords = [
    [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8], [7, 8], [8, 8],
    [8, 7], [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0]
  ];
  tlCoords.forEach(([r, c], bit) => {
    grid[r][c] = getFmtBit(bit);
  });

  // Top-right (bits 0..7) & Bottom-left (bits 8..14) format copy
  for (let bit = 0; bit <= 7; bit += 1) {
    grid[8][size - 1 - bit] = getFmtBit(bit);
  }
  for (let bit = 8; bit <= 14; bit += 1) {
    grid[size - 15 + bit][8] = getFmtBit(bit);
  }

  return { size, modules: grid, version: spec.v, formatHex: fmt.toString(16) };
}

export function drawQrToCanvas(canvas, text, { darkColor = '#040917', lightColor = '#F8FAFC', quietZone = 3 } = {}) {
  if (!canvas) return null;
  const qr = generateQrMatrix(text);
  const totalModules = qr.size + quietZone * 2;
  const ctx = canvas.getContext('2d');
  const pxSize = canvas.width;
  const cell = pxSize / totalModules;

  ctx.fillStyle = lightColor;
  ctx.fillRect(0, 0, pxSize, pxSize);

  ctx.fillStyle = darkColor;
  for (let r = 0; r < qr.size; r += 1) {
    for (let c = 0; c < qr.size; c += 1) {
      if (qr.modules[r][c]) {
        ctx.fillRect(
          Math.floor((c + quietZone) * cell),
          Math.floor((r + quietZone) * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }
  return qr;
}
