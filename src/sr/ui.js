// DOM dialogs in the Neo Studios style: Game Information and the play-mode (buy) menu, plus toast and clock.
import { PAYS, MODES, MAX_WIN, RTP, NITRO, DONUT, SYMBOL_KEYS, SYMBOL_NAMES, CFG, WORD } from './math.js';
import HUD_FRAMES from '../../assets/studio/hud-frames.js';
import { sw, socialize } from './social.js';

// ------------------------------------------------------------------ Game Information pictures
// spinbar icons straight from the HUD atlas (the same art as the buttons)
const HUD_SHEET = new URL('../../assets/studio/neo-hud-sunset.png', import.meta.url).href;
const hudIcon = (name, size = 52) => {
  const f = HUD_FRAMES[name]?.frame; if (!f) return '';
  const k = size / Math.max(f.w, f.h);
  return `<span class="hud-icon" style="width:${size}px;height:${size}px"><i style="width:${f.w}px;height:${f.h}px;background:url(${HUD_SHEET}) ${-f.x}px ${-f.y}px;transform:translate(-50%,-50%) scale(${k})"></i></span>`;
};
/**
 * Small board diagram of a Rider Run route (6x4): route cells tinted, wilds as gold chips with their
 * multiplier, the bike at the start, plus the special part of each route (drift, jump, donut, nitro).
 */
function routeSvg(kind) {
  const W = 34, H = 30, G = 3, X = c => 6 + c * (W + G), Y = r => 6 + r * (H + G);
  const cells = [], path = [], wilds = [], extra = [];
  let bike = [0, 1], pts = [];
  const chip = (c, r, m, color = '#ffc23a') => wilds.push(`<g><rect x="${X(c) + 3}" y="${Y(r) + 3}" width="${W - 6}" height="${H - 6}" rx="6" fill="${color}" stroke="#5a2600" stroke-width="2"/><text x="${X(c) + W / 2}" y="${Y(r) + H / 2 + 5}" text-anchor="middle" font-family="Unbounded,Rubik,Arial" font-weight="900" font-size="13" fill="#5a2600">${m}x</text></g>`);
  const mid = (c, r) => `${X(c) + W / 2},${Y(r) + H / 2}`;
  if (kind === 'row') { pts = [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]; [[0, 1], [2, 1], [3, 1], [5, 1]].forEach(([c, r]) => chip(c, r, 1)); }
  if (kind === 'corner') { pts = [[0, 2], [1, 2], [2, 2], [3, 2], [3, 1], [3, 0]]; bike = [0, 2]; [[0, 2], [2, 2], [3, 1]].forEach(([c, r]) => chip(c, r, 1)); chip(4, 3, 1, '#ffe07a'); extra.push(`<path d="M${X(3) + W / 2} ${Y(2) + H / 2} q 26 8 34 38" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 4"/>`); }
  if (kind === 'snake') { pts = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [2, 3], [3, 3], [4, 3], [5, 3]]; bike = [0, 0]; [[0, 0], [2, 1], [2, 3], [4, 3]].forEach(([c, r]) => chip(c, r, 1)); chip(3, 0, 1, '#ffe07a'); chip(1, 3, 1, '#ffe07a'); }
  if (kind === 'ramp') { pts = [[0, 2], [1, 2]]; bike = [0, 2]; chip(0, 2, 1); chip(4, 2, 1); [[4, 1], [4, 3], [5, 2], [3, 2]].forEach(([c, r]) => chip(c, r, 1)); extra.push(`<path d="M${X(1) + W / 2} ${Y(2) + H / 2} Q ${X(2.5) + W / 2} ${Y(-0.2)} ${X(4) + W / 2} ${Y(2) + H / 2}" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="6 5"/>`); pts.push([4, 2], [5, 2]); }
  if (kind === 'burnout') { pts = [[0, 1], [1, 1], [2, 1]]; [[0, 1]].forEach(([c, r]) => chip(c, r, 1)); [[2, 1], [3, 1], [2, 2], [3, 2]].forEach(([c, r]) => chip(c, r, 4, '#ff8a2a')); chip(1, 2, 1); chip(4, 0, 1); extra.push(`<circle cx="${X(3)}" cy="${Y(2)}" r="44" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="5 5"/>`); }
  if (kind === 'nitro') { pts = [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]; chip(0, 1, 1); chip(1, 1, 1); chip(3, 1, 2); chip(5, 1, 2); extra.push(`<image href="assets/img/fx/flame.webp" x="${X(2) + 4}" y="${Y(1) - 2}" width="${W - 8}" height="${H + 4}"/>`); }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) cells.push(`<rect x="${X(c)}" y="${Y(r)}" width="${W}" height="${H}" rx="5" fill="#ffffff10"/>`);
  for (const [c, r] of pts) path.push(`<rect x="${X(c)}" y="${Y(r)}" width="${W}" height="${H}" rx="5" fill="#ffb02e40"/>`);
  const line = kind === 'ramp' ? `<polyline points="${mid(0, 2)} ${mid(1, 2)}" fill="none" stroke="#ffd36b" stroke-width="3"/><polyline points="${mid(4, 2)} ${mid(5, 2)}" fill="none" stroke="#ffd36b" stroke-width="3"/>`
    : `<polyline points="${pts.map(([c, r]) => mid(c, r)).join(' ')}" fill="none" stroke="#ffd36b" stroke-width="3" stroke-linejoin="round"/>`;
  const bx = X(bike[0]) + W / 2, by = Y(bike[1]) + H / 2;
  const bikeImg = `<image href="assets/img/bike/full.webp" x="${bx - 9}" y="${by - 18.5}" width="18" height="37" transform="rotate(${kind === 'snake' || kind === 'row' || kind === 'nitro' || kind === 'burnout' || kind === 'ramp' || kind === 'corner' ? 90 : 0} ${bx} ${by})"/>`;
  return `<svg class="route-svg" viewBox="0 0 ${X(6) + 3} ${Y(4) + 3}" role="img" aria-label="${kind} route">${cells.join('')}${path.join('')}${line}${extra.join('')}${wilds.join('')}${bikeImg}</svg>`;
}
const fsRow = (n, epic = false) => `<span class="fs-row">${Array.from({ length: n }, () => `<img src="assets/img/sym/${epic ? 'fs_epic' : 'fs'}.webp" alt="">`).join('')}</span>`;
const wordRow = () => `<span class="fs-row word">${WORD.map(l => `<img src="assets/img/letters/${l}.webp" alt="${l}">`).join('')}</span>`;


