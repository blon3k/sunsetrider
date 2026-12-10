// Sunset Rider — game math (release model). Pure module: no DOM. Runs in the browser (local demo
// wallet) and in Node (math/build.mjs writes the Stake Engine books from exactly these rules).
//
// One call to playRound(mode, rng) returns the whole round as an ordered event list ("book").
// All money inside the math is integer CENTS of the base bet (100 = 1x). Event amounts are bet
// multiples with at most 2 decimals, so every book adds up exactly to its payoutMultiplier.
//
// Board: 6 reels x 4 rows, 4,096 ways, pays left to right on 3+ adjacent reels.
// A way's multiplier is the HIGHEST wild multiplier it passes through (1 without wilds).
// Ways made only of wilds pay once as Trophy. Max win 25,069x the base bet in every mode.

export const REELS = 6, ROWS = 4;
export const SYM = { TEN: 0, J: 1, Q: 2, K: 3, A: 4, GAS: 5, HELMET: 6, TIRE: 7, TROPHY: 8, WILD: 9, FS: 10 };
export const SYMBOL_KEYS = ['l1', 'l2', 'l3', 'l4', 'l5', 'h1', 'h2', 'h3', 'h4', 'wild', 'fs'];
export const SYMBOL_NAMES = ['10', 'J', 'Q', 'K', 'A', 'Gas Can', 'Helmet', 'Tyre', 'Trophy', 'Wild', 'Free Spins'];
export const MAX_WIN = 25069;
export const RTP = 0.967;                         // published return of every mode (the books sit a hair under it: 96.699%)
export const CAP = MAX_WIN * 100;                 // in cents
export const NITRO = [1, 2, 4, 6, 8];              // wild multiplier ladder, raised by Nitro pickups
// burnout centre multiplier by Nitro level (all drawable with the designer's digits 1 2 4 6 8)
export const DONUT = { base: [2, 4, 6, 8, 8], free: [2, 4, 6, 8, 12], god: [4, 8, 12, 16, 24] };
export const WORD = ['S', 'U', 'N', 'S', 'E', 'T'];

// pay per way in CENTS of the bet for 3/4/5/6 adjacent reels
export const PAY_C = {
  0: [1, 2, 4, 8], 1: [1, 2, 4, 8], 2: [1, 2, 5, 10], 3: [2, 3, 6, 12], 4: [2, 4, 8, 15],
  5: [3, 6, 12, 25], 6: [4, 8, 16, 35], 7: [5, 10, 25, 50], 8: [6, 15, 30, 75],
};
export const PAYS = Object.fromEntries(Object.entries(PAY_C).map(([k, v]) => [k, v.map(c => c / 100)]));

