// Social mode (stake.us, ?social=true): player-facing text must not use gambling terms. Engine's table of
// restricted phrases and replacements is applied to every visible string (Game Information, play menu,
// dialogs, toasts, canvas lettering). Code names (classes, ids, URLs) are never touched: socialize() only
// rewrites text nodes and the aria-label / title / alt attributes.
import { launch } from './rgs.js';

// longest phrases first so "bonus buy" wins over "buy"
const TABLE = [
  ['place your bets', 'come and play'], ['at the cost of', 'for'], ['cost of', 'can be played for'],
  ['bonus buys', 'bonuses'], ['bonus buy', 'bonus'], ['buy bonus', 'get bonus'], ['total bet', 'total play'],
  ['pays out', 'wins'], ['paid out', 'won'], ['pay out', 'win'], ['win feature', 'play feature'],
  ['paytables', 'win tables'], ['paytable', 'win table'], ['payouts', 'wins'], ['payout', 'win'],
  ['betting', 'playing'], ['bets', 'plays'], ['bet', 'play'],
  ['bought', 'instantly triggered'], ['buys', 'plays'], ['buy', 'play'],
  ['purchases', 'plays'], ['purchase', 'play'], ['payer', 'winner'], ['pays', 'wins'], ['paid', 'won'], ['pay', 'win'],
  ['wagers', 'plays'], ['wager', 'play'], ['gamble', 'play'], ['stake', 'play amount'], ['rebet', 'respin'],
  ['cash', 'coins'], ['money', 'coins'], ['credits', 'balance'], ['credit', 'balance'], ['currency', 'token'],
  ['deposit', 'get coins'], ['withdraw', 'redeem'], ['funds', 'balance'], ['fund', 'balance'],
];
const RX = new RegExp(`\\b(${TABLE.map(([a]) => a.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi');
const MAP = new Map(TABLE.map(([a, b]) => [a, b]));
const keepCase = (src, rep) => src === src.toUpperCase() ? rep.toUpperCase() : src[0] === src[0].toUpperCase() ? rep[0].toUpperCase() + rep.slice(1) : rep;

/** social wording for one string (unchanged outside social mode) */
export function sw(text) {
  if (!launch.social || typeof text !== 'string') return text;
  return text.replace(RX, m => keepCase(m, MAP.get(m.toLowerCase().replace(/\s+/g, ' ')) || m));
}

/** rewrite the visible text of a DOM subtree for social mode */
export function socialize(root) {
  if (!launch.social || !root) return root;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) n.nodeValue = sw(n.nodeValue);
  root.querySelectorAll?.('[aria-label],[title],[alt]').forEach(el => {
    for (const a of ['aria-label', 'title', 'alt']) if (el.hasAttribute(a)) el.setAttribute(a, sw(el.getAttribute(a)));
  });
  return root;
}