const $ = id => document.getElementById(id);
const closeIcon = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3l14 14M17 3L3 17" fill="none" stroke-linecap="round"/></svg>';
const img = k => `assets/img/sym/${k}.webp`;
export const RTP_TEXT = '96.70%';
const speakerIcon = off => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>${off
  ? '<path d="M16.5 9.5l5 5M21.5 9.5l-5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'
  : '<path d="M16 8.5a5 5 0 0 1 0 7M18.6 6a8.6 8.6 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'}</svg>`;

/** always-visible sound on/off button (top right), in the game and in Bet Replay */
export function mountSoundToggle({ isMuted, setMuted }) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'sound-toggle';
  const draw = () => { const off = isMuted(); b.innerHTML = speakerIcon(off); b.setAttribute('aria-label', off ? 'Sound off. Turn sound on' : 'Sound on. Turn sound off'); b.setAttribute('aria-pressed', String(off)); b.classList.toggle('off', off); };
  b.onclick = e => { e.stopPropagation(); setMuted(!isMuted()); draw(); };
  b.addEventListener('pointerdown', e => e.stopPropagation());
  draw();
  document.body.appendChild(b);
  return b;
}

export function toast(text, ms = 2600) {
  const t = $('toast');
  t.textContent = sw(text); t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), ms);
}

export function startClock() {
  const c = $('clock');
  const tick = () => { const d = new Date(); c.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  tick(); const id = setInterval(tick, 10000);
  return () => clearInterval(id);
}

// ------------------------------------------------------------------ Game Information
export function openInfo({ bet, fmt, social, showRtp = true, onClose }) {
  const wrap = document.createElement('div');
  wrap.className = 'info-overlay';
  const word = social ? 'play' : 'bet';
  const payCard = s => `<div class="pay-card"><img src="${img(SYMBOL_KEYS[s])}" alt="${SYMBOL_NAMES[s]}"><ul>${[3, 2, 1, 0].map(i => `<li><b>${i + 3}</b> ${fmt(PAYS[s][i] * bet)}</li>`).join('')}</ul></div>`;
  wrap.innerHTML = `
  <div class="dialog" role="dialog" aria-modal="true" aria-label="Game information">
    <div class="dialog-header"><h1>SUNSET RIDER</h1><button class="close" aria-label="Close">${closeIcon}</button></div>
    <div class="content">
      <section><h2>How to win</h2>
        <p>6 reels, 4 rows and 4,096 ways. Match the same symbol on 3 or more adjacent reels starting from the leftmost reel. Symbols can be on any row. Each way pays the value below per way, for your current ${word} amount.</p>
        <p>Wilds substitute for every symbol except FS. Every wild shows a multiplier (1x to 24x). A way uses the highest wild multiplier it passes through. Ways made only of wilds pay once, as Trophy. Symbols can land in short stacks.</p>
      </section>
      <section><h2>Paytable</h2><div class="pay-grid">${[8, 7, 6, 5, 4, 3, 2, 1, 0].map(payCard).join('')}</div>
        <p class="note">Values are per way at the current ${word} amount (${fmt(bet)}). Wins on different symbols and ways are added together.</p></section>
      <section><h2>Rider Run</h2>
        <div class="special-card"><img src="assets/img/bike/full.webp" alt=""><div><h3>The bike builds the win</h3><p>Any base spin can start a Rider Run. A route lights up and the top-view bike drives it across the reels, leaving tyre tracks and dropping wilds on the cells it passes.</p></div></div>
        <div class="tiers routes">
          <article>${routeSvg('row')}<h3>Straight</h3><p>Straight sections drop wilds along the route.</p></article>
          <article>${routeSvg('corner')}<h3>Drift</h3><p>Drifting around a corner flings an extra wild outside the corner.</p></article>
          <article>${routeSvg('snake')}<h3>Snake</h3><p>Two drifts in one route: across, down a reel and across again, with a drift wild at each turn.</p></article>
          <article>${routeSvg('ramp')}<h3>Ramp</h3><p>The bike jumps over 1 or 2 reels and lands in a small cluster of wilds.</p></article>
          <article>${routeSvg('burnout')}<h3>Burnout</h3><p>The rider stops and spins a big donut over a 2x2 block: all four symbols become boosted wilds (${DONUT.base[0]}x up to ${DONUT.god.at(-1)}x) and some cells around the block turn wild too.</p></article>
          <article>${routeSvg('nitro')}<h3>Nitro</h3><p>A Nitro pickup raises the multiplier of every wild dropped afterwards: ${NITRO.map(n => n + 'x').join(' → ')}.</p></article>
        </div>
      </section>
      <section><h2>Free spins: Sunset Run</h2>
        <div class="special-card"><img src="${img('fs')}" alt="FS"><div><h3>3, 4 or 5+ FS</h3><p>FS land in the base game only, at most one per reel. Every bonus has ${CFG.tiers.normal.spins} free spins with a Rider Run on a new route each spin, and the Nitro level carries through the whole bonus. Bought bonuses play exactly like the ones you land.</p></div></div>
        <div class="tiers bonus-tiers">
          <article>${fsRow(3)}<h3>Sunset Run (3 FS)</h3><p>${CFG.tiers.normal.spins} free spins, Nitro starts at x${NITRO[CFG.tiers.normal.level]}.</p></article>
          <article>${fsRow(4)}<h3>Super Sunset Run (4 FS)</h3><p>${CFG.tiers.super.spins} free spins, Nitro starts at x${NITRO[CFG.tiers.super.level]}, the S of S-U-N-S-E-T already collected and sometimes two routes in one spin.</p></article>
          <article>${fsRow(5, true)}<h3>Hidden Epic Bonus (5+ FS)</h3><p>${CFG.tiers.hidden.spins} free spins, Nitro starts at x${NITRO[CFG.tiers.hidden.level]}, the best routes (more ramps and burnouts), S-U already collected and two routes in one spin more often. Only from 5+ FS or the Mystery Run.</p></article>
          <article><span class="fs-row"><img src="assets/img/fx/fuel.webp" alt=""></span><h3>Fuel cans</h3><p>+2 free spins when the bike drives over one (up to ${CFG.free.maxSpins} spins in total).</p></article>
          <article><span class="fs-row"><img src="assets/img/fx/flag.webp" alt=""></span><h3>Upgrade signs</h3><p>Better routes for the rest of the bonus: more snakes, ramps and burnouts.</p></article>
          <article>${wordRow()}<h3>S-U-N-S-E-T</h3><p>Letters sit on the route. Collect all six to unlock the Golden Hour: ${CFG.god.spins} final spins after the free spins.</p></article>
        </div>
      </section>
      <section><h2>Golden Hour</h2>
        <div class="special-card"><img src="assets/img/wild/d8.webp" alt=""><div><h3>${CFG.god.spins} final spins</h3><p>Collect S-U-N-S-E-T in any free spins bonus and the Golden Hour starts when the free spins are over: ${CFG.god.spins} more spins with longer routes (often two per spin), Nitro at x${NITRO[CFG.god.minLevel]} or higher, bigger burnouts, and every wild created stays sticky until the end. The bigger the bonus, the more letters you start with.</p></div></div>
      </section>
      <section><h2>God Mode</h2>
        <div class="special-card">${wordRow()}<div><h3>One spin, max win or nothing</h3><p>God Mode is its own play mode (${MODES.god.cost.toLocaleString('en-US')}x the ${word} amount) and plays one special spin. Only letters are on the reels: S on reel 1, U on reel 2, N, S, E and T on reel 6. Every row is a road. The reels stop one after the other: a road stays in while every reel stops with its letter on it, and a road that misses a letter is out (no more letters land on it). A road that reads S-U-N gets a rider, who rides on with every letter that lands and goes down where one is missing.</p></div></div>
        <p>A road that lands all six letters spells S-U-N-S-E-T and its rider rides off the board: that is the maximum win, ${MAX_WIN.toLocaleString('en-US')}x the ${word} amount. Any other result gives no win. About 1 in ${Math.round(MAX_WIN / (RTP * MODES.god.cost))} God Mode spins spell the word.</p>
      </section>
      <section><h2>Play modes</h2>
        <table><thead><tr><th>Mode</th><th>Price (x ${word} amount)</th><th>What it does</th></tr></thead><tbody>
          <tr><td>Base game</td><td class="symbol-payout">1x<br>${fmt(bet)}</td><td>Normal spins.</td></tr>