// ------------------------------------------------------------------ tuning (all knobs in one place)
export const CFG = {
  // symbol weights per reel, index = symbol id 0..10 (10 = FS). Scatters are front-loaded on
  // reels 1-3, so two early scatters (anticipation on the last reels) happen far more often than
  // a trigger: the base-game bait.
  weights: [
    [16, 16, 15, 14, 13, 8, 7, 6, 5, 0, 2.8],
    [16, 16, 15, 14, 13, 8, 7, 6, 5, 0.4, 2.8],
    [16, 16, 15, 14, 13, 8, 7, 6, 5, 0.5, 2.6],
    [16, 16, 15, 14, 13, 8, 7, 6, 5, 0.5, 2.1],
    [16, 16, 15, 14, 13, 8, 7, 6, 5, 0.5, 1.9],
    [16, 16, 15, 14, 13, 8, 7, 6, 5, 0.4, 1.8],
  ],
  stackP: 0.45,
  landP: 0.5,                           // ramp landing: chance per cell of the plus cluster
  ringP: 0.12,                           // burnout: chance per ring cell around the donut block
  base: { runP: 0.175, secondRunP: 0.1, dropP: 0.2, nitroP: 0.12 },
  ride: {                               // guaranteed routes per spin, all of different kinds
    ride2: { routes: 2, extraP: 0.25, dropP: 0.08, nitroP: 0.1, ringP: 0.1, landP: 0.45, kinds: [['row', 36], ['corner', 32], ['snake', 18], ['ramp', 9], ['burnout', 5]] },
    ride3: { routes: 3, extraP: 0.33, dropP: 0.08, nitroP: 0.1, ringP: 0.1, landP: 0.45, kinds: [['row', 36], ['corner', 32], ['snake', 18], ['ramp', 9], ['burnout', 5]] },
  },
  boost: { fsChance: 5.7 },              // Bonus Boost (3x price): free-spins chance multiplier
  superBoost: { superP: 1 / 33 },       // Super Boost (10x price): chance of a Super bonus per spin (3-4 scatters), no Normal bonus
  tiers: {
    normal: { spins: 8, level: 0, letters: 0, tier: 0, sticky: 'none', scatters: 3, dropP: 0.46, secondRunP: 0, letterP: 0.18 },
    super: { spins: 8, level: 1, letters: 1, tier: 0, sticky: 'none', scatters: 4, dropP: 0.42, secondRunP: 0.05, letterP: 0.15 },
    hidden: { spins: 8, level: 2, letters: 2, tier: 2, sticky: 'none', scatters: 5, dropP: 0.38, secondRunP: 0.2, letterP: 0.18 },
  },
  free: { nitroP: 0.12, fuelP: 0.07, upgradeP: 0.06, maxSpins: 30 },
  god: { spins: 3, routes: 1, extraRouteP: 0.5, minLevel: 1, dropP: 0.35, nitroP: 0.25, ringP: 0.2 },      // God spins inside free spins
  // God Mode buy = the God Ride, one all-or-nothing spin: only the letters S-U-N-S-E-T land, one letter per
  // reel (reel 1 S, reel 2 U, ... reel 6 T). A row (lane) is alive while every reel so far holds its letter
  // there, and a letter only ever lands on a lane that is still alive: a lane that broke stays empty.
  // counts[0] = weights for 0..4 S on reel 1 (random rows); counts[r] (reels 2-5) = weights for how many
  // of the live lanes get their letter (cut to the lanes left; which ones is random). last[k] = chance
  // that the T lands on reel 6 when k lanes are alive (it lands on one of them, picked at random).
  // Tuned so the race stays open: 2-3 bikes are usually still riding at reel 4, about two rides in three
  // reach the last reel (mostly one bike, often two, sometimes three), and the T decides.
  // A lane alive after reel 6 spells the word: MAX WIN. Anything else pays nothing.
  // The win chance is exactly RTP x cost / MAX_WIN (about 1 in 26 at 1000x).
  godRide: { counts: [[0, 0, 1, 5, 4], [0.02, 0.4, 2.5, 5, 3.5], [0.1, 1.2, 4, 5], [0.3, 2, 5, 4.5], [2, 3.8, 4, 2.2]], last: [0, 0.038, 0.075, 0.111, 0.146] },
  mystery: [50, 40, 10],                 // normal / super / hidden
};

export const MODES = {
  base: { cost: 1, title: 'Base Game' },
  boost: { cost: 3, title: 'Bonus Boost', feature: true },        // 3x free-spins chance
  superboost: { cost: 10, title: 'Super Boost', feature: true },    // Super / Hidden bonuses only, much more often
  ride2: { cost: 10, title: 'Double Ride', feature: true },       // 2 Rider routes every spin (25%: 3)
  ride3: { cost: 40, title: 'Triple Ride', feature: true },       // 3 Rider routes every spin (33%: 4)
  bonus: { cost: 100, title: 'Sunset Run', buy: true },             // buys Normal free spins
  super: { cost: 300, title: 'Super Sunset Run', buy: true },       // buys Super free spins
  mystery: { cost: 350, title: 'Mystery Run', buy: true },          // 50% Normal / 40% Super / 10% Hidden
  god: { cost: 1000, title: 'God Mode', buy: true },                // the God Ride: S-U-N-S-E-T across one row = max win, else nothing
};

// ------------------------------------------------------------------ RNG + helpers
/** xoshiro128** — fast, good quality, seedable (used by the book generator and QA) */
export function xoshiro(seed) {
  let s = [0x9e3779b9 ^ seed, 0x243f6a88 + seed * 31, 0xb7e15162 ^ (seed * 7919), 0x85ebca6b + seed];
  const rotl = (x, k) => (x << k) | (x >>> (32 - k));
  const next = () => {
    const r = Math.imul(rotl(Math.imul(s[1], 5), 7), 9);
    const t = s[1] << 9;
    s[2] ^= s[0]; s[3] ^= s[1]; s[1] ^= s[2]; s[0] ^= s[3]; s[2] ^= t; s[3] = rotl(s[3], 11);
    return (r >>> 0) / 4294967296;
  };
  for (let i = 0; i < 20; i++) next();
  return next;
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pickW = (rng, weights) => {
  let t = 0; for (const w of weights) t += w;
  let r = rng() * t;
  for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return i; }
  return weights.length - 1;
};
const chance = (rng, p) => rng() < p;
const randInt = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
const key = (r, y) => r * 10 + y;
const amt = c => Math.round(c) / 100;            // cents -> bet multiple (2 decimals)

