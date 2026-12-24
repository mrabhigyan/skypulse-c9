/**
 * Deterministic Seeded PRNG (FNV-1a seed hash + Mulberry32)
 * Ensures every fan playing a Booth Tournament Seed faces identical target spawns.
 */

export function hashSeedString(seedInput) {
  const str = String(seedInput || 'C9-SKY-2026').trim().toUpperCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) || 0x9e3779b9;
}

export function createSeededRng(seedInput) {
  let state = typeof seedInput === 'number'
    ? (seedInput >>> 0) || 0x6d2b79f5
    : hashSeedString(seedInput);

  function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    seedHash: state,
    nextFloat,
    range(min, max) {
      return min + (max - min) * nextFloat();
    },
    int(min, maxInclusive) {
      return Math.floor(min + (maxInclusive - min + 1) * nextFloat());
    },
    pick(items) {
      if (!Array.isArray(items) || items.length === 0) return undefined;
      return items[Math.floor(nextFloat() * items.length)];
    },
    chance(probability) {
      return nextFloat() < probability;
    }
  };
}

export function getDailyBoothSeed(date = new Date()) {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `C9-BOOTH-${yyyy}${mm}${dd}`;
}