${BUY_MODES.map(m => `          <tr><td>${MODES[m].title}</td><td class="symbol-payout">${MODES[m].cost.toLocaleString('en-US')}x<br>${fmt(bet * MODES[m].cost)}</td><td>${DESC[m]}</td></tr>`).join('')}
        </tbody></table>
        <p class="note">A selected mode stays active for every spin until you disable it with the mode button.</p>
      </section>
      <section><h2>Maximum win and return</h2>
        <p>The maximum win is ${MAX_WIN.toLocaleString('en-US')}x the ${word} amount. A round ends as soon as it reaches the maximum win.</p>
        <p>${showRtp ? `Theoretical return to player: ${RTP_TEXT} in every mode. ` : ''}Bought bonuses play exactly like bonuses won in the base game.</p>
        <p>Malfunction voids all wins and plays. A consistent internet connection is required. In the event of a disconnection, reload the game to finish any uncompleted rounds. The expected return is calculated over many plays. The game display is not representative of any physical device and is for illustrative purposes only. Winnings are settled according to the amount received from the Remote Game Server and not from events within the web browser. TM and © 2026 Engine.</p>
      </section>
      <section><h2>Controls</h2>
        <ul class="control-list">
          <li class="control-item"><div>${hudIcon('hud_spin')}</div><div><h3>Spin</h3><p>Starts a round. Tap it (or the reels) again during a spin to stop the reels at once and play the rest of that spin fast. Space bar also spins. Bought bonuses also spin in, land their FS and then wait on the bonus screen until you start them.</p></div></li>
          <li class="control-item"><div>${hudIcon('hud_turbo')}</div><div><h3>Turbo</h3><p>Switches between normal, turbo and super turbo speed.</p></div></li>
          <li class="control-item"><div>${hudIcon('hud_auto')}</div><div><h3>Autoplay</h3><p>Plays the selected number of rounds. It stops when a bonus starts or when you press stop.</p></div></li>
          <li class="control-item"><div><span class="icon-pair">${hudIcon('hud_down', 34)}${hudIcon('hud_up', 34)}</span></div><div><h3>${social ? 'Play' : 'Bet'} amount</h3><p>Use the arrows or tap the amount to choose from the list.</p></div></li>
          <li class="control-item"><div>${hudIcon('hud_logo')}</div><div><h3>Mode button</h3><p>Opens the play modes. While a mode is active it shows DISABLE.</p></div></li>
          <li class="control-item"><div>${hudIcon('hud_settings')}</div><div><h3>Menu</h3><p>Game information, paytable and the music and sound volume.</p></div></li>
          <li class="control-item"><div><span class="sound-icon">${speakerIcon(false)}</span></div><div><h3>Sound</h3><p>The speaker button at the top right turns all music and sound effects off or back on, in the base game, bonuses and win screens. The menu also has separate music and sound volume sliders.</p></div></li>
          <li class="control-item"><div><span class="skip-icon">SKIP</span></div><div><h3>Skip bonus</h3><p>During free spins, jumps to the end of the bonus. The result stays the same.</p></div></li>
        </ul>
      </section>
    </div>
  </div>`;
  document.body.appendChild(socialize(wrap));
  const close = () => { wrap.remove(); window.removeEventListener('keydown', key); onClose && onClose(); };
  const key = e => { if (e.key === 'Escape') close(); };
  wrap.querySelector('.close').onclick = close;
  wrap.addEventListener('pointerdown', e => { if (e.target === wrap) close(); });
  window.addEventListener('keydown', key);
  return close;
}

// ------------------------------------------------------------------ play modes (buy menu)
const BUY_MODES = ['boost', 'superboost', 'ride2', 'ride3', 'bonus', 'super', 'mystery', 'god'];
const up = n => `<img src="assets/img/fx/flame.webp" style="width:34px;left:${118 + n}px;top:${62 - n}px">`;
const ART = {
  boost: `<div class="stack"><img src="${img('fs')}" style="left:36px">${up(0)}</div>`,
  superboost: `<div class="stack"><img src="${img('fs')}" style="left:22px">${up(-8)}${up(10)}</div>`,
  ride2: `<div class="stack"><img src="assets/img/bike/full.webp" style="width:40px;left:44px;top:0"><img src="assets/img/bike/full.webp" style="width:40px;left:92px;top:10px"><img src="assets/img/wild/d2.webp" style="width:40px;left:14px;top:60px"><img src="assets/img/wild/dx.webp" style="width:30px;left:50px;top:74px"></div>`,
  ride3: `<div class="stack"><img src="assets/img/bike/full.webp" style="width:37px;left:26px;top:4px"><img src="assets/img/bike/full.webp" style="width:37px;left:70px;top:0"><img src="assets/img/bike/full.webp" style="width:37px;left:114px;top:8px"><img src="assets/img/wild/d4.webp" style="width:40px;left:14px;top:62px"><img src="assets/img/wild/dx.webp" style="width:30px;left:50px;top:76px"></div>`,
  bonus: `<img src="${img('fs')}" alt="">`,
  super: `<div class="stack"><img src="${img('fs')}" style="left:10px"><img src="${img('fs')}" style="left:62px;top:0"><img src="assets/img/fx/flame.webp" style="width:44px;left:118px;top:58px"></div>`,
  mystery: `<div class="stack"><img src="${img('fs')}" style="left:8px;top:16px;opacity:.75"><img src="${img('fs_epic')}" style="left:66px;top:4px"><img src="assets/img/letters/S.webp" style="width:34px;left:122px;top:66px"></div>`,
  god: `<div class="stack">${WORD.map((l, i) => `<img src="assets/img/letters/${l}.webp" style="width:28px;left:${i * 28.5}px;top:6px">`).join('')}<img src="assets/img/bike/full.webp" style="width:42px;left:64px;top:30px;transform:rotate(90deg)"></div>`,
};
const DESC = {
  boost: 'Many more FS on the reels: a much better chance to start a bonus on every spin.',
  superboost: '3 or 4 FS start a Super Sunset Run, 5+ FS the Hidden Epic Bonus. No normal Sunset Run in this mode.',
  ride2: 'A Rider Run on every spin with 2 different routes (sometimes 3). FS can still trigger a bonus.',
  ride3: 'A Rider Run on every spin with 3 different routes (sometimes 4). FS can still trigger a bonus.',
  bonus: `Starts the Sunset Run: ${CFG.tiers.normal.spins} free spins with a Rider Run on every spin. Nitro carries over.`,
  super: `Starts the Super Sunset Run: ${CFG.tiers.super.spins} free spins from Nitro x${NITRO[CFG.tiers.super.level]} with the S already collected.`,
  mystery: `Lands 3, 4 or 5 FS for you: ${CFG.mystery[0]}% Sunset Run, ${CFG.mystery[1]}% Super Sunset Run, ${CFG.mystery[2]}% Hidden Epic Bonus.`,
  god: `One spin. Only S-U-N-S-E-T letters land. A full row is the ${MAX_WIN.toLocaleString('en-US')}x max win, anything else is no win.`,
};

export function openBuy({ state, fmt, onActivate, onBet, onClose }) {
  const wrap = document.createElement('div');
  wrap.className = 'neo-buy-overlay';
  const modes = BUY_MODES;
  wrap.innerHTML = `
    <div class="neo-buy-dialog" role="dialog" aria-modal="true" aria-label="Play modes">
      <button class="close" aria-label="Close">${closeIcon}</button>
      <div class="grid">${modes.map(m => `
        <div class="buy-card ${state.mode === m ? 'active' : ''}" data-mode="${m}">
          <h2>${MODES[m].title}</h2>
          <p class="desc">${MODES[m].cost}x base ${state.social ? 'play' : 'bet'} amount. ${DESC[m]}</p>
          <div class="art">${ART[m]}</div>
          <div class="price" data-price="${m}"></div>
          <button class="action ${state.mode === m ? 'disable' : ''}" data-act="${m}">${state.mode === m ? 'DISABLE' : 'ACTIVATE'}</button>
        </div>`).join('')}</div>
    </div>
    <div class="neo-buy-bar"><div><small>BALANCE</small><b data-bal></b></div>
      <div class="bet"><div><small>${state.social ? 'PLAY' : 'BET'}</small><b data-bet></b></div>
        <div class="arrows"><button data-up aria-label="Increase"><svg viewBox="0 0 26 16"><path d="M13 1 25 15H1z"/></svg></button><button data-down aria-label="Decrease"><svg viewBox="0 0 26 16"><path d="M13 15 25 1H1z"/></svg></button></div></div></div>`;
  document.body.appendChild(socialize(wrap));
  const refresh = () => {
    const s = state;
    wrap.querySelector('[data-bal]').textContent = fmt(s.balance);
    wrap.querySelector('[data-bet]').textContent = fmt(s.bet);
    for (const m of modes) {
      wrap.querySelector(`[data-price="${m}"]`).textContent = fmt(s.bet * MODES[m].cost);
      const b = wrap.querySelector(`[data-act="${m}"]`);
      b.disabled = s.mode !== m && s.bet * MODES[m].cost > s.balance;
    }
    wrap.querySelector('[data-up]').disabled = !s.canInc;
    wrap.querySelector('[data-down]').disabled = !s.canDec;
  };
  refresh();
  const close = () => { wrap.remove(); window.removeEventListener('keydown', key); onClose && onClose(); };
  const key = e => { if (e.key === 'Escape') close(); };
  window.addEventListener('keydown', key);
  wrap.querySelector('.close').onclick = close;
  wrap.addEventListener('pointerdown', e => { if (e.target === wrap) close(); });
  wrap.querySelector('[data-up]').onclick = () => { onBet(1); refresh(); };
  wrap.querySelector('[data-down]').onclick = () => { onBet(-1); refresh(); };
  wrap.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
    const m = b.dataset.act;
    if (state.mode === m) { onActivate('base'); close(); return; }
    confirmMode(m, state, fmt, () => { onActivate(m); close(); });
  });
  return { close, refresh };
}

function confirmMode(m, state, fmt, ok) {
  const w = document.createElement('div');
  w.className = 'neo-buy-confirm';
  w.innerHTML = `<div class="panel" role="dialog" aria-modal="true"><h3>${MODES[m].title.toUpperCase()}</h3>
    <p>${DESC[m]}</p><p><b>${fmt(state.bet * MODES[m].cost)}</b> per round.</p>
    <p class="note">Stays active for each spin until you disable it.</p>
    <div class="row"><button data-no>CANCEL</button><button class="primary" data-yes>ACTIVATE</button></div></div>`;
  document.body.appendChild(socialize(w));
  w.querySelector('[data-no]').onclick = () => w.remove();
  w.querySelector('[data-yes]').onclick = () => { w.remove(); ok(); };
  w.addEventListener('pointerdown', e => { if (e.target === w) w.remove(); });
}

// ------------------------------------------------------------------ simulate panel (demo wallet only)
/**
 * Showcase buttons for reviewers: play a free round of a feature on demand. "Biggest of N" draws N
 * rounds and plays the best one; MAX WIN redraws God Mode until it hits the max win (about 1 in 26).
 */
export function mountSimPanel(run, isBusy) {
  const SIMS = [
    { label: 'Super Sunset Run', mode: 'super', opts: { pick: 'normal' } },
    { label: 'Super Run · biggest of 1500', mode: 'super', opts: { pick: 'best', tries: 1500 } },
    { label: 'Hidden Epic Bonus', mode: 'mystery', opts: { pick: 'normal', force: { tier: 'hidden' } } },
    { label: 'Hidden Epic · biggest of 300', mode: 'mystery', opts: { pick: 'best', tries: 300, force: { tier: 'hidden' } } },
    { label: 'God Mode', mode: 'god', opts: { pick: 'normal' } },
    { label: 'God Mode · near miss', mode: 'god', opts: { pick: 'near' } },
    { label: 'God Mode · MAX WIN', mode: 'god', opts: { pick: 'max' }, hot: true },
  ];
  const wrap = document.createElement('div');
  wrap.className = 'sim-panel';
  wrap.innerHTML = `<button class="sim-toggle" aria-expanded="false">SIMULATE <span>▾</span></button>
    <div class="sim-list" hidden>
      <p>Free demo rounds at the current bet. Wins go to the demo balance.</p>
      ${SIMS.map((s, i) => `<button class="sim-btn${s.hot ? ' hot' : ''}" data-i="${i}">${s.label}</button>`).join('')}
      <p class="sim-note">The ${MAX_WIN.toLocaleString('en-US')}x max win can happen in every mode, most often in God Mode.</p>
    </div>`;
  document.body.appendChild(socialize(wrap));
  const list = wrap.querySelector('.sim-list'), toggle = wrap.querySelector('.sim-toggle');
  const setOpen = open => { list.hidden = !open; toggle.setAttribute('aria-expanded', String(open)); toggle.querySelector('span').textContent = open ? '▴' : '▾'; };
  toggle.onclick = () => setOpen(list.hidden);
  wrap.querySelectorAll('.sim-btn').forEach(b => b.onclick = () => {
    if (isBusy()) { toast('Wait for the current round to finish.'); return; }
    const s = SIMS[+b.dataset.i];
    setOpen(false);
    run(s.mode, s.opts, s.label);
  });
  // keep it out of the way during rounds
  setInterval(() => { wrap.classList.toggle('busy', isBusy()); }, 250);
}