// ------------------------------------------------------------------ boards (stacked reels)
// Each cell is a fresh weighted draw, or (chance CFG.stackP) a copy of the cell above it, so symbols
// come in short stacks: fewer, bigger hits. A reel holds at most one scatter.
const sumW = w => w.reduce((a, b) => a + b, 0);
const scatterCellP = (w, mult = 1) => { const fs = w[SYM.FS] * mult; return fs / (sumW(w) - w[SYM.FS] + fs); };
// exact P(scatter on reel): the first cell, or a fresh (non-stacked) draw on a later cell
const reelScatterP = (w, mult = 1) => { const q = scatterCellP(w, mult), s = CFG.stackP; return 1 - (1 - q) * (1 - (1 - s) * q) ** (ROWS - 1); };
export function scatterOdds(fsMult = 1, weights = CFG.weights) {
  const pr = weights.map(w => reelScatterP(w, fsMult));
  let dist = [1];
  for (const p of pr) { const n = new Array(dist.length + 1).fill(0); dist.forEach((v, k) => { n[k] += v * (1 - p); n[k + 1] += v * p; }); dist = n; }
  return { reel: pr, count: dist };          // count[k] = P(exactly k scatters)
}
const solve = (f, lo, hi) => { for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; } return (lo + hi) / 2; };
const pTrig = d => d.slice(3).reduce((a, b) => a + b, 0);
export let FS_MULT = {};
let W = {};                                // weights per mode, free-spins weights, no-scatter weights
/** (re)derive everything that depends on CFG — call after changing CFG (the tuning tools do) */
export function configure() {
  const baseOdds = scatterOdds(1);
  // Bonus Boost: scatter weight multiplier giving exactly fsChance x the base trigger probability
  const boost = solve(m => pTrig(scatterOdds(m).count) - CFG.boost.fsChance * pTrig(baseOdds.count), 1, 30);
  // Super Boost: 3 or 4 scatters start a Super bonus (chance superP per spin), 5+ a Hidden bonus
  const superboost = solve(m => { const c = scatterOdds(m).count; return c[3] + c[4] - CFG.superBoost.superP; }, 1, 8);
  FS_MULT = { base: 1, ride2: 1, ride3: 1, boost, superboost };
  W = { free: CFG.weights.map(w => w.map((x, i) => (i === SYM.FS ? 0 : x))) };
  for (const m in FS_MULT) W[m] = CFG.weights.map(w => w.map((x, i) => (i === SYM.FS ? x * FS_MULT[m] : x)));
  W.buy = CFG.weights;
  return { baseOdds, boost, superboost };
}

function drawReel(rng, w, wNoFs) {
  const col = [];
  let fs = false;
  for (let y = 0; y < ROWS; y++) {
    let s;
    if (y > 0 && col[y - 1] < SYM.WILD && rng() < CFG.stackP) s = col[y - 1];   // wilds and scatters never stack
    else { s = pickW(rng, fs ? wNoFs : w); if (s === SYM.FS) fs = true; }
    col.push(s);
  }
  return col;
}
function drawBoard(rng, weights) {
  const board = [];
  for (let r = 0; r < REELS; r++) board.push(drawReel(rng, weights[r], W.free[r]));
  return board;
}
/** board with exactly n scatters, drawn from the natural board's conditional distribution */
function drawBoardWithScatters(rng, weights, n) {
  const odds = weights.map(w => reelScatterP(w, 1));
  const tail = i => { let d = [1]; for (let r = i; r < REELS; r++) { const p = odds[r]; const nd = new Array(d.length + 1).fill(0); d.forEach((v, k) => { nd[k] += v * (1 - p); nd[k + 1] += v * p; }); d = nd; } return d; };
  let need = n;
  const board = [];
  for (let r = 0; r < REELS; r++) {
    const rest = tail(r + 1);
    const pYes = odds[r] * (rest[need - 1] || 0), pNo = (1 - odds[r]) * (rest[need] || 0);
    const want = need > 0 && rng() * (pYes + pNo) < pYes;
    if (want) need--;
    let col;
    do col = drawReel(rng, weights[r], W.free[r]); while (col.includes(SYM.FS) !== want);   // exact per-reel rejection
    board.push(col);
  }
  return board;
}
function scatters(board) {
  const at = [];
  for (let r = 0; r < REELS; r++) for (let y = 0; y < ROWS; y++) if (board[r][y] === SYM.FS) at.push([r, y]);
  return at;
}
/** reels that spin longer: every reel after the second scatter has landed (Stake-style counter) */
function anticipation(board) {
  const a = new Array(REELS).fill(0);
  let seen = 0, n = 0;
  for (let r = 0; r < REELS; r++) {
    if (seen >= 2) a[r] = ++n;
    if (board[r].includes(SYM.FS)) seen++;
  }
  return a;
}

