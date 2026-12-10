// Wallet / RGS client. With ?rgs_url=... it talks to an Engine-style RGS (authenticate, play,
// end-round, balance, event). Without it, a local demo wallet runs the game math in the browser
// (src/math.js), so the game is fully playable from a static file server.
import { playRound, MODES, MAX_WIN } from './math.js';

export const API = 1_000_000;           // RGS amounts: 1,000,000 = 1.00
const q = new URLSearchParams(location.search);
export const launch = {
  sessionID: q.get('sessionID') || 'local-demo',
  rgsUrl: q.get('rgs_url') || '',
  lang: q.get('lang') || 'en',
  currency: q.get('currency') || '',     // empty: taken from the authenticate balance (main.js), else USD
  social: q.get('social') === 'true',
};
/**
 * Bet Replay (Engine requirement): ?replay=true&game=<uuid>&version=<n>&mode=<mode>&event=<id>&rgs_url=<host>
 * [&amount=&currency=&lang=&social=]. No session: the round comes from GET {rgs}/bet/replay/... and
 * nothing is authenticated or charged.
 */
const amountParam = Number(q.get('amount'));
export const replay = q.get('replay') === 'true' ? {
  game: q.get('game') || '', version: q.get('version') || '1', mode: q.get('mode') || 'base', event: q.get('event') || '',
  amount: Number.isFinite(amountParam) && amountParam > 0 ? Math.round(amountParam) : 1_000_000,
} : null;

const BET_LEVELS = [0.1, 0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 50, 100].map(x => Math.round(x * API));

// ------------------------------------------------------------------ local demo wallet
const local = {
  balance: 10_000 * API,
  round: null,
  async authenticate() {
    try { const b = Number(localStorage.getItem('sunsetrider.demoBalance')); if (b > 0) this.balance = b; } catch { /* private mode */ }
    return {
      balance: { amount: this.balance, currency: launch.currency || 'USD' },
      config: { betLevels: BET_LEVELS, defaultBetLevel: API, minBet: BET_LEVELS[0], maxBet: BET_LEVELS.at(-1),
        jurisdiction: { socialCasino: launch.social, disabledTurbo: false, disabledSuperTurbo: false, disabledAutoplay: false, disabledBuyFeature: false } },
      round: null,
    };
  },
  async play(amount, mode) {
    const cost = Math.round(amount * MODES[mode].cost);
    if (cost > this.balance) { const e = new Error('Insufficient balance'); e.code = 'ERR_IPB'; throw e; }
    this.balance -= cost;
    let book = playRound(mode);
    // QA only (local demo): window.__force = 'run' | 'fs' | 'god' | 'big' | 'max' | 'burnout' | 'ramp' redraws until it matches
    // ('max' = a max-win round in the selected mode; with God Mode active that is about 1 in 240)
    const f = globalThis.__force;
    if (f) {
      const ok = b => f === 'run' ? b.events.some(e => e.type === 'riderRun') && !b.events.some(e => e.type === 'fsTrigger')
        : f === 'fs' ? b.events.some(e => e.type === 'fsTrigger')
        : f === 'god' ? b.events.some(e => e.type === 'godRide' || e.type === 'godMode')
        : f === 'big' ? b.payout >= 20 && !b.events.some(e => e.type === 'fsTrigger')
        : f === 'max' ? b.payout >= MAX_WIN
        : (f === 'burnout' || f === 'ramp' || f === 'corner' || f === 'snake' || f === 'row') ? b.events.some(e => e.type === 'riderRun' && e.route.kind === f) && !b.events.some(e => e.type === 'fsTrigger')
        : true;
      for (let i = 0; i < 300000 && !ok(book); i++) book = playRound(f === 'god' && !MODES[mode].buy ? 'god' : mode);
    }
    // like the Engine RGS: a 0x round is closed at once, only a winning round stays open until end-round
    this.round = { amount, mode, active: book.payout > 0, state: book.events, payoutMultiplier: book.payout, payout: Math.round(amount * book.payout) };
    this.save();
    return { balance: { amount: this.balance, currency: launch.currency }, round: this.round };
  },
  /**
   * Demo / showcase only (local wallet): a free round of `mode` without charging the balance.
   * pick: 'normal' = a regular round, 'best' = the biggest of `tries` rounds, 'max' = redraw until a max win.
   * Wins are still credited to the demo balance.
   */
  async simulate(amount, mode, { pick = 'normal', tries = 1000, force = null } = {}) {
    const draw = () => playRound(mode, Math.random, force);
    let book = draw();
    if (pick === 'best') for (let i = 1; i < tries; i++) { const b = draw(); if (b.payout > book.payout) book = b; }
    if (pick === 'max') for (let i = 0; i < 300000 && book.payout < MAX_WIN; i++) book = draw();
    if (pick === 'god') for (let i = 0; i < 5000 && !book.info.god; i++) book = draw();
    if (pick === 'near') for (let i = 0; i < 5000 && book.events[0].reach !== 5; i++) book = draw();   // God Ride out at the last reel
    this.round = { amount, mode, active: true, state: book.events, payoutMultiplier: book.payout, payout: Math.round(amount * book.payout), simulated: true };
    return { balance: { amount: this.balance, currency: launch.currency }, round: this.round };
  },
  async endRound() {
    if (this.round && this.round.active) { this.balance += this.round.payout; this.round.active = false; this.save(); }
    return { balance: { amount: this.balance, currency: launch.currency } };
  },
  async balanceOf() { return { balance: { amount: this.balance, currency: launch.currency } }; },
  async event() { return {}; },
  refill() { this.balance += 10_000 * API; this.save(); },
  save() { try { localStorage.setItem('sunsetrider.demoBalance', String(this.balance)); } catch { /* ignore */ } },
};

