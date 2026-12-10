// A round, as sunsetrider plays it (its src/main.js): the RGS (sr/rgs.js; the local demo wallet runs sr/math.js in the browser) answers a play
// with the round's events, and they're shown one after another: the reels land (reveal), the bike rides its route and drops wilds (riderRun),
// the wins pop (winInfo), the scatters call the free spins (fsTrigger) ... Its bottom bar (sr/studio-hud.js), bonus buy and game info
// (sr/ui.js) are sunsetrider's, as they are. God Ride lands its letters using the reel layout from the round.
import { rgs, money, quantize, API, launch } from './sr/rgs.js'
import { MODES, MAX_WIN, WORD } from './sr/math.js'
import { mountStudioHUD, bonusSkip } from './sr/studio-hud.js'
import { openBuy, openInfo, toast } from './sr/ui.js'
import { sfx, music, duck, heartbeat, setVolume } from './sr/sound.js'

/** the win screens: from how many × the bet each starts (Figma's SMALL / BIG / SUPER / EPIC / MAX WIN) */
export const TIERS = [
  { key: 'small', at: 2 }, { key: 'big', at: 12 }, { key: 'super', at: 30 }, { key: 'epic', at: 75 }, { key: 'max', at: MAX_WIN },
]
export const tierOf = (x) => TIERS.findLast((t) => x >= t.at)?.key ?? null
const WIN_SCREEN_AT = 12 // a base game round's own win screen: from BIG WIN up (SMALL only closes a bonus)
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

export class Game {
  /** scene: () => the scene, once it's up; ui: { bigWin(x, units) → promise, freeSpins(spins) → promise, mode(m) } */
  constructor(scene, ui) {
    this.scene = scene
    this.ui = ui
    this.balance = 0
    this.levels = [API]
    this.bet = API
    this.mode = 'base'
    this.turbo = 'off'
    this.auto = 0
    this.busy = false
    this.win = this.spinWin = 0
    this.freeLeft = 0
    this.inBonus = false
    this.music = this.sfx = 100
    this.infoOpen = this.buyOpen = false
    this.hudHidden = false
  }
  async start() {
    const auth = await rgs.authenticate()
    const cfg = auth.config || {}
    this.levels = [...new Set((cfg.betLevels || []).map(Number).filter((v) => v > 0))].sort((a, b) => a - b)
    if (!this.levels.length) this.levels = [API]
    const want = Number(cfg.defaultBetLevel) || this.levels[0]
    this.bet = this.levels.reduce((b, v) => (Math.abs(v - want) < Math.abs(b - want) ? v : b), this.levels[0])
    this.jur = cfg.jurisdiction || {}
    if (this.jur.socialCasino) launch.social = true
    if (!launch.currency && auth.balance?.currency) launch.currency = auth.balance.currency
    this.balance = auth.balance.amount
    setVolume(this.music, this.sfx)
  }

  // ---- the bottom bar ----
  state() {
    const cost = MODES[this.mode].cost, i = this.levels.indexOf(this.bet)
    return {
      balance: money(this.balance), win: money(this.win), spinWin: money(this.spinWin),
      freeSpins: this.freeLeft, bet: money(Math.round(this.bet * cost)), baseBet: this.bet,
      modeTitle: this.mode !== 'base' ? MODES[this.mode].title.toUpperCase() : '', modeKey: this.mode,
      social: launch.social, shopDisabled: this.busy || !!this.jur?.disabledBuyFeature, turbo: this.turbo, turboDisabled: !!this.jur?.disabledTurbo,
      spinDisabled: this.inBonus, running: this.auto > 0, roundActive: this.busy, autoCount: this.auto, autoChoice: 0,
      autoDisabled: !!this.jur?.disabledAutoplay || (this.busy && !this.auto), canInc: !this.busy && i < this.levels.length - 1, canDec: !this.busy && i > 0,
      betDisabled: this.busy, levels: this.levels, levelLabels: this.levels.map((l) => money(l)),
      music: this.music, sfx: this.sfx, infoOpen: this.infoOpen, buyOpen: this.buyOpen, replayHidden: this.hudHidden,
    }
  }
  mountHud(bonus = false) {
    this.unmountHud?.()
    this.unmountHud = mountStudioHUD({
      getState: () => this.state(),
      spin: () => this.press(),
      adjust: (d) => this.adjust(d),
      setBet: (v) => { if (!this.busy) this.bet = v },
      turbo: () => (this.turbo = this.turbo === 'off' ? 'turbo' : this.turbo === 'turbo' ? 'superturbo' : 'off'),
      chooseAuto: (v) => { this.auto = v; if (!this.busy) this.press() },
      stopAuto: () => (this.auto = 0),
      info: () => this.openInfo(),
      shop: () => this.openShop(),
      disable: () => { if (!this.busy) this.mode = 'base' },
      music: (v) => setVolume((this.music = v), this.sfx),
      sfx: (v) => setVolume(this.music, (this.sfx = v)),
    }, { bonus })
  }
  unmount() { this.unmountHud?.(); this.unmountHud = null; this.buy?.close?.() }
  adjust(d) {
    if (this.busy) return
    const i = this.levels.indexOf(this.bet)
    this.bet = this.levels[Math.max(0, Math.min(this.levels.length - 1, i + d))]
  }
  openInfo(onClose) {
    if (this.infoOpen) return
    this.infoOpen = true
    openInfo({ bet: this.bet, fmt: (x) => money(Math.round(x)), social: launch.social, showRtp: this.jur?.displayRTP !== false, onClose: () => ((this.infoOpen = false), onClose?.()) })
  }
  openShop(onClose) {
    if (this.busy || this.buyOpen) return
    this.buyOpen = true
    const self = this
    const state = { get mode() { return self.mode }, get bet() { return self.bet }, get balance() { return self.balance }, get canInc() { return self.levels.indexOf(self.bet) < self.levels.length - 1 }, get canDec() { return self.levels.indexOf(self.bet) > 0 }, social: launch.social }
    this.buy = openBuy({ state, fmt: (u) => money(Math.round(u)), onActivate: (m) => (this.mode = m), onBet: (d) => this.adjust(d), onClose: () => ((this.buyOpen = false), (this.buy = null), onClose?.()) })
  }
  get fast() { return this.turbo !== 'off' }
  /** the turbo as the reels take it: 0 off, 1 turbo, 2 super turbo */
  get level() { return ['off', 'turbo', 'superturbo'].indexOf(this.turbo) }