// ------------------------------------------------------------------ Rider Run routes
const KINDS = [
  [['row', 34], ['corner', 30], ['snake', 18], ['ramp', 10], ['burnout', 8]],
  [['row', 18], ['corner', 26], ['snake', 24], ['ramp', 17], ['burnout', 15]],
  [['row', 8], ['corner', 18], ['snake', 26], ['ramp', 24], ['burnout', 24]],
  [['row', 0], ['corner', 8], ['snake', 30], ['ramp', 30], ['burnout', 32]],     // God routes
];
function makeRoute(rng, tier, exclude, kinds) {
  const table = (kinds || KINDS[Math.min(3, tier)]).filter(t => !exclude || !exclude.has(t[0]));
  const kind = CFG.forceKind || table[pickW(rng, table.map(t => t[1]))][0];   // forceKind: tuning tools only
  const path = [], drifts = [];
  let jump = null, burnout = null;
  const fromLeft = chance(rng, 0.65);
  const dir = fromLeft ? 1 : -1;
  const col = i => (fromLeft ? i : REELS - 1 - i);
  if (kind === 'row') {
    const y = randInt(rng, 0, ROWS - 1);
    for (let i = 0; i < REELS; i++) path.push([col(i), y]);
  } else if (kind === 'corner') {
    const y = randInt(rng, 0, ROWS - 1);
    const c = randInt(rng, 2, 4);
    for (let i = 0; i <= c; i++) path.push([col(i), y]);
    const down = y < 2 ? true : y > 1 ? false : chance(rng, 0.5);
    const step = down ? 1 : -1;
    for (let yy = y + step; yy >= 0 && yy < ROWS; yy += step) path.push([col(c), yy]);
    const outside = [col(c) + dir, y - step];
    if (outside[0] >= 0 && outside[0] < REELS && outside[1] >= 0 && outside[1] < ROWS) drifts.push(outside);
  } else if (kind === 'snake') {
    const y1 = randInt(rng, 0, ROWS - 1);
    let y2 = randInt(rng, 0, ROWS - 2); if (y2 >= y1) y2++;
    const c = randInt(rng, 1, 3);
    for (let i = 0; i <= c; i++) path.push([col(i), y1]);
    const step = y2 > y1 ? 1 : -1;
    for (let yy = y1 + step; yy !== y2 + step; yy += step) path.push([col(c), yy]);
    for (let i = c + 1; i < REELS; i++) path.push([col(i), y2]);
    const d1 = [col(c) + dir, y1 - step], d2 = [col(c) - dir, y2 + step];
    for (const d of [d1, d2]) if (d[0] >= 0 && d[0] < REELS && d[1] >= 0 && d[1] < ROWS) drifts.push(d);
  } else if (kind === 'ramp') {
    const y = randInt(rng, 1, 2);
    const a = randInt(rng, 0, 1);
    const gap = randInt(rng, 1, 2);
    const land = a + gap + 1;
    for (let i = 0; i <= a; i++) path.push([col(i), y]);
    for (let i = land; i < REELS; i++) path.push([col(i), y]);
    jump = { from: [col(a), y], to: [col(land), y], cluster: [[col(land), y - 1], [col(land), y + 1], [col(land) + dir, y], [col(land) - dir, y]].filter(([r, yy]) => r >= 0 && r < REELS && yy >= 0 && yy < ROWS) };
  } else {
    // burnout: drive in along a row, then spin a donut over a 2x2 block: the block becomes boosted
    // wilds (centre multiplier), part of the ring around it gets ordinary wilds
    const top = randInt(rng, 0, ROWS - 2);
    const y = top + (chance(rng, 0.5) ? 1 : 0);
    const c = randInt(rng, 1, REELS - 2);
    for (let i = 0; i <= c; i++) path.push([col(i), y]);
    const block = [[col(c), top], [col(c + 1), top], [col(c), top + 1], [col(c + 1), top + 1]];
    const inBlock = (r, yy) => block.some(b => b[0] === r && b[1] === yy);
    const ring = [];
    const r0 = Math.min(col(c), col(c + 1));
    for (let r = r0 - 1; r <= r0 + 2; r++) for (let yy = top - 1; yy <= top + 2; yy++) {
      if (r >= 0 && r < REELS && yy >= 0 && yy < ROWS && !inBlock(r, yy)) ring.push([r, yy]);
    }
    burnout = { block, center: [r0 + 0.5, top + 0.5], ring };
  }
  return { kind, fromLeft, path, drifts, jump, burnout };
}