// ------------------------------------------------------------------ remote Engine RGS
function base() {
  const u = launch.rgsUrl;
  if (/^https?:\/\//.test(u)) return u.replace(/\/$/, '');
  return (/^(localhost|127\.)/.test(u) ? 'http://' : 'https://') + u.replace(/\/$/, '');
}
async function post(path, body) {
  const res = await fetch(base() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionID: launch.sessionID, ...body }) });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok || (data && data.error)) { const err = new Error((data && (data.message || data.error)) || `HTTP ${res.status}`); err.code = data && data.error; throw err; }
  return data;
}
/** replay data: { payoutMultiplier, costMultiplier, state } (state = the round's event list) */
export async function fetchReplay() {
  const r = replay;
  const res = await fetch(`${base()}/bet/replay/${encodeURIComponent(r.game)}/${encodeURIComponent(r.version)}/${encodeURIComponent(r.mode)}/${encodeURIComponent(r.event)}`);
  if (!res.ok) { const e = new Error(res.status === 404 ? 'This round could not be found.' : `HTTP ${res.status}`); e.status = res.status; throw e; }
  return res.json();
}

const remote = {
  authenticate: () => post('/wallet/authenticate', { language: launch.lang }),
  play: (amount, mode) => post('/wallet/play', { amount, mode }),
  endRound: () => post('/wallet/end-round', {}),
  balanceOf: () => post('/wallet/balance', {}),
  event: i => post('/bet/event', { event: String(i) }),
};

export const rgs = launch.rgsUrl ? remote : local;
export const isLocal = !launch.rgsUrl;
export const refillDemo = () => local.refill();
export const simulateDemo = (amount, mode, opts) => local.simulate(amount, mode, opts);

// Engine #219 / #273: symbol or code, the currency's own decimals (JPY 0, BTC 6, most 2), and never a
// rounded-away sub-unit amount: RGS amounts are micro-units, so up to 6 decimals are shown when needed
// (a 0.001 win on a 0.10 bet reads $0.001, a balance of 999.901 reads $999.901).
const SYMBOLS = { USD: '$', EUR: '€', GBP: '£', CAD: 'CA$', AUD: 'A$', JPY: '¥', BRL: 'R$', INR: '₹', MXN: 'MX$', TRY: '₺', SGD: 'SG$' };
const DECIMALS = { JPY: 0, KRW: 0, IDR: 0, VND: 0, CLP: 0, BTC: 6 };
const SOCIAL = { XSC: 'SC', XEC: 'SC', XGC: 'GC' };
/** a counting (in-between) amount rounded to the currency's own decimals, so roll-ups never flash extra digits */
export function quantize(units, currency = launch.currency) {
  const q = 10 ** (6 - (DECIMALS[(currency || 'USD').toUpperCase()] ?? 2));
  return Math.round(units / q) * q;
}
export function money(units, currency = launch.currency) {
  const code = (currency || 'USD').toUpperCase();
  const u = Math.round(Number(units) || 0);
  let d = DECIMALS[code] ?? 2;
  while (d < 6 && u % 10 ** (6 - d) !== 0) d++;
  const s = (u / API).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  // social casino currencies show SC / GC after the amount (never a $ prefix)
  if (SOCIAL[code] || launch.social) return s + ' ' + (SOCIAL[code] || 'SC');
  return SYMBOLS[code] ? SYMBOLS[code] + s : s + ' ' + code;
}