  // ---- a round ----
  /** tap to skip: a tap on the game while a round plays hurries it on (the reels stop at once, the ride and the wins run fast) */
  skip() {
    const sc = this.scene()
    if (sc && this.busy) sc.hurry()
  }
  /** the spin button: a round, or (in one) on with it */
  press() {
    const sc = this.scene()
    if (!sc) return
    if (this.busy) return sc.hurry()
    this.round().catch((e) => (console.error(e), toast(e.message || 'Something went wrong'), (this.busy = false), (this.auto = 0)))
  }
  async round() {
    const sc = this.scene(), cost = Math.round(this.bet * MODES[this.mode].cost)
    if (cost > this.balance) return ((this.auto = 0), toast('Insufficient balance'))
    this.busy = true
    this.win = this.spinWin = 0
    if (this.auto > 0 && this.auto < 9999) this.auto--
    sc.spin({ turbo: this.level })
    let r
    try { r = await rgs.play(this.bet, this.mode) } catch (e) {
      // (the reels stop on what they show)
      sc.land(sc.board)
      this.busy = false
      this.auto = 0
      return toast(e.code === 'ERR_IPB' ? 'Insufficient balance' : e.message)
    }
    this.balance = r.balance.amount
    this.roundBet = r.round.amount ?? this.bet
    await this.play(r.round.state)
    if (r.round.active !== false && Number(r.round.payoutMultiplier) > 0) {
      try { this.balance = (await rgs.endRound()).balance.amount } catch (e) { toast('Round could not be closed: ' + e.message) }
    }
    this.busy = false
    if (this.auto > 0 && !this.infoOpen && !this.buyOpen) setTimeout(() => this.auto > 0 && !this.busy && this.press(), this.fast ? 250 : 600)
  }
  /** the round's events, shown in turn */
  async play(events) {
    const sc = this.scene(), bet = this.roundBet
    let first = true, bonusShown = false
    for (const e of events) {
      switch (e.type) {
        case 'reveal':
          if (!first) {
            await wait(this.fast ? 150 : 420)
            sc.spin({ turbo: this.level })
            await wait(this.fast ? 120 : 300)
            sfx('lap') // (a gear knocked up: the next of the free spins)
          }
          first = false
          if (e.gameType !== 'base' && e.left != null) this.freeLeft = e.left
          this.spinWin = 0
          await sc.land(e.board, { anticipation: e.anticipation, sticky: e.sticky })
          break
        case 'riderRun':
          await sc.rideRun(e)
          break
        case 'winInfo': {
          const add = Math.round((e.paid ?? e.total) * bet), w0 = this.win
          this.spinWin = add
          this.win = w0 + add
          // the spin's win, in the gold digits in the middle of the board (they have no currency sign: only the number)
          await sc.wins(e, { big: e.total >= 5, label: money(add).replace(/[^0-9.,]/g, '') })
          break
        }
        case 'fsTrigger':
          this.auto = 0
          await sc.scatters(e.scatters, { epic: e.epic })
          duck(true)
          await this.ui.freeSpins(e.spins ?? 8)
          duck(false)
          this.inBonus = true
          sc.mode = 'bonus'
          this.ui.mode?.('bonus')
          this.mountHud(true)
          music(e.tier ?? (e.epic ? 'hidden' : e.superStart ? 'super' : 'normal')) // (each tier its own: normal, super, hidden)
          this.freeLeft = e.spins ?? 0
          break
        case 'fsStart':
          this.freeLeft = e.spins
          break
        case 'fsProgress':
          this.freeLeft = e.left
          break
        case 'godRide':
          sfx('god_mode')
          heartbeat(true) // (the music out, a heartbeat in: quickening as the reels come down, racing while the last is waited for)
          try { await sc.landGod(e) } finally { heartbeat(false) }
          break
        case 'godMode':
          sfx('god_mode')
          music('god')
          sc.win = { cells: new Set(), at: sc.t, label: WORD.join('') }
          await sc.after(1.55)
          await sc.letGo(sc.win) // (the word fades out: not cut off)
          break
        case 'mysteryPick':
          await wait(600) // (the bonus's own: not shown yet)
          break
        case 'winCap':
          toast(`Max win reached: ${MAX_WIN.toLocaleString('en-US')}x`)
          break
        case 'fsEnd':
          bonusSkip.available = false
          sfx('bonus_end')
          await wait(500)
          await this.ui.bigWin(e.total, Math.round(e.total * bet), true)
          this.inBonus = false
          this.freeLeft = 0
          sc.mode = 'base'
          sc.wilds.clear() // (the bonus's sticky wilds stay in the bonus)
          sc.treads = []
          this.ui.mode?.('base')
          this.mountHud(false)
          music('base')
          bonusShown = true
          break
        case 'final':
          this.win = Math.round(e.amount * bet)
          if (!bonusShown && e.amount >= WIN_SCREEN_AT) await this.ui.bigWin(e.amount, this.win, false)
          break
      }
    }
  }
}
export { money, quantize }