/**
 * Lay one Rider Run onto the board. Mutates `wilds` (Map key->mult) and ctx (level, letters).
 * ctx: { phase: 'base'|'free'|'god', level, letters, tier, dropP, nitroP, ... }
 * Scatter cells never become wilds (the bike drives over them).
 */
function riderRun(rng, ctx, wilds, board, exclude) {
  const route = makeRoute(rng, ctx.phase === 'god' ? 3 : ctx.tier, exclude, ctx.kinds);
  const pickups = [];
  const pathLen = route.path.length;
  const usable = route.path.map((c, i) => i).filter(i => i > 0 && i < pathLen - 1);
  const taken = new Set();
  const place = (type, extra = {}) => {
    const free = usable.filter(i => !taken.has(i));
    if (!free.length) return false;
    const i = free[(rng() * free.length) | 0]; taken.add(i);
    pickups.push({ type, at: i, cell: route.path[i], ...extra });
    return true;
  };
  const F = CFG.free;
  if (ctx.level < NITRO.length - 1 && chance(rng, ctx.nitroP)) place('nitro');
  if (ctx.phase === 'free') {
    if (chance(rng, F.fuelP)) place('fuel', { spins: 2 });
    if (ctx.letters < WORD.length && chance(rng, ctx.letterP)) place('letter');
    if (ctx.tier < 2 && chance(rng, F.upgradeP)) place('upgrade');
  }
  pickups.sort((a, b) => a.at - b.at);

  const drops = [];
  const drop = (cell, mult, how) => {
    if (board[cell[0]][cell[1]] === SYM.FS) return;
    const k = key(cell[0], cell[1]);
    const v = Math.max(wilds.get(k) || 0, mult);
    wilds.set(k, v);
    drops.push({ cell, mult: v, how });
  };
  let level = ctx.level, collected = ctx.letters;
  route.path.forEach((cell, i) => {
    let must = i === 0;
    for (const p of pickups) if (p.at === i) {
      must = true;
      if (p.type === 'nitro') { level = Math.min(NITRO.length - 1, level + 1); p.level = level; }
      if (p.type === 'letter') { p.letter = WORD[collected]; collected++; p.count = collected; }
    }
    if (must || chance(rng, ctx.dropP)) drop(cell, NITRO[level], 'drive');
    if (route.jump && cell[0] === route.jump.to[0] && cell[1] === route.jump.to[1]) for (const c of route.jump.cluster) if (chance(rng, ctx.landP ?? CFG.landP)) drop(c, NITRO[level], 'land');
  });
  for (const d of route.drifts) drop(d, NITRO[level], 'drift');
  if (route.burnout) {
    for (const c of route.burnout.ring) if (chance(rng, ctx.ringP ?? CFG.ringP)) drop(c, NITRO[level], 'ring');
    const boost = DONUT[ctx.phase === 'god' ? 'god' : ctx.phase === 'base' ? 'base' : 'free'][level];
    for (const c of route.burnout.block) drop(c, boost, 'donut');
  }
  ctx.level = level;
  ctx.letters = collected;
  return { route, pickups, drops, level, nitro: NITRO[level], letters: collected };
}

// ------------------------------------------------------------------ evaluation (integer cents)
export function evaluate(board, wilds) {
  const isWild = (r, y) => wilds.has(key(r, y)) || board[r][y] === SYM.WILD;
  const wildMult = (r, y) => wilds.get(key(r, y)) || (board[r][y] === SYM.WILD ? 1 : 0);
  const wins = [];
  // sum over ways of the way's highest multiplier, without enumerating ways:
  //   sum_ways max = sum over thresholds t (ascending) of (t - t_prev) * #ways whose max >= t
  //   #ways with max >= t = prod(C_j) - prod(C_j - n_j(t)),  n_j(t) = wild cells on reel j with mult >= t
  const wildCells = [];
  for (let r = 0; r < REELS; r++) { const a = []; for (let y = 0; y < ROWS; y++) if (isWild(r, y)) a.push(wildMult(r, y)); wildCells.push(a); }
  const sumMax = (C, k) => {
    const base = C.slice(0, k);
    const all = base.reduce((a, b) => a * b, 1);
    const ts = [...new Set(wildCells.slice(0, k).flat())].filter(t => t > 1).sort((a, b) => a - b);
    let total = all, prev = 1;
    for (const t of ts) {
      let without = 1;
      for (let j = 0; j < k; j++) { let n = 0; for (const m of wildCells[j]) if (m >= t) n++; without *= base[j] - n; }
      total += (t - prev) * (all - without); prev = t;
    }
    return total;
  };
  let kw = 0;
  for (let r = 0; r < REELS && wildCells[r].length > 0; r++) kw++;
  const wc = wildCells.map(a => a.length);
  for (let s = 0; s <= SYM.TROPHY; s++) {
    const C = [], cells = [];
    let k = 0, ways = 1;
    for (let r = 0; r < REELS; r++) {
      const reelCells = [];
      for (let y = 0; y < ROWS; y++) if (isWild(r, y) || board[r][y] === s) reelCells.push([r, y]);
      if (!reelCells.length) break;
      C.push(reelCells.length); ways *= reelCells.length; k++;
      cells.push(...reelCells);
    }
    if (k < 3) continue;
    if (!cells.some(([r, y]) => board[r][y] === s && !isWild(r, y))) continue;
    const allWild = k <= kw ? sumMax(wc, k) : 0;          // ways made only of wilds pay as Trophy
    const factor = sumMax(C, k) - allWild;
    if (factor <= 0) continue;
    wins.push({ symbol: s, reels: k, ways, factor, cents: PAY_C[s][k - 3] * factor, cells });
  }
  if (kw >= 3) {
    const cells = [];
    for (let r = 0; r < kw; r++) for (let y = 0; y < ROWS; y++) if (isWild(r, y)) cells.push([r, y]);
    let ways = 1; for (let r = 0; r < kw; r++) ways *= wc[r];
    const f = sumMax(wc, kw);
    wins.push({ symbol: SYM.WILD, reels: kw, ways, factor: f, cents: PAY_C[SYM.TROPHY][kw - 3] * f, cells });
  }
  return { wins, cents: wins.reduce((a, w) => a + w.cents, 0) };
}
const winEvent = (ev, paid, extra) => ({
  type: 'winInfo',
  wins: ev.wins.map(w => ({ symbol: w.symbol, reels: w.reels, ways: w.ways, mult: Math.round(10000 * w.factor / w.ways) / 10000, amount: amt(w.cents), cells: w.cells })),
  total: amt(ev.cents), paid: amt(paid), ...extra,
});
const stickyList = m => [...m].map(([k, v]) => ({ cell: [Math.floor(k / 10), k % 10], mult: v }));

// ------------------------------------------------------------------ one round
/**
 * playRound(mode, rng, force?) -> { events, payout (bet multiple), cents, info }
 * force (book generator only, keeps the natural distribution inside each stratum):
 *   { scatters: n }   base-type modes: the spin lands exactly n scatters (n >= 3 triggers)
 *   { noTrigger }     base-type modes: the spin lands fewer than 3 scatters
 *   { tier }          mystery: the tier is fixed instead of drawn
 *   { win }           god: the God Ride is a win (true) or a miss (false) instead of drawn
 */
export function playRound(mode = 'base', rng = Math.random, force = null) {
  if (mode === 'god') return godRide(rng, force);
  const events = [];
  let total = 0, capped = false;
  const info = { mode, tier: null, god: false, capped: false, baseCents: 0, freeCents: 0, routes: 0 };
  const credit = (c, part) => {
    if (capped || c <= 0) return 0;
    const add = Math.min(CAP - total, c);
    total += add;
    info[part] += add;
    if (total >= CAP) { capped = true; info.capped = true; events.push({ type: 'winCap', total: amt(total) }); }
    return add;
  };
  const isCapped = () => capped;

  let tier = null, triggerEv = null;
  if (MODES[mode].buy) {
    // bought round: the reels still spin in and land the scatters that start it (display only, pays nothing)
    tier = mode === 'super' ? 'super' : 'normal';
    if (mode === 'mystery') tier = force?.tier || ['normal', 'super', 'hidden'][pickW(rng, CFG.mystery)];
    const n = CFG.tiers[tier].scatters;
    const board = drawBoardWithScatters(rng, W.buy, n);
    const sc = scatters(board);
    events.push({ type: 'reveal', gameType: 'base', board, bought: mode, anticipation: anticipation(board) });
    if (mode === 'mystery') events.push({ type: 'mysteryPick', start: tier === 'hidden' ? 'epic' : tier });
    triggerEv = { type: 'fsTrigger', scatters: sc, bought: mode, tier };
  } else {
    const weights = W[mode];
    let board;
    if (force?.scatters >= 3) board = drawBoardWithScatters(rng, weights, force.scatters);
    else {
      for (;;) { board = drawBoard(rng, weights); if (!force?.noTrigger || scatters(board).length < 3) break; }
    }
    events.push({ type: 'reveal', gameType: 'base', board, anticipation: anticipation(board) });
    const wilds = new Map();
    const nRuns = CFG.ride[mode] ? CFG.ride[mode].routes + (chance(rng, CFG.ride[mode].extraP || 0) ? 1 : 0)
      : chance(rng, CFG.base.runP) ? (chance(rng, CFG.base.secondRunP) ? 2 : 1) : 0;
    const R = CFG.ride[mode];
    const ctx = R ? { phase: 'base', level: 0, letters: 0, tier: 0, dropP: R.dropP, nitroP: R.nitroP, ringP: R.ringP, landP: R.landP, kinds: R.kinds }
      : { phase: 'base', level: 0, letters: 0, tier: 0, dropP: CFG.base.dropP, nitroP: CFG.base.nitroP };
    const used = new Set();
    for (let i = 0; i < nRuns; i++) {
      const run = riderRun(rng, ctx, wilds, board, used);
      used.add(run.route.kind);
      info.routes++;
      events.push({ type: 'riderRun', ...run });
    }
    const ev = evaluate(board, wilds);
    if (ev.cents > 0) { const paid = credit(ev.cents, 'baseCents'); events.push(winEvent(ev, paid, { roundTotal: amt(total) })); }
    const sc = scatters(board);
    if (sc.length >= 3 && !capped) {
      tier = sc.length >= 5 ? 'hidden' : sc.length === 4 ? 'super' : 'normal';
      if (mode === 'superboost' && tier === 'normal') tier = 'super';
      triggerEv = { type: 'fsTrigger', scatters: sc, tier };
    }
  }
  if (triggerEv && !capped) {
    info.tier = tier;
    const T = CFG.tiers[tier];
    Object.assign(triggerEv, { spins: T.spins, level: T.level, letters: T.letters, epic: tier === 'hidden', superStart: tier === 'super' });
    events.push(triggerEv);
    bonus(rng, tier, events, credit, isCapped, info);
  }
  events.push({ type: 'final', amount: amt(total) });
  return { events, payout: amt(total), cents: total, info };
}

/**
 * The God Ride (God Mode buy): one all-or-nothing spin. Only letters land: reel 1 can hold S, reel 2 U,
 * reel 3 N, reel 4 S, reel 5 E, reel 6 T, on random rows. A lane (row) stays alive while every reel so
 * far holds its letter on that row; a lane alive after reel 6 spells S-U-N-S-E-T and pays the max win.
 * Event: { type: 'godRide', reels: [rows with a letter, per reel], alive: [live lanes after each reel],
 *          reach: reels the best lane survived (0-6), lane: winning row or null, win }.
 */
function godRide(rng, force) {
  const G = CFG.godRide;
  const want = force && force.win !== undefined ? !!force.win : chance(rng, RTP * MODES.god.cost / MAX_WIN);
  for (;;) {                                  // natural layouts, redrawn until one matches the drawn outcome
    const reels = [];
    let live = [0, 1, 2, 3];
    for (let r = 0; r < REELS; r++) {
      // how many of the live lanes get their letter, then which ones
      const n = !live.length ? 0 : r === REELS - 1 ? (chance(rng, G.last[live.length]) ? 1 : 0)
        : pickW(rng, G.counts[r].slice(0, Math.min(live.length, G.counts[r].length - 1) + 1));
      const rows = live.slice();
      for (let i = 0; i < n; i++) { const j = i + ((rng() * (rows.length - i)) | 0); [rows[i], rows[j]] = [rows[j], rows[i]]; }
      live = rows.slice(0, n).sort((a, b) => a - b);
      reels.push(live);
    }
    const round = godRideRound(reels);
    if (round.info.capped === want) return round;
  }
}
/** the God Ride round of one letter layout (reels[r] = rows holding a letter on reel r) */
export function godRideRound(reels) {
  const alive = [];
  let live = [0, 1, 2, 3], reach = 0;
  for (let r = 0; r < REELS; r++) {
    live = live.filter(y => reels[r].includes(y));
    alive.push(live);
    if (live.length) reach = r + 1;
  }
  const win = reach === REELS;
  const events = [{ type: 'godRide', word: WORD, reels, alive, reach, lane: win ? alive[REELS - 1][0] : null, win }];
  const total = win ? CAP : 0;
  if (win) events.push({ type: 'winCap', total: amt(total) });
  events.push({ type: 'final', amount: amt(total) });
  return { events, payout: amt(total), cents: total, info: { mode: 'god', tier: null, god: win, capped: win, baseCents: 0, freeCents: total, routes: 0 } };
}

/**
 * Free spins (normal / super / hidden).
 * Every spin the bike takes a new route; Nitro carries over; fuel +2 spins; upgrades improve routes;
 * S-U-N-S-E-T unlocks 3 God spins (longer routes, Nitro at least x4, every wild sticky).
 */
function bonus(rng, tier, events, credit, isCapped, info) {
  const T = CFG.tiers[tier];
  const F = CFG.free, G = CFG.god;
  const ctx = { phase: 'free', level: T.level, letters: T.letters, tier: T.tier, dropP: T.dropP, nitroP: F.nitroP, letterP: T.letterP };
  const stickyMode = T.sticky;
  let left = T.spins, played = 0, godLeft = 0, godStarted = false, bonusTotal = 0, granted = left;
  const sticky = new Map();
  events.push({ type: 'fsStart', spins: left, nitro: NITRO[ctx.level], level: ctx.level, letters: ctx.letters, epic: tier === 'hidden', tier });
  while ((left > 0 || godLeft > 0) && !isCapped()) {
    const god = left <= 0 && godLeft > 0;
    if (god) {
      godLeft--;
      if (!godStarted) { godStarted = true; Object.assign(ctx, { phase: 'god', level: Math.max(ctx.level, G.minLevel), dropP: G.dropP, nitroP: G.nitroP, ringP: G.ringP }); }
    } else left--;
    played++;
    const board = drawBoard(rng, W.free);
    const wilds = new Map(sticky);
    events.push({ type: 'reveal', gameType: god ? 'god' : 'free', board, spin: played, left: god ? godLeft : left, sticky: stickyList(sticky) });
    const nRuns = god ? G.routes + (chance(rng, G.extraRouteP) ? 1 : 0) : (chance(rng, T.secondRunP) ? 2 : 1);
    for (let n = 0; n < nRuns; n++) {
      const run = riderRun(rng, ctx, wilds, board);
      info.routes++;
      for (const p of run.pickups) {
        if (p.type === 'fuel') { const add = Math.min(p.spins, F.maxSpins - granted); p.spins = add; left += add; granted += add; }
        if (p.type === 'upgrade') { ctx.tier = Math.min(2, ctx.tier + 1); p.tier = ctx.tier; }
      }
      run.pickups = run.pickups.filter(p => p.type !== 'fuel' || p.spins > 0);
      events.push({ type: 'riderRun', ...run, god });
      if (god || stickyMode === 'all') for (const d of run.drops) sticky.set(key(d.cell[0], d.cell[1]), d.mult);
      else if (stickyMode === 'donut') for (const d of run.drops) if (d.how === 'donut') sticky.set(key(d.cell[0], d.cell[1]), d.mult);
    }
    const ev = evaluate(board, wilds);
    let paid = 0;
    if (ev.cents > 0) { paid = credit(ev.cents, 'freeCents'); bonusTotal += paid; }
    events.push(winEvent(ev, paid, { bonusTotal: amt(bonusTotal), free: true, god }));
    if (isCapped()) break;
    if (ctx.letters >= WORD.length && !godStarted && godLeft === 0) {
      godLeft = G.spins; info.god = true;
      events.push({ type: 'godMode', spins: G.spins });
    }
    events.push({ type: 'fsProgress', left, godLeft, nitro: NITRO[ctx.level], level: ctx.level, letters: ctx.letters, tier: ctx.tier });
  }
  events.push({ type: 'fsEnd', total: amt(bonusTotal), spins: played, god: info.god });
}

configure();

/** tooling: apply {"a.b.c": value} overrides to CFG/MODES, then re-derive */
export function override(o = {}) {
  for (const [path, v] of Object.entries(o)) {
    const parts = path.split('.'); let t = parts[0] === 'MODES' ? MODES : CFG; if (parts[0] === 'MODES') parts.shift();
    for (let i = 0; i < parts.length - 1; i++) t = t[parts[i]];
    t[parts.at(-1)] = v;
  }
  return configure();
}
