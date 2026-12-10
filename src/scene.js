// The game's scene (Figma MAIN 1:2): the desert (backdrop.js), the board in its frame with the 6 × 4 reels, the rider on
// his rock, and the bike that rides a route over the reels, leaving its tread and dropping wild multipliers. One WebGL
// canvas; the design is 1920 × 1080 px, mapped onto the screen by G (the game: all of it in view) and B (the backdrop:
// it covers the screen). Motion is a function of the scene's clock; only particles and the reels' run keep state.
import { Stage, I as ID } from './stage.js'
import { loadArt, textures } from './art.js'
import { Backdrop } from './backdrop.js'
import { TAU, DEG, clamp, lerp, ss, tr, sc, ap, mul, about, boing, squash, held, easeOut, easeInOut, backOut, keys, LOOP, hash } from './anim.js'
import { SYM, REELS, ROWS, WORD } from './sr/math.js'
import { sfx, tension, calm, reels } from './sr/sound.js'
import { fit } from './fit.js'

import { loadRiderGold, riderGlyphs, RIDER_CAP, LETTERS, MISS } from './rider-type.js'
import { loadRigs, loadSpine, makeRigs, rigInTile, drawRig } from './spine.js'

export const loadScene = () => Promise.all([loadArt(), loadRiderGold(), loadRigs(), loadSpine('desert')]).then(([art, , rigs, desert]) => ({ ...art, rigs, desert }))
/** GAMEBOARD 2:2601: the 6 × 4 cells, design px */
export const BOARD = [536, 244, 877, 531]
// on a wide screen the board's drawn bigger than Figma's (its frame, its reels, its shadow; about its middle), a little left of the middle,
// and the rider and his rock further right, clear of it (as far as his elbow stays on a 16:9 screen)
const BOARD_K = 1.12, BOARD_DX = -35, RIDER_DX = 60
const CW = BOARD[2] / REELS, CH = BOARD[3] / ROWS
const LETTER_CAP = 96 // a SUNSET letter's cap on its tile (px)
const RISE = 0.9 // how long the glow out of a column's foot takes, from its reel's wind-up (s)
const cx = (c) => BOARD[0] + (c + 0.5) * CW, cy = (r) => BOARD[1] + (r + 0.5) * CH
const TILE = [147, 133], MID = [73.5, 66.5], FOOT = [73.5, 122]
// the spin (gomblin's reels.js, by turbo: off, turbo, super turbo). v: px/s at gomblin's row of ROW_PX; first: the first stop, s after the
// pull back; next, apart: between the reels' stops, starts; wait: a reel in suspense's more; crawl: how long it slows for
const ROW_PX = 162.6
const SPIN = [
  { first: 0.56, next: 0.1, apart: 0.032, acc: 0.1, dec: 0.15, v: 5400, wait: 2, crawl: 1.35 },
  { first: 0.3, next: 0.045, apart: 0.014, acc: 0.07, dec: 0.1, v: 6200, wait: 1.2, crawl: 0.75 },
  { first: 0.2, next: 0.012, apart: 0, acc: 0.05, dec: 0.08, v: 7000, wait: 0.8, crawl: 0.45 },
]
const TOP = SPIN[0].v / ROW_PX, WIND = 0.13, HELD = 0.42, CRAWL = 0.06, PULL = 34 / ROW_PX // the speed it stops dead from, of its top (one in suspense: CRAWL); how far it pulls back first (cells)
// the spinning symbols' pictures: px a px; how far each level is smeared (px)
const SHARP = 1.5, SMEARS = [0, 8, 20, 43]

// what each symbol is drawn with: its tile (the high symbols' plate), its icon, and how it moves
const LOOK = [
  { icon: 'sym/10', kind: 'low' }, { icon: 'sym/J', kind: 'low' }, { icon: 'sym/Q', kind: 'low' }, { icon: 'sym/K', kind: 'low' }, { icon: 'sym/A', kind: 'low' },
  { tile: 'sym/tile_gas', icon: 'sym/gas', kind: 'gas', rig: 'gas' },
  { tile: 'sym/tile_helmet', icon: 'sym/helmet', kind: 'helmet', rig: 'helmet' },
  { tile: 'sym/tile_tire', icon: 'sym/tire', kind: 'tire', rig: 'wheel' },
  { tile: 'sym/tile_trophy', icon: 'sym/trophy', kind: 'trophy' }, // (no rig in sunsetrider's use: coded, as there)
  { tile: 'sym/tile_gas', icon: 'sym/gas', kind: 'gas', rig: 'gas' }, // (a wild never lands: the bike makes them)
  { tile: 'sym/tile_fs', icon: 'sym/fs', kind: 'fs', rig: 'fs' },
]
const LETTER_ID = Object.fromEntries([...new Set(WORD)].map((ch) => {
  const id = LOOK.length
  LOOK.push({ icon: `word/${ch}`, kind: 'low' })
  return [ch, id]
}))
// the God Ride's miss: a cell no letter landed on (a grey X)
const NO_LETTER = LOOK.push({ icon: 'word/X', kind: 'low' }) - 1
const EPIC = { tile: 'sym/tile_fs_epic', icon: 'sym/fs_epic', kind: 'fs' }
// the glints each high symbol flashes (tile px): the helmet's star, the trophy's rim, the can's cap
const GLINTS = { helmet: [[47, 44, 1]], trophy: [[46, 30, 0.8], [104, 40, 0.6], [74, 90, 0.5]], gas: [[90, 30, 0.6]], tire: [[52, 40, 0.6]], fs: [[50, 36, 0.8], [100, 84, 0.6]] }
// fillers while a reel runs (no scatters: one flashing past would read as a near miss)
const FILL = [0, 1, 2, 3, 4, 0, 1, 2, 3, 4, 5, 6, 7, 8, 5, 6]

// the rider (design px): his feet, and the helmet's star in each pose
const FEET = [1661, 1049]
const STAR = { idle: [1583, 470], tense: [1578, 524], cheer: [1528, 373] }
// his idle's joints (design px; tools/rider_idle.py cuts him into legs, body and head there): the waist his body breathes and sways
// about, the neck his head tilts about
const WAIST = [1669.5, 548], NECK = [1684.5, 313]
const SWAP = 0.14 // how long a pose takes to fade into the next (s)
const RELEASE = 0.35 // how long a win takes to ease back as it ends (s)
// how long a win's connection is up (s): as it plays, in turbo, and the least it's ever up, however it's hurried (a press, turbo)
const WIN_LEN = 2.6, WIN_TURBO = 1.6, WIN_LEAST = 1.3
// the bike (BIKE section px): its middle, the steering head, the rear wheel; and its size on the board
const BIKE = { mid: [1004, 720], head: [1000, 590], rear: [1006, 1180], pipe: [1112, 1060], front: [1000, 262], s: 0.31 } // (front: the front tyre's contact)
// its gears: how long each takes to rev out (s), the revs it drops to at the shift (of the top)
const GEARS = [0.24, 0.3, 0.36, 0.42, 0.48], SHIFT_DROP = 0.5
// a multiplier the bike drops: tossed up off it, it comes down on its cell this long after (s), and is stamped on (gomblin's corners: in big, under,
// over, settled: its scale at each moment, s after it lands)
const TOSS = 0.42, STAMP = [[0, 2.3], [0.1, 0.78], [0.19, 1.16], [0.3, 0.97], [0.4, 1]]
const tierOf = (m) => (m >= 10 ? 2 : m >= 5 ? 1 : 0)
// the tread: how long each bit of it stays, then how long it takes to cool away (s); the brown it multiplies what it crosses by
const TREAD = [0.55, 0.9], RUBBER = [0.38, 0.2, 0.13]
const ROUTES = ['row', 'corner', 'snake', 'ramp', 'burnout'] // (sound.js has a lick for each)
// the ride's pace (design px/s: a cell's ~146 px), and a burnout's donut's share of it
const RIDE = { v: 560, burn: 0.75 }

export class Scene {
  constructor(gl, data) {
    this.gl = gl
    this.st = new Stage(gl)
    const T = (this.T = textures(this.st, data))
    // the board's back (BG GAMEBOARD #190906), a flat colour
    const c = document.createElement('canvas')
    c.width = c.height = 4
    const g = c.getContext('2d')
    g.fillStyle = '#190906'
    g.fillRect(0, 0, 4, 4)
    T.boardbg = this.st.texture(c, 527, 235, 904, 547)
    this.glyphs = riderGlyphs(this.st)
    this.outlined = riderGlyphs(this.st, { width: 14, color: '#2a0d04' }) // (the win's amount: a dark outline round the gold)
    this.multi = riderGlyphs(this.st, { width: 6, color: '#2a0d04', shadow: [0, 9, 10, 'rgba(20, 4, 0, 0.6)'] }) // (the multipliers on the board: a fine outline, a soft drop shadow)
    this.letters = riderGlyphs(this.st, { width: 12, color: '#2a0d04' }, LETTERS) // (SUNSET's, in the win screen's font, outlined too)
    Object.assign(this.letters, riderGlyphs(this.st, { width: 12, color: '#2a0d04' }, MISS))
    // the designer's Spine rigs (spine.js), and each one's place in a cell's tile px
    this.rigs = makeRigs(this.st, data.rigs)
    this.rigM = Object.fromEntries(Object.entries(this.rigs).map(([n, r]) => [n, rigInTile(r, TILE[0], MID[0], MID[1])]))
    this.back = new Backdrop(this.st, T, makeRigs(this.st, { desert: data.desert }).desert) // (sunsetrider's Spine desert: its clouds)
    this.st.pack()
    for (const k of ["white", "boardbg"]) Object.assign(T[k], { u: T[k].u + T[k].du / 2, v: T[k].v + T[k].dv / 2, du: 0, dv: 0 }) // (solid to their edges: not blended with the sheet round them)
    this.back.ready()
    // SUNSET's letters, the pickups' and their reel tiles': RiderWins (rider-type.js), the win screen's. On a tile: its cap LETTER_CAP px
    // tall, centred in the tile (the extrusion under it)
    for (const ch of [...Object.keys(LETTER_ID), 'X']) {
      const g = this.letters[ch], t = g.texture, f = LETTER_CAP / RIDER_CAP
      if (ch !== 'X') this.glyphs[ch] = g
      T[`word/${ch}`] = { ...t, x: MID[0] + (t.x - g.advance / 2) * f, y: MID[1] + LETTER_CAP / 2 - 4 + t.y * f, w: t.w * f, h: t.h * f }
    }
    T['bike/body'].quick = T['bike/front'].quick = true // (smeared as it goes: stage.js smear)
    this.t = 0
    this.mode = 'base'
    this.inset = [0, 0, 0, 0]
    this.dpr = 1
    // the reels: each its symbols (rows 0…3) and its run
    this.board = Array.from({ length: REELS }, (_, r) => Array.from({ length: ROWS }, (_, y) => FILL[Math.floor(hash(r * 7 + y, 3) * 14)]))
    this.reels = this.board.map((col, r) => ({ r, prev: col, fin: null, D: 0, land: -9, ant: 0, end: Infinity }))
    this.rc = 0
    this.rate = 1
    this.quake = this.rush = this.dip = this.near = this.focus = this.dark = 0
    this.focusX = 975
    this.phase = 'idle'
    this.wilds = new Map() // 'c,r' → { mult, at }
    this.flying = [] // the multipliers the bike's tossed, on their way down to their cells: { k, mult, x, y, from, at, n }
    this.rode = new Map() // 'c,r' → when the bike went over it (the symbol's pressed down and springs back)
    this.treads = [] // ridden paths: { pts, born }
    this.win = null // { cells: Set, at, label, until }
    this.dimFor = null
    this.ride = null
    this.rider = { from: 'idle', to: 'idle', at: -9 }
    this.ps = []
    this.kicks = []
    this.waits = []
    this.fast = 1
    this.epic = null
  }

  // ---- timing ----
  /** a promise kept s of the scene's time from now */
  after(s) { return new Promise((ok) => this.waits.push({ t: this.t + s / this.fast, ok })) }
  /** a knock of the camera: k px at its strongest */
  kick(k, zoom = 0) { this.kicks.push({ at: this.t, k, zoom }) }
  /** on with what's going on: the reels run five times as fast (but not through a reel in suspense), the ride and the wins at three times the pace */
  hurry() {
    if (this.phase === 'spin' && this.rc > WIND) this.rate = 5
    this.hurried = this.phase === 'spin'
    this.fast = 3
    for (const w of this.waits) w.t = this.t + (w.t - this.t) / 3
    const w = this.win // (a win easing back as it's hurried: what's left of it, a third as long, as its wait is now)
    if (w?.out != null) w.rel = this.t + Math.max(0, w.out + w.rel - this.t) / 3 - w.out
  }
  get busy() { return this.phase !== 'idle' }

  // ---- the reels (gomblin's: reels.js) ----
  // Each reel is a strip: the old board at its foot, symbols flying by, the new board n cells up. It pulls back a little, lets go, is up to speed in
  // acc s, runs, and (once land() has said what it lands on) slows over dec s to `held` of its speed and stops dead on it. A reel in suspense waits
  // `wait` s longer and crawls in. The reels keep their own clock (rc), so hurry() can run it fast.
  /** all reels set running (the outcome comes with land()); turbo: 0 off, 1 turbo, 2 super turbo */
  spin({ turbo = 0 } = {}) {
    this.fast = 1
    this.turbo = +turbo
    this.phase = 'spin'
    this.godReels = null
    // the base game's wilds go with the board they're on: each reel takes its own away as it spins, scrolling down with the rest (the bonus's
    // stay where they are: they're sticky). R.out: row → multiplier, of the board it's leaving
    const out = this.mode === 'base' ? this.wilds : new Map()
    for (const R of this.reels) R.out = new Map()
    for (const [k, w] of out) { const [c, r] = k.split(',').map(Number); this.reels[c].out.set(r, w.mult) }
    if (this.mode === 'base') this.wilds = new Map()
    this.treads = []
    this.win = null
    this.epic = null
    this.rc = 0
    this.rate = 1
    this.hurried = false
    const K = SPIN[this.turbo]
    this.reels.forEach((R, r) => Object.assign(R, { prev: this.board[r], fin: null, start: WIND + r * K.apart, S: Infinity, end: Infinity, from: Infinity, D: 0, land: -9, ant: 0, acc: K.acc, dec: K.dec, held: HELD, v: K.v / ROW_PX }))
    this.going = REELS
    sfx('spin', { volume: 0.7 })
    reels(1)
  }
  /** how far reel R has run (cells; + is down), and how fast (cells/s), at reel time t */
  travel(R, t = this.rc) {
    const u = t - R.start, wind = t < R.start ? -PULL * Math.sin((Math.PI / 2) * clamp(1 - (R.start - t) / WIND)) : -PULL * Math.max(0, 1 - u / 0.07)
    if (u <= 0) return { x: wind, v: 0 }
    if (u < R.acc) return { x: (R.v * u * u) / (2 * R.acc) + wind, v: (R.v * u) / R.acc }
    if (u < R.S) return { x: R.v * (u - R.acc / 2) + wind, v: R.v }
    const w = Math.min(u - R.S, R.dec)
    return { x: R.v * (R.S - R.acc / 2) + R.v * w - ((1 - R.held) * R.v * w * w) / (2 * R.dec), v: u - R.S >= R.dec ? 0 : R.v * (1 - ((1 - R.held) * w) / R.dec) }
  }
  pos(R) { return R.land >= 0 ? R.D : this.travel(R).x }
  /** the symbol at world index w of reel R (on screen at row w + pos) */
  /** the wild multiplier reel R carries away at strip place w, if one's there (on the board it's leaving, under none of the new one) */
  outgoing(R, w) { return w >= 0 && w < ROWS && !(R.fin && w >= -R.D && w < -R.D + ROWS) ? R.out?.get(w) : undefined }
  sym(R, w) {
    if (R.fin && w >= -R.D && w < -R.D + ROWS) return R.fin[w + R.D]
    if (w >= 0 && w < ROWS) return R.prev[w]
    const draw = hash(R.r * 131 + w, 5)
    if (this.godReels) return draw < 0.62 ? this.godReels[R.r] : NO_LETTER
    return FILL[Math.floor(draw * FILL.length)]
  }
  async landGod({ reels, word = WORD, win = false, lane = null }) {
    if (this.phase !== 'spin') this.spin({ turbo: this.turbo })
    this.godReels = Array.from(word, (ch) => LETTER_ID[ch])
    const board = reels.map((hits, col) => Array.from({ length: ROWS }, (_, row) => hits.includes(row) ? this.godReels[col] : NO_LETTER))
    // the lanes still riding (every letter so far on their row): from the third reel on, while any are, each reel holds back and crawls
    // in, the rest goes dark, and where its letter could land pulses; wound up more with each reel (and the more lanes), and held a little
    // longer each, so a 1000x buy is watched letter by letter, not over in a second
    const lanes = reels.map((_, r) => [...Array(ROWS).keys()].filter((y) => reels.slice(0, r).every((hits) => hits.includes(y))))
    const ant = reels.map((_, r) => (r >= 2 && lanes[r].length ? Math.min(4, r - 1 + (lanes[r].length > 1)) : 0))
    this.godLanes = Object.fromEntries(lanes.map((rows, r) => [r, rows]).filter(([r]) => ant[r]))
    await this.land(board, { anticipation: ant, hold: ant.map((n) => 0.6 + 0.12 * n) })
    this.godLanes = null
    // the word spelled: its row lights up, as a win
    if (win && lane != null) {
      this.win = { cells: new Set(word.map((_, c) => `${c},${lane}`)), at: this.t, label: '' }
      this.react('cheer')
      this.kick(5, 0.01)
      for (let c = 0; c < word.length; c++) this.burst(cx(c), cy(lane), 'gold', 8, 0.8)
      await this.after(2.2 - RELEASE)
      await this.letGo(this.win)
    }
    await this.after(0.65)
  }
  /** the outcome: the reels stop on board, one after another; the ones in suspense (anticipation) wait, and crawl in */
  land(board, { anticipation = [], sticky = [], hold = [] } = {}) {
    if (this.phase !== 'spin') this.spin({ turbo: this.turbo })
    const K = SPIN[this.turbo]
    let end = Math.max(WIND + K.first, this.rc + K.dec + 0.12)
    this.reels.forEach((R, r) => {
      R.fin = board[r]
      R.ant = anticipation[r] || 0
      if (r) end += R.ant ? K.wait * (hold[r] ?? 1) : K.next
      if (R.ant) ((R.dec = K.crawl), (R.held = CRAWL))
      // the stop: a whole number of cells on, the new symbols coming from out of sight above
      const u = this.rc - R.start, far = R.v * (R.dec * (1 + R.held)) / 2
      let S = Math.max(end - R.start - R.dec, u + 0.02, R.acc)
      const n = Math.max(Math.ceil(R.v * (S - R.acc / 2) + far), Math.ceil(this.travel(R).x) + ROWS + 1)
      S = (n - far) / R.v + R.acc / 2
      Object.assign(R, { S, D: n, end: R.start + S + R.dec })
      end = R.end
    })
    this.reels.forEach((R, r) => (R.from = r ? this.reels[r - 1].end : 0)) // (a reel in suspense lights up as the one before it stops)
    if (this.hurried) this.rate = 5
    this.board = board.map((c) => [...c])
    this.sticky = sticky
    return new Promise((ok) => (this.landed = ok))
  }
  /** the reels' own clock: stops heard and seen as they happen */
  reelsTick(dt) {
    if (this.phase !== 'spin') return
    this.rc += dt * this.rate
    let done = true
    for (const R of this.reels) {
      if (this.rc < R.end) { done = false; continue }
      if (R.land < 0) {
        R.land = this.t
        const fs = R.fin.some((s) => s === SYM.FS)
        const pan = (R.r - 2.5) * 0.12
        if (R.ant) calm(!this.reels[R.r + 1]?.ant) // (the God Ride's heart goes on from one reel in suspense to the next)
        sfx('reel_stop', { step: R.r, what: !!R.ant, pan, volume: 0.95 }) // (a step up each, as they come down)
        if (fs) sfx('scatter', { step: this.reels.filter((q) => q.land >= 0 && q.fin.includes(SYM.FS)).length, pan })
        if (R.ant) this.quake += 6 // (a plain stop only dips the board)
        this.rush += 150 + 60 * R.r + (R.ant ? 300 : 0)
        R.fin.forEach((s, y) => s === SYM.FS && this.burst(cx(R.r), cy(y), 'gold', 14, 0.9))
        // the next reel's suspense starts as this one stops (and isn't hurried through)
        const next = this.reels[R.r + 1]
        if (next?.ant && next.land < 0) ((this.rate = 1), tension(next.ant, next.end - this.rc, (next.r - 2.5) * 0.2), this.react('tense'))
      }
    }
    const going = this.reels.filter((R) => R.land < 0).length
    if (going !== this.going) reels((this.going = going) / REELS) // (their whirr, as fewer of them turn)
    if (done) {
      this.phase = 'idle'
      calm()
      for (const R of this.reels) (R.prev = R.fin), (R.fin = null)
      for (const s of this.sticky || []) this.wilds.set(`${s.cell[0]},${s.cell[1]}`, { mult: s.mult, at: this.t - 9 })
      if (this.sticky?.length) sfx('lock')
      if (this.rider.to === 'tense') this.react('idle')
      this.landed?.()
      this.landed = null
    }
  }
  /** the reel in suspense now, if one is */
  get waiting() { return this.phase === 'spin' ? this.reels.find((R) => R.ant && R.land < 0 && this.rc > R.from) : null }

  // ---- wins ----
  /** the scatters celebrate (the bonus is coming) */
  async scatters(cells, { epic = false } = {}) {
    if (epic && cells.length) this.epic = `${cells[0][0]},${cells[0][1]}`
    this.win = { cells: new Set(cells.map(([c, r]) => `${c},${r}`)), at: this.t, label: '', scatter: true }
    this.react('cheer')
    this.kick(6, 0.012)
    sfx('fs_trigger')
    for (const [c, r] of cells) this.burst(cx(c), cy(r), 'gold', 26, 1.4)
    await this.after(2.1 - RELEASE)
    await this.letGo(this.win)
    this.react('idle')
  }
  /** the winning cells pop, the rest dim, the win's amount counted up in the middle of the board */
  async wins(e, { label = '', big = false } = {}) {
    if (!e.wins?.length) return
    const cells = new Set()
    for (const w of e.wins) for (const [c, r] of w.cells) cells.add(`${c},${r}`)
    const len = this.turbo ? WIN_TURBO : WIN_LEN
    this.win = { cells, at: this.t, label }
    // heard as what pays most, over a chord that's higher the more the spin pays
    const best = e.wins.reduce((a, w) => (w.amount > a.amount ? w : a))
    sfx('win_line', { step: Math.min(9, Math.floor(Math.log2(1 + (e.total || 0)))), what: best.symbol })
    if (big) this.react('cheer')
    this.kick(big ? 4 : 1.5, big ? 0.008 : 0.003)
    for (const k of cells) {
      const [c, r] = k.split(',').map(Number)
      this.burst(cx(c), cy(r), 'gold', 6, 0.7)
    }
    await this.after(len - RELEASE)
    const w = this.win, shown = this.t - w.at // (a press hurries the rest, but the connection's still seen whole)
    if (shown < WIN_LEAST) await this.after((WIN_LEAST - shown) * this.fast)
    await this.letGo(w)
    if (big) this.react('idle')
  }
  /** the win let go of: its symbols ease back to their size and light, the rest light up again, its amount fades, over RELEASE s (a third
      of it, hurried); then it's gone. Its own moment, not a time from the win's start: a hurry shortens the win, never cuts it off */
  async letGo(w) {
    if (!w) return
    w.out = this.t
    w.rel = RELEASE / this.fast
    await this.after(RELEASE)
    if (this.win === w) this.win = null
  }
  /** how much of the win's still on (1 till it's let go, then easing to 0) */
  held(w, t) { return w?.out == null ? 1 : 1 - ss(0, w.rel, t - w.out) }

  // ---- the rider ----
  /** another pose, faded into where he stands: 'idle', 'tense' (in suspense) or 'cheer' (a big win) */
  react(pose) {
    const R = this.rider
    if (R.to === pose) return
    R.from = this.t - R.at < SWAP / 2 ? R.from : R.to
    R.to = pose
    R.at = this.t
  }

  // ---- the ride ----
  /** a Rider Run: the bike rides its route over the board, its tread left behind it, the wilds dropped where it goes */
  async rideRun(e) {
    const path = route(e.route)
    const drops = e.drops.map((d) => ({ ...d, s: nearest(path, cx(d.cell[0]), cy(d.cell[1])), done: false }))
    const picks = e.pickups.map((p) => ({ ...p, s: nearest(path, cx(p.cell[0]), cy(p.cell[1])), done: false }))
    this.dropN = 0
    this.ride = { path, s: 0, at: this.t, drops, picks, boost: 1, air: false, drift: 0, slide: 0, slideV: 0, steer: 0, gear: 0, rpm: 0.35, lurch: 0, pop: -9, wilds: 0, tread: { pts: [], born: this.t } }
    this.treads.push(this.ride.tread)
    this.engine = sfx('engine', { loop: true, volume: 0.55 })
    sfx('rev', { volume: 0.7 })
    sfx('route', { step: ROUTES.indexOf(e.route.kind) })
    await new Promise((ok) => (this.ride.done = ok))
    const left = Math.max(0, ...this.flying.map((f) => f.at - this.t)) // (the last ones tossed land before the wins are counted)
    if (left) await this.after((left + 0.2) * this.fast)
  }
  rideTick(dt) {
    const R = this.ride
    if (!R) return
    const { path } = R, L = path.at(-1).s
    // speed: slower through the bends, faster once boosted, faster still when hurried
    // the bend coming up (the next 150 px, nearer counting more): it brakes for it before it's in it, and powers out after
    const here = sample(path, R.s)
    let bend = 0
    for (const d of [0, 40, 80, 120, 160]) bend = Math.max(bend, Math.abs(sample(path, R.s + d).k) * (1 - d / 260))
    // gears: the revs climb through each, and at the top it shifts: they fall, the bike lurches on, the pipe pops (a burst of pace each time)
    const g = GEARS[Math.min(R.gear, GEARS.length - 1)]
    R.rpm += (dt * this.fast * (1 - SHIFT_DROP)) / g
    if (R.rpm >= 1) {
      R.rpm = SHIFT_DROP + 0.04 * Math.random()
      R.gear++
      R.lurch = 1
      R.pop = this.t
      sfx('shift', { step: R.gear })
      this.kick(1.2)
    }
    R.lurch *= Math.exp(-7 * dt)
    // (slow enough to follow: a cell in about a quarter of a second, a little quicker each gear; easing off in the bends; a burnout's donut slower still)
    const goal = RIDE.v * (1 + 0.06 * Math.min(R.gear, 6)) * (here.burn ? RIDE.burn : 1 - clamp(bend * 28, 0, 0.38)) * (1 + 0.3 * R.lurch) * R.boost * (this.turbo ? 1.35 : 1) * this.fast
    R.vel = R.vel == null ? goal : R.vel + (goal - R.vel) * Math.min(1, dt * (goal < R.vel ? 6 : 2.5)) // (it brakes harder than it pulls)
    const v = R.vel
    R.s = Math.min(L, R.s + v * dt)
    const p = sample(path, R.s)
    this.engine?.rate((0.72 + 0.62 * R.rpm + 0.03 * Math.min(R.gear, 5)) * (p.air ? 1.25 : 1)) // (off the ground, it revs free)
    this.engine?.ground(!p.air)
    // into the air and back down (a ramp)
    if (p.air !== R.air) {
      R.air = p.air
      if (p.air) sfx('takeoff')
      else (sfx('touchdown'), this.kick(7, 0.01), this.burst(p.x, p.y, 'mote', 18, 1.2, 'dust'))
    }
    // the burnout's squeal, as long as it goes round (cut where it ends)
    if (p.burn && !R.burning) ((R.burning = true), (R.squeal = sfx('burnout', { what: burnLength(path) / Math.max(200, v) })))
    if (!p.burn && R.squeal) (R.squeal.stop(0.2), (R.squeal = null))
    // the rear swings out in the bends: a drift, with its smoke and its sound. The bend's felt a moment late (kS: it builds into it and lets
    // go after it, not at the route's joins); the slide follows on a soft spring, one easy swing past and back as a real one settles; the
    // front stays on the line (bikeAt) and the bars point where it's going: opposite lock
    R.kS = (R.kS ?? 0) + (p.k - (R.kS ?? 0)) * Math.min(1, dt * 12)
    const slide = clamp(R.kS * 4200, -32, 32) + (p.burn ? 38 * Math.sign(p.k || R.kS || 1) : 0) // (a donut: its rear swung right out round its front)
    for (let i = 0; i < 3; i++) ((R.slideV += (110 * (slide - R.slide) - 12 * R.slideV) * (dt / 3)), (R.slide += R.slideV * (dt / 3)))
    R.steer += (clamp(-0.9 * R.slide + 1500 * R.kS, -40, 40) - R.steer) * Math.min(1, dt * 14)
    if (Math.abs(R.slide) > 9 && !R.drifting) ((R.drifting = true), (R.skid = sfx('drift', { volume: 0.7 })))
    if (Math.abs(R.slide) < 5 && R.drifting) ((R.drifting = false), R.skid.stop(0.12))
    // the tread: where the rear wheel's been (not in the air)
    if (!p.air) {
      const rw = this.wheel(p, R)
      const last = R.tread.pts.at(-1)
      if (!last || Math.hypot(rw[0] - last[0], rw[1] - last[1]) > 6) R.tread.pts.push([rw[0], rw[1], last?.gap ? 1 : 0, this.t])
      if (Math.abs(R.slide) > 8 || p.burn) for (let i = 0; i < 3; i++) this.emit({ tex: 'smoke', x: rw[0], y: rw[1], vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 50, life: 0.9, s0: 34, s1: 120, a: 0.26, rot: Math.random() * TAU, vr: 1, bright: 0.86 })
      // dirt thrown up off the rear wheel, back along the way it came (more when it slides, or has just shifted)
      const back = p.a + Math.PI + (R.slide * Math.PI) / 180 * 0.9, kick = 1 + Math.abs(R.slide) / 15 + R.lurch
      for (let i = 0; i < 1 + (kick > 1.6); i++) {
        const sp = (90 + Math.random() * 140) * kick, o = (Math.random() - 0.5) * 0.7
        this.emit({ tex: 'mote', x: rw[0], y: rw[1], vx: Math.cos(back + o) * sp, vy: Math.sin(back + o) * sp, life: 0.45 + Math.random() * 0.3, s0: 8, s1: 24, a: 0.45, drag: 3.5 })
      }
    } else if (R.tread.pts.length) R.tread.pts.at(-1).gap = true
    // the drops: as it passes, a wild lands there (heard once a frame, however many land in it: a step up each time this ride)
    // the drops: as it passes, it tosses the multiplier up off the bike, spinning, and it comes down on its cell a moment later (stamp())
    for (const d of R.drops) if (!d.done && R.s >= d.s) {
      d.done = true
      const k = `${d.cell[0]},${d.cell[1]}`, mult = Math.max(this.wilds.get(k)?.mult || 0, d.mult), at = this.t + TOSS / this.fast
      this.flying.push({ k, mult, x: cx(d.cell[0]), y: cy(d.cell[1]), from: [p.x, p.y - 30], t0: this.t, at, n: this.dropN++, spin: Math.sign(Math.cos(p.a)) || 1 })
      this.wilds.set(k, { mult, at })
      for (let i = 0; i < 8; i++) this.emit({ tex: 'glow_gold', x: p.x, y: p.y - 20, vx: (Math.random() - 0.5) * 260, vy: -160 - Math.random() * 260, g: 700, life: 0.45, s0: 20, s1: 3, a: 1, add: 1 })
      sfx('rev', { volume: 0.25 })
    }
    // the symbols it goes over: pressed under its wheels
    if (!p.air) { const c = Math.floor((p.x - BOARD[0]) / CW), r = Math.floor((p.y - BOARD[1]) / CH), k = `${c},${r}`; if (c >= 0 && c < REELS && r >= 0 && r < ROWS && !(this.t - (this.rode.get(k) ?? -9) < 0.9)) this.rode.set(k, this.t) }
    for (const q of R.picks) if (!q.done && R.s >= q.s) {
      q.done = true
      sfx(q.type, { step: { nitro: q.level, letter: q.count, upgrade: q.tier }[q.type] ?? 0, pan: (p.x - 975) / 1500 }) // (nitro, fuel, letter, upgrade)
      if (q.type === 'nitro') R.boost = 1.35
      this.burst(cx(q.cell[0]), cy(q.cell[1]), q.type === 'nitro' ? 'ember' : 'gold', 22, 1.3)
    }
    // the exhaust: a breath of smoke as it goes, a backfire (flame and a puff) at each shift
    const ex = this.pipe(p, R)
    if (Math.random() < 0.35) this.emit({ tex: 'smoke', x: ex[0], y: ex[1], vx: -Math.cos(p.a) * 50, vy: -Math.sin(p.a) * 50 - 12, life: 0.7, s0: 10, s1: 44, a: 0.12, rot: Math.random() * TAU, vr: 1.5, bright: 0.9 })
    if (this.t - R.pop < 0.02) {
      for (let i = 0; i < 5; i++) this.emit({ tex: 'glow_orange', x: ex[0], y: ex[1], vx: -Math.cos(p.a + (Math.random() - 0.5) * 0.5) * (220 + Math.random() * 160), vy: -Math.sin(p.a + (Math.random() - 0.5) * 0.5) * (220 + Math.random() * 160), life: 0.18 + Math.random() * 0.1, s0: 34, s1: 6, a: 1, add: 1, drag: 4 })
      this.emit({ tex: 'smoke', x: ex[0], y: ex[1], vx: -Math.cos(p.a) * 90, vy: -Math.sin(p.a) * 90, life: 0.9, s0: 18, s1: 70, a: 0.28, rot: Math.random() * TAU, vr: 2, bright: 0.7 })
    }
    if (R.boost > 1) this.emit({ tex: 'ember', x: p.x, y: p.y, vx: -Math.cos(p.a) * 120, vy: -Math.sin(p.a) * 120, life: 0.4, s0: 16, s1: 4, a: 0.9, add: 1 })
    if (R.s >= L) {
      R.squeal?.stop(0.2)
      this.engine?.stop(0.15)
      this.engine = null
      for (const d of R.drops) if (!d.done) this.wilds.set(`${d.cell[0]},${d.cell[1]}`, { mult: d.mult, at: this.t })
      this.rode.clear()
      this.ride = null
      R.done()
    }
  }
  /** the bike's place at p (BIKE px → design px), scale k: turned to where it's going and by its slide, about its front tyre, which stays on
      the line (so the slide swings its rear out, not the whole of it sideways) */
  bikeAt(p, R, k = BIKE.s) {
    const th = p.a + Math.PI / 2 + R.slide / DEG, c = Math.cos(th), n = Math.sin(th), d = (BIKE.mid[1] - BIKE.front[1]) * BIKE.s
    return mul(tr(p.x + Math.cos(p.a) * d, p.y + Math.sin(p.a) * d), mul([c * k, n * k, -n * k, c * k, 0, 0], tr(-BIKE.front[0], -BIKE.front[1])))
  }
  /** its exhaust's end (design px) */
  pipe(p, R) { return ap(this.bikeAt(p, R), ...BIKE.pipe) }
  /** where the bike's rear wheel touches (design px) */
  wheel(p, R) { return ap(this.bikeAt(p, R), ...BIKE.rear) }

  // ---- particles ----
  emit(o) { if (this.ps.length < 900) this.ps.push({ age: 0, rot: 0, vr: 0, g: 0, drag: 1.2, add: 0, bright: 1, ...o }) }
  /** a burst of sparks (and a ring) at (x, y): tex a glow colour, or 'mote' / 'ember' */
  burst(x, y, col, n, k = 1, kind = 'spark') {
    if (kind === 'spark') this.emit({ tex: 'ring', x, y, vx: 0, vy: 0, life: 0.45, s0: 40 * k, s1: 190 * k, a: 0.7, add: 1, drag: 0 })
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = (120 + Math.random() * 260) * k
      if (kind === 'dust') this.emit({ tex: 'mote', x, y, vx: Math.cos(a) * v * 0.7, vy: Math.sin(a) * v * 0.25 - 30, life: 0.9, s0: 18, s1: 60, a: 0.5, drag: 3 })
      else this.emit({ tex: i % 3 ? ({ mote: 'glow_cream', ember: 'glow_orange' }[col] ?? `glow_${col}`) : 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, g: 500, life: 0.5 + Math.random() * 0.5, s0: (i % 3 ? 22 : 30) * k, s1: 2, a: 1, add: 1, rot: a, vr: 6, drag: 1.6 })
    }
  }
  particles(dt, M) {
    const { st, T } = this
    for (const p of this.ps) {
      p.age += dt
      p.vy += p.g * dt
      const d = Math.exp(-p.drag * dt)
      p.vx *= d
      p.vy *= d
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.rot += p.vr * dt
      const k = p.age / p.life, s = lerp(p.s0, p.s1, easeOut(k)), a = p.a * ss(0, 0.08, k) * (1 - ss(0.5, 1, k))
      const c = Math.cos(p.rot) * s, n = Math.sin(p.rot) * s
      st.draw(T[p.tex], mul(M, [c, n, -n, c, p.x, p.y]), a, p.bright, p.add)
    }
    this.ps = this.ps.filter((p) => p.age < p.life)
  }

  // ---- layout ----
  layout(w, h) {
    Object.assign(this, fit(w, h))
  }
  /** in portrait: where the rider stands (design px → design px). Behind the board's top right, his belt just under its frame's top,
      as big as the sky over the board lets his head and shoulders be (under the game's name); rising up from behind it as he comes on */
  riderUp(walk = 1, sx = 0, sy = 0) {
    const top = -this.G[5] / this.G[0] + 46 / this.G[0], Y = 232 // (the screen's top, under the name; where his waist goes)
    const k = clamp((Y - top) / (WAIST[1] - 150), 0.42, 0.9)
    return [k, 0, 0, k, 1262 - k * WAIST[0] + sx, Y - k * WAIST[1] + sy + (1 - walk) * 420 * k]
  }
  /** a tap: on the rider, he cheers a moment */
  tap(x, y) {
    if (!this.G) return
    const [a, , , , e, f] = this.G
    let X = (x - e) / a, Y = (y - f) / a
    if (this.portrait) { const [k, , , , u, v] = this.riderUp(); ((X = (X - u) / k), (Y = (Y - v) / k)); if (Y > 560) return }
    else X -= RIDER_DX
    if (X > 1480 && X < 1850 && Y > 150 && Y < 1050 && this.rider.to === 'idle' && this.phase === 'idle' && !this.ride) {
      this.react('cheer')
      sfx('whistle')
      this.after(1.4).then(() => this.rider.to === 'cheer' && !this.win && this.react('idle'))
    }
  }

  // ---- the frame ----
  frame(t, dt, w, h) {
    this.t = t
    for (const q of this.waits.filter((q) => q.t <= t)) q.ok()
    this.waits = this.waits.filter((q) => q.t > t)
    this.reelsTick(dt)
    this.rideTick(dt)
    this.stamp()
    const { st, T, gl } = this
    if (!this.snap) this.snapshots()
    this.camera(dt)
    st.begin(w, h, dt)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    this.layout(w, h)
    // the camera's knocks
    let sx = 0, sy = 0, zoom = 0
    for (const k of this.kicks) {
      const a = t - k.at, e = Math.exp(-7 * a)
      sx += k.k * e * Math.sin(TAU * 13 * a)
      sy += k.k * 1.4 * e * Math.sin(TAU * 9 * a + 1)
      zoom += k.zoom * Math.exp(-5 * a) * (1 - Math.exp(-40 * a))
    }
    this.kicks = this.kicks.filter((k) => t - k.at < 1.2)
    // gomblin's camera: in close while the reels run, the board dipping as each lands; nearer still on a reel in suspense, which shakes it
    // (no buzz while they run: it read as the board jiggling)
    const j = Math.min(15, this.quake) * 0.75
    sx += j * Math.sin(71 * t)
    sy += j * Math.sin(93 * t + 1)
    const fx = 975 + (this.focusX - 975) * 0.8, cam = about(fx, 520, 0, 1 + 0.022 * this.near + 0.05 * this.focus), dip = this.dip
    const B = mul(this.B, tr(sx * 0.4, sy * 0.4))

    // the desert, then its rocks and grass, with the dust
    this.back.back(t, B)
    this.back.front(t, B, dt)
    // behind the welcome and the loading, only the desert; after them the board drops in and the rider walks on
    if (this.bare) {
      this.wasBare = true
      this.back.rays(t, B)
      return st.flush()
    }
    if (this.wasBare) ((this.wasBare = false), (this.enterAt = t))
    const e = t - (this.enterAt ?? -9), drop = backOut(e / 0.7, 1.4), walk = easeOut(e / 0.9)
    const big = this.portrait ? 1 : BOARD_K, left = this.portrait ? 0 : BOARD_DX
    const G = mul(mul(this.G, cam), about(975, 520, 0, big * (1 + zoom) * lerp(0.9, 1, drop), sx + left, sy + dip + lerp(-30, 0, drop)))
    st.fade = clamp(e / 0.35)
    // the board's shadow on the ground, its back, the reels and the bike (clipped to it), the frame over them
    // in portrait the rider stands behind the board, off to its right, his top half over it (the sky above it is the room there is)
    if (this.portrait) {
      st.fade = clamp(e / 0.5)
      this.drawRider(t, mul(mul(this.G, cam), this.riderUp(walk, sx, sy)), false)
      st.fade = 1
    }
    st.draw(T['main/shadow_frame'], G, 0.9)
    st.draw(T.boardbg, G) // (the bonus keeps the base game's board, frame and rock: only what's on them changes)
    st.clip([BOARD[0] - 6, BOARD[1] - 2, BOARD[2] + 12, BOARD[3] + 4], G)
    this.drawReels(t, G)
    this.drawTreads(t, G)
    this.drawWilds(t, G)
    for (const pickup of this.ride?.picks ?? []) {
      if (pickup.type === 'letter' && !pickup.done) {
        this.text(pickup.letter, cx(pickup.cell[0]), cy(pickup.cell[1]) + 27, 62, G)
      }
    }
    this.anticipation(t, G) // (light over the reel in suspense)
    this.rising(G)
    this.drawBike(t, G) // (inside the board too: nothing of it shows past the frame)
    st.clip(null)
    st.draw(T['main/frame'], G)
    this.drawFlying(t, G) // (over the frame: they go up out of the board)
    this.particles(dt, G)
    this.drawLabel(t, G)
    // the rider on his rock
    const RG = mul(mul(this.G, cam), about(975, 520, 0, 1 + zoom, sx + RIDER_DX + (1 - walk) * 280, sy))
    st.fade = clamp(e / 0.5)
    if (!this.portrait) this.drawRider(t, RG)
    st.fade = 1
    // the sun's rays over it all
    this.back.rays(t, B)
    st.flush()
  }

  /** the camera's own state (gomblin's step()): the knocks dying, the board's dip on its spring, how near it's in and on what, how dark the rest is */
  camera(dt) {
    const wait = this.waiting, near = (k, x, v) => (this[k] += (x - this[k]) * (1 - Math.exp(-v * dt)))
    this.quake *= Math.exp(-8 * dt)
    for (let i = 0; i < 4; i++) ((this.rush += (-900 * this.dip - 15 * this.rush) * (dt / 4)), (this.dip += this.rush * (dt / 4)))
    near('near', this.phase === 'spin' ? 1 : this.win ? 0.35 : 0, this.phase === 'spin' ? 7 : 5)
    near('focus', wait ? 0.4 + 0.6 * clamp((this.rc - wait.from) / (wait.end - wait.from)) : 0, wait ? 4 : 7)
    if (wait) near('focusX', cx(wait.r), this.focus < 0.1 ? 60 : 7)
    near('dark', wait ? 1.25 : 0, 9)
  }

  /** the glow that wells up out of each column's foot as it's spun (gomblin's): one after another, as each reel's let go. It swells up out of
      the board's bottom edge in its first third, then stretches a little higher as it fades */
  rising(G) {
    const { st, T } = this, foot = BOARD[1] + BOARD[3], H = BOARD[3]
    for (const R of this.reels) {
      const u = (this.rc - (R.start - WIND)) / RISE
      if (!(u > 0 && u < 1)) continue
      const e = 1 - (1 - u) ** 2, up = Math.min(1, e / 0.3), on = e < 0.3 ? up : 1 - (e - 0.3) / 0.7, ky = e < 0.3 ? 0.5 + 0.5 * up : 1 + (0.15 * (e - 0.3)) / 0.7
      const h = 1.25 * H * ky, y = foot + 0.35 * H + 0.14 * H * (1 - up) - 0.5 * h
      st.draw(T.glow_orange, mul(G, [CW * 1.5, 0, 0, h, cx(R.r), y]), 0.85 * on, 1, 1)
      st.draw(T.glow_gold, mul(G, [CW * 0.9, 0, 0, h * 0.6, cx(R.r), y + 0.2 * h]), 0.6 * on, 1, 1)
    }
  }
  /** a reel in suspense: its column lit from within, sparks rising */
  anticipation(t, G) {
    const { st, T } = this
    const R = this.waiting
    if (R) {
      // it beats quicker as it slows
      const a = this.rc - R.from, p = clamp(a / Math.max(0.2, R.end - R.from)), k = ss(0, 0.25, a) * (0.75 + 0.25 * Math.max(0, Math.sin((7 + 5 * p) * a)) ** 4) * (1 + 0.3 * p)
      st.draw(T.glow_orange, mul(G, [CW * 1.9, 0, 0, BOARD[3] * 1.25, cx(R.r), BOARD[1] + BOARD[3] / 2]), 0.5 * k, 1, 1)
      st.draw(T.glow_gold, mul(G, [CW * 1.1, 0, 0, BOARD[3] * 1.05, cx(R.r), BOARD[1] + BOARD[3] / 2]), 0.4 * k, 1, 1)
      // its edges lit: two bright rails running the reel's height, flickering
      for (const e of [-0.5, 0.5]) st.draw(T.glow_gold, mul(G, [14, 0, 0, BOARD[3] * 1.4, cx(R.r) + e * CW, BOARD[1] + BOARD[3] / 2]), (0.8 + 0.2 * Math.sin(t * 23 + e)) * k, 1, 1)
      // God Mode's last letter: each lane still riding lit along its row, and the empty cell at its end (where the T would land) pulsing
      const rows = this.godLanes?.[R.r]
      if (rows) {
        const beat = 0.6 + 0.4 * Math.max(0, Math.sin((6 + 6 * p) * a)) ** 2, lit = (R.r + 1) * CW // (lit as far as it's got)
        for (const y of rows) {
          st.draw(T.glow_gold, mul(G, [lit * 1.05, 0, 0, CH * 0.95, BOARD[0] + lit / 2, cy(y)]), 0.22 * k, 1, 1)
          st.draw(T.glow_white, mul(G, [CW * (1.2 + 0.15 * beat), 0, 0, CH * (1.2 + 0.15 * beat), cx(R.r), cy(y)]), 0.5 * beat * k, 1, 1)
          st.draw(T.glow_orange, mul(G, [CW * 2, 0, 0, CH * 1.6, cx(R.r), cy(y)]), 0.45 * beat * k, 1, 1)
        }
      }
      if (Math.random() < 0.7) this.emit({ tex: 'glow_gold', x: cx(R.r) + (Math.random() - 0.5) * CW, y: BOARD[1] + BOARD[3], vx: 0, vy: -260 - Math.random() * 200, life: 0.9, s0: 14, s1: 3, a: 1, add: 1, drag: 0.3 })
    }
  }

  /** one cell's symbol s at (col c, row y) (y fractional while it runs) */
  cell(t, G, c, y, s, o = {}) {
    const { st, T } = this
    const L = o.epic ? EPIC : LOOK[s] || LOOK[0]
    let M = mul(G, [CW / TILE[0], 0, 0, CH / TILE[1], BOARD[0] + c * CW, BOARD[1] + y * CH])
    if (o.vanish != null) {
      const v = clamp(o.vanish / 0.3)
      M = mul(M, about(MID[0], MID[1], 14 * v, 1 + 0.25 * v - 0.9 * v * v))
      if (v >= 1) return
    }
    // landing: squashed at the foot, a lean to one side, rung out (bottom row first)
    const l = o.land ?? -1
    if (l >= 0 && l < 1.2) {
      const e = Math.exp(-5.2 * l), w = e * Math.cos(19 * l), side = c % 2 ? 1 : -1
      M = mul(M, about(FOOT[0], FOOT[1], 3.4 * side * e * Math.sin(15 * l), 1 + 0.17 * w, 0, 21 * e * Math.sin(17 * l), 1 - 0.21 * w))
    }
    // the bike's gone over it (or a multiplier's slammed down next to it): pressed flat, then it springs back up past itself and wobbles
    const rd = o.ride ?? -1
    if (rd >= 0) {
      const e = Math.exp(-6 * rd), w = e * Math.cos(16 * rd + 0.4)
      M = mul(M, about(FOOT[0], FOOT[1], 5 * (c % 2 ? 1 : -1) * e * Math.sin(13 * rd), 1 + 0.2 * w, 0, -14 * e * Math.max(0, Math.sin(11 * rd)), 1 - 0.24 * w))
      st.draw(T.glow_orange, mul(M, [200, 0, 0, 170, MID[0], MID[1]]), 0.55 * e, 1, 1)
    }
    // the win: it swells up like a blob (past its size and back, wobbling as jelly does: wide, then tall, then settling), lit up, a soft
    // glow behind (no rays); it shrinks back as the win ends. The rest dim away (o.dim: 0…1)
    const win = o.win ?? -1
    // a symbol with a rig (the premiums, the scatter; not the epic scatter, its own art) is the designer's Spine: its idle, its win.
    // What's coded below (the turns, the idle wave, the glints and sweeps) is only for the rest
    const rig = !o.epic && L.rig ? this.rigs[L.rig] : null
    let pop = 1, rot = 0, jx = 1, jy = 1, lit = 1
    if (win >= 0) {
      const out = o.held ?? 1
      pop = 1 + (0.2 * backOut(win / 0.32, 2.6) + 0.015 * Math.sin(win * 6)) * out
      const j = 0.1 * Math.exp(-3.4 * win) * Math.sin(17 * win) * out
      jx = 1 + j
      jy = 1 - j
      lit = 1 + 0.22 * ss(0, 0.25, win) * out
      if (L.kind === 'gas' && !rig) rot = 7 * boing(win - 0.15, 1.6, 2.2)
      if (L.kind === 'trophy') rot = 4 * boing(win - 0.1, 2.2, 3)
      const r = held(win, 0.2, 1.6, 0.4)
      st.draw(T.glow_gold, mul(M, [190, 0, 0, 170, MID[0], MID[1]]), 0.5 * r, 1, 1)
    }
    const bright = lerp(1, 0.3, o.dim || 0) * lit * (o.gain ?? 1)
    if (L.tile) {
      const P = mul(M, about(MID[0], MID[1], 0, pop * jx, 0, 0, pop * jy))
      st.draw(T[L.tile], P, 1, bright)
    }
    // its idle: every LOOP a wave runs over the board, and each symbol in it does its own little thing
    const idle = o.idle ?? -1
    let I = mul(M, about(MID[0], MID[1], rot, pop * jx, 0, 0, pop * jy))
    if (idle >= 0 && idle < 1.4 && !rig) {
      if (L.kind === 'gas') I = mul(I, about(FOOT[0], FOOT[1], 4 * boing(idle, 1.4, 2.8)))
      else if (L.kind === 'helmet') I = mul(I, about(FOOT[0], FOOT[1], -2.5 * boing(idle, 1.2, 3), 1, 0, -5 * Math.sin(Math.PI * clamp(idle / 0.5))))
      else if (L.kind === 'tire') I = mul(I, about(74.3, 68.3, 14 * Math.sin(Math.PI * clamp(idle / 0.9)) * (1 - idle / 1.4), 1, 6 * Math.sin(Math.PI * clamp(idle / 0.9))))
      else if (L.kind === 'trophy') I = mul(I, about(FOOT[0], FOOT[1], 0, 1 + 0.05 * Math.sin(Math.PI * clamp(idle / 0.45)), 0, 0, 1 + 0.07 * Math.sin(Math.PI * clamp(idle / 0.45))))
      else if (L.kind === 'fs') I = mul(I, about(MID[0], MID[1], 3 * boing(idle, 1.5, 3), 1 + 0.06 * Math.sin(Math.PI * clamp(idle / 0.5))))
    }
    if (L.kind === 'fs') {
      // the scatter breathes, its light behind it
      const b = 0.5 + 0.5 * Math.sin((TAU * t) / 1.4 + c)
      st.draw(T.glow_gold, mul(M, [150, 0, 0, 130, MID[0], MID[1]]), (o.dim ? 0.1 : 0.25) * (0.6 + 0.4 * b), 1, 1)
      if (!rig) I = mul(I, about(MID[0], MID[1], 0, 1 + 0.018 * b))
    }
    if (rig) {
      // its idle loops (in a wave over the board: each cell a moment after the last); a win plays its win (or activate) once, then idles
      let name = 'idle', at = t + c * 0.11 + Math.round(y) * 0.06, loop = true
      if (win >= 0) {
        const act = rig.anims.win ? 'win' : 'activate', d = rig.anims[act].duration
        if (win < d) ((name = act), (at = win), (loop = false))
        else at = win - d
      }
      drawRig(st, rig, name, at, loop, mul(I, this.rigM[L.rig]), 1, bright)
      return
    }
    st.draw(T[L.icon], I, 1, bright)
    // a light sweep over the letters (in their idle wave, and when they win)
    const sw = L.kind === 'low' ? (win >= 0 ? (win % 1.1) / 0.6 : idle >= 0 ? idle / 0.7 : -1) : win >= 0 ? (win % 1.3) / 0.7 : -1
    if (sw >= 0 && sw <= 1 && !o.dim) {
      const at = lerp(-0.4, 1.4, sw)
      st.mesh(T[L.icon], 10, 10, (p) => { p.a = 0.85 * Math.exp(-(((p.u * 0.7 + p.v * 0.5 - at * 1.2) / 0.11) ** 2)) }, I, 1, 1.5, 1)
    }
    // glints: the helmet's star, the trophy's shine (on their idle, and while winning)
    const gl = GLINTS[L.kind]
    if (gl && !o.dim) {
      gl.forEach(([x, y, k], i) => {
        const s = win >= 0 ? (win + i * 0.27) % 0.9 : idle - 0.25 - i * 0.18
        const f = Math.exp(-(((s - 0.3) / 0.12) ** 2)) * k
        if (f > 0.02) st.draw(T.star, mul(I, [46 * f, 0, 0, 46 * f, x, y]), f, 1, 1)
      })
    }
  }

  /** every symbol painted into one picture, and that smeared up and down, for the spinning reels (gomblin's snapshots()) */
  snapshots() {
    const { st, gl } = this, W = Math.ceil(CW + 24), H = Math.ceil(CH + 70), N = 4, all = LOOK.map((_, i) => i), sharp = st.layer(Math.ceil(N * W * SHARP), Math.ceil(Math.ceil(all.length / N) * H * SHARP))
    const { view, fade, gain } = st
    st.fade = st.gain = 1
    st.view = ID
    st.paint(sharp, () => all.forEach((n, i) => {
      const x = ((i % N) + 0.5) * W * SHARP, y = (Math.floor(i / N) + 0.5) * H * SHARP, M = [(SHARP * CW) / TILE[0], 0, 0, (SHARP * CH) / TILE[1], x - (SHARP * CW) / 2, y - (SHARP * CH) / 2]
      const L = LOOK[n]
      if (L.tile) st.draw(this.T[L.tile], M)
      if (L.rig) drawRig(st, this.rigs[L.rig], null, 0, false, mul(M, this.rigM[L.rig])) // (in its setup pose: as it lands)
      else st.draw(this.T[L.icon], M)
    }))
    const layers = [sharp]
    // each from the last: what's sampled is already soft, so it doesn't band. Each half the last's height: smeared up and down, it loses nothing
    for (let k = 1; k < SMEARS.length; k++) {
      const from = layers[k - 1], to = st.layer(sharp.w, Math.ceil(sharp.h / 2 ** k)), sy = to.h / from.h, reach = Math.sqrt(SMEARS[k] ** 2 - SMEARS[k - 1] ** 2) * SHARP * (to.h / sharp.h), n = 9, pic = { id: from.id, x: 0, y: 0, w: from.w, h: from.h, u: 0, v: 1, du: 1, dv: -1 }
      st.paint(to, () => { gl.blendFunc(gl.ONE, gl.ONE); for (let i = 0; i < n; i++) st.quad(pic, [1, 0, 0, sy, 0, ((2 * i) / (n - 1)) * reach - reach], 1 / n, 1, 0); st.flush() })
      layers.push(to)
    }
    Object.assign(st, { view, fade, gain })
    this.snap = layers.map((l) => all.map((n, i) => { const x = (i % N) * W * SHARP, y = Math.floor(i / N) * H * SHARP; return { id: l.id, x: -W / 2, y: -H / 2, w: W, h: H, u: x / sharp.w, v: 1 - y / sharp.h, du: (W * SHARP) / sharp.w, dv: (-H * SHARP) / sharp.h } }))
  }
  /** a spinning reel: its strip, sharp while it's slow, more and more smeared as it's faster, stretched, light streaking down it (gomblin's reel()) */
  spinning(R, t, G) {
    const { st, T } = this, { x, v } = this.travel(R), lev = 3 * ss(0.05, 0.85, v / TOP), wait = this.waiting, hope = wait === R
    const gain = hope ? 1.15 : wait ? 0.42 : 1, k = Math.min(2, Math.floor(lev)), f = lev - k, bob = v < 0.01 ? 0 : 3 * Math.sin(38 * this.rc + 1.7 * R.r) * Math.min(1, lev)
    const w0 = Math.floor(-x) - 2
    for (let w = w0; w <= w0 + ROWS + 3; w++) {
      const y = w + x
      if (y <= -1.6 || y >= ROWS + 0.6) continue
      const wm = this.outgoing(R, w)
      if (wm) { this.wildAt(mul(G, about(cx(R.r), BOARD[1] + (y + 0.5) * CH, 0, 1 - 0.035 * lev, bob, 0, 1 + 0.08 * lev)), cx(R.r), BOARD[1] + (y + 0.5) * CH, wm, gain); continue }
      const s = this.sym(R, w)
      if (s == null) continue
      if (lev < 0.1) { this.cell(t, G, R.r, y, s, { gain }); continue }
      const M = mul(G, mul([1, 0, 0, 1, cx(R.r) + bob, BOARD[1] + (y + 0.5) * CH], about(0, 0, 0, 1 - 0.035 * lev, 0, 0, 1 + 0.08 * lev)))
      st.quad(this.snap[k][s], M, Math.min(1, 2 - 2 * f), gain * (1 + 0.06 * lev), 0)
      if (f > 0.01) st.quad(this.snap[k + 1][s], M, Math.min(1, 2 * f), gain * (1 + 0.06 * lev), 0)
    }
    const fast = ss(0.45, 1, v / TOP)
    for (let i = 0; i < 5 && fast > 0.02; i++) {
      const h = (n) => hash(n, 11), w = 2 + 4 * h(i + 9 * R.r), len = 160 + 210 * h(i + 31 + R.r), y = ((t * (2.6 + 1.6 * h(i + 3)) + h(i * 5 + R.r)) % 1) * (ROWS * CH + len) - len / 2
      st.draw(T.white, mul(G, [w, 0, 0, len, BOARD[0] + R.r * CW + 12 + h(i * 3 + R.r * 7) * (CW - 24), BOARD[1] + y - len / 2]), (hope ? 0.14 : 0.06) * fast, 1, 1)
    }
  }

  drawReels(t, G) {
    const spinning = this.phase === 'spin', win = this.win, still = !spinning && !this.ride && !win
    const dim = 1 - 0.5 * this.dark
    const late = [] // (the winning cells, drawn over the rest: they swell past their own)
    for (const R of this.reels) {
      if (spinning && R.land < 0) { this.spinning(R, t, G); continue }
      const p = spinning ? R.D : 0
      const w0 = Math.floor(-p) - 1
      for (let w = w0; w <= w0 + ROWS + 1; w++) {
        const y = w + p
        if (y <= -1 || y >= ROWS) continue
        const wm = spinning && this.outgoing(R, w)
        if (wm) { this.wildAt(G, cx(R.r), BOARD[1] + (y + 0.5) * CH, wm, dim); continue }
        const s = spinning ? this.sym(R, w) : R.prev[w]
        if (s == null) continue
        const row = Math.round(y), key = `${R.r},${row}`
        const landed = spinning ? R.land : this.reels[R.r].land
        const o = { gain: s === SYM.FS ? 1 : dim }
        if (landed >= 0 && (!spinning || (R.fin && w >= -R.D))) o.land = t - landed - 0.025 * (ROWS - 1 - row)
        const wild = !spinning && this.wilds.get(key)
        if (wild) {
          // the wild takes the cell: what was there pops away as it lands
          const g = t - wild.at
          if (g > 0.3) continue
          o.vanish = g
        } else if (win) {
          if (win.cells.has(key)) {
            o.win = t - win.at
            o.held = this.held(win, t)
          } else o.dim = this.dimOf(t)
        } else if (still) o.idle = (t - R.r * 0.11 - row * 0.06) % LOOP
        const rode = !spinning && this.rode.get(key)
        if (rode != null && t - rode < 0.9 && t >= rode) o.ride = t - rode
        o.epic = this.epic === key && s === SYM.FS
        if (o.win != null) late.push([R.r, y, s, o])
        else this.cell(t, G, R.r, y, s, o)
      }
    }
    for (const [c, y, s, o] of late) this.cell(t, G, c, y, s, o)
  }
  /** how far what's not in the win is dimmed (0…1): in quickly as it starts, back up as it ends */
  dimOf(t) {
    const w = this.win, a = t - w.at
    return ss(0, 0.2, a) * this.held(w, t)
  }

  /** the bike's tread, where it went over the board (the Figma drift strip as a ribbon): multiplied in, a burnt-rubber brown, so it's
      pressed into what it crosses (its colours under it, darkened) rather than laid on it; it cools away a moment behind the bike */
  drawTreads(t, G) {
    const { st, T } = this, D = T['main/drift'], W = 62, LEN = (D.h / D.w) * W
    const life = (q) => 1 - ss(TREAD[0], TREAD[0] + TREAD[1], t - (q[3] ?? -9)) // (each point laid when it was: [x, y, gap, at])
    this.treads = this.treads.filter((tr) => tr === this.ride?.tread || (tr.pts.length && life(tr.pts.at(-1)) > 0))
    if (!this.treads.length) return
    st.multiply(RUBBER)
    for (const tr of this.treads) {
      const P = tr.pts
      if (P.length < 2) continue
      // cut into lengths of the strip (it doesn't wrap: it's on a sheet), and where it was in the air
      let i = 0
      while (i < P.length - 1) {
        let j = i, run = 0
        while (j < P.length - 1 && run < LEN && !P[j].gap) (run += Math.hypot(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1])), j++
        if (j > i) {
          const seg = P.slice(i, j + 1), n = seg.length - 1, cum = [0]
          for (let q = 1; q <= n; q++) cum.push(cum[q - 1] + Math.hypot(seg[q][0] - seg[q - 1][0], seg[q][1] - seg[q - 1][1]))
          st.mesh(D, 1, n, (p) => {
            const q = Math.round(p.v * n), a = seg[Math.max(0, q - 1)], b = seg[Math.min(n, q + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
            const nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, side = p.u - 0.5
            p.x = seg[q][0] + nx * side * W
            p.y = seg[q][1] + ny * side * W
            p.v = Math.min(1, cum[q] / LEN) // (past it is the next picture on the sheet)
            p.a = life(seg[q])
          }, G, 0.85)
        }
        i = Math.max(j, i + 1)
      }
    }
    st.multiply(null)
  }

  /** a wild's multiplier ("2x") with its glow, at (X, Y) of the board by G (one going away with its reel) */
  wildAt(G, X, Y, mult, alpha = 1) {
    this.st.draw(this.T.glow_orange, mul(G, [150, 0, 0, 120, X, Y]), 0.3 * alpha, 1, 1)
    this.text(`${mult}x`, X, Y + 27, 64, G, alpha, CW - 12, this.multi)
  }

  /** the wild multipliers: gold digits ("2x") where the bike dropped them, popping in, bobbing, glinting */
  drawWilds(t, G) {
    const { st, T } = this
    for (const [k, w] of this.wilds) {
      const [c, r] = k.split(',').map(Number), a = t - w.at
      if (a < 0) continue // (still on its way down: drawFlying)
      // in the win it swells as the symbols do (a blob, wobbling); out of it, it dims with the rest
      const inWin = this.win?.cells.has(k), wa = inWin ? t - this.win.at : -1
      const out = wa >= 0 ? this.held(this.win, t) : 0, j = wa >= 0 ? 0.1 * Math.exp(-3.4 * wa) * Math.sin(17 * wa) * out : 0
      const big = 1 + 0.12 * tierOf(w.mult), pop = keys(a, STAMP) * (1 + (wa >= 0 ? (0.2 * backOut(wa / 0.32, 2.6) + 0.015 * Math.sin(wa * 6)) * out : 0))
      const fade = this.win && !inWin ? lerp(1, 0.3, this.dimOf(t)) : 1
      const bob = 2.5 * Math.sin(t * 2.4 + c * 1.3 + r)
      const X = cx(c), Y = cy(r) + bob
      st.draw(T.glow_orange, mul(G, [150 * big, 0, 0, 120 * big, X, Y]), (0.35 + 0.25 * out + 0.4 * Math.exp(-3 * a)) * (0.8 + 0.2 * Math.sin(t * 3 + c)) * fade, 1, 1)
      if (a < 0.5) st.draw(T.glow_white, mul(G, [260 * big, 0, 0, 260 * big, X, Y]), (1 - a / 0.5) ** 2, 1, 1)
      // it lands with a twist, rung out
      const twist = 14 * Math.exp(-7 * a) * Math.sin(19 * a + 0.6)
      const J = mul(G, about(X, Y, twist, big * (1 + j), 0, 0, big * (1 - j)))
      this.text(`${w.mult}x`, X, Y + 27 * pop, 64 * pop, J, clamp(a / 0.08) * fade, (CW - 12) * pop, this.multi)
      const g = (t + c * 0.7 + r * 0.4) % 3.1, f = Math.exp(-(((g - 0.3) / 0.1) ** 2))
      if (f > 0.02) st.draw(T.star, mul(G, about(0, 0, g * 90, 34 * f, X - 22, Y - 22)), f * fade, 1, 1)
    }
  }

  /** the tossed multipliers that have come down: each stamped onto its cell (a flash, a shock ring, sparks, dust, the cells round it knocked) */
  stamp() {
    for (const f of this.flying) if (!f.hit && this.t >= f.at) {
      f.hit = true
      const tier = tierOf(f.mult), k = 1 + 0.25 * tier, [c, r] = f.k.split(',').map(Number)
      this.burst(f.x, f.y, 'gold', 16 + 10 * tier, 1.1 * k)
      this.emit({ tex: 'ring', x: f.x, y: f.y, vx: 0, vy: 0, life: 0.6, s0: 60, s1: 330 * k, a: 0.55, add: 1, drag: 0 })
      this.burst(f.x, f.y + CH * 0.32, 'mote', 10, 1, 'dust')
      if (tier) for (let i = 0; i < 10 * tier; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, v = 380 + Math.random() * 420; this.emit({ tex: 'ember', x: f.x, y: f.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 900, life: 0.7, s0: 22, s1: 4, a: 1, add: 1, drag: 1 }) }
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!this.wilds.has(`${c + u},${r + v}`)) this.rode.set(`${c + u},${r + v}`, this.t + 0.03)
      this.kick(3 + 2.5 * tier, 0.006 * tier)
      sfx('wild_drop', { step: f.n, what: f.mult, pan: (f.x - 975) / 1500 })
    }
    this.flying = this.flying.filter((f) => !f.hit)
  }
  /** the multipliers on their way down: up off the bike in an arc, spinning, nearer (bigger) at the top, a gold trail behind, a shadow on their cell */
  drawFlying(t, G) {
    const { st, T } = this
    for (const f of this.flying) {
      const u = clamp((t - f.t0) / (f.at - f.t0)), H = 210 + 30 * tierOf(f.mult)
      const at = (u) => [lerp(f.from[0], f.x, ss(0, 1, u)), lerp(f.from[1], f.y, u) - H * 4 * u * (1 - u)]
      const [x, y] = at(u), z = 4 * u * (1 - u), k = (0.45 + 0.55 * ss(0, 0.25, u)) * (1 + 0.35 * z) * (1 + 0.12 * tierOf(f.mult))
      st.draw(T.glow_white, mul(G, [110 * (0.4 + 0.6 * u), 0, 0, 60 * (0.4 + 0.6 * u), f.x, f.y + 30]), 0.45 * u, 0) // (its shadow, closing in)
      for (let j = 7; j > 0; j--) if (u > 0.035 * j) { const [qx, qy] = at(u - 0.035 * j); st.draw(T.glow_gold, mul(G, [90 * (1 - j / 9), 0, 0, 90 * (1 - j / 9), qx, qy]), 0.6 * (1 - j / 8), 1, 1) }
      st.draw(T.glow_orange, mul(G, [170 * k, 0, 0, 150 * k, x, y]), 0.6, 1, 1)
      const J = mul(G, about(x, y, f.spin * 360 * (1 - easeOut(u)), k))
      this.text(`${f.mult}x`, x, y + 27, 64, J, ss(0, 0.06, u), CW - 12, this.multi)
    }
  }

  /** the bike: its shadow, its body turned by the drift, its front by the steering; big in the air */
  drawBike(t, G) {
    const R = this.ride
    if (!R) return
    const { st, T } = this
    const p = sample(R.path, R.s)
    const up = p.air ? Math.sin(Math.PI * p.airK) : 0, s = BIKE.s * (1 + 0.32 * up)
    const head = p.a + Math.PI / 2 + R.slide / DEG
    // alive under him: the motor's buzz (harder at high revs), the forks bobbing, a squat back and stretch on as it shifts, a lean into the slide
    const buzz = (0.5 + R.rpm) * 0.9, bob = Math.sin(t * 17) * 0.012 + Math.sin(t * 29.7) * 0.006, lean = clamp(R.slide / 30, -1, 1)
    const sx = (1 - 0.06 * Math.abs(lean)) * (1 + bob), sy = 1 + 0.07 * R.lurch - bob // (squash and stretch, about its middle)
    const jx = buzz * Math.sin(t * 93), jy = buzz * Math.sin(t * 121 + 1)
    const squish = about(BIKE.mid[0], BIKE.mid[1], 0, sx, 0, 0, sy)
    const body = mul(G, mul(tr(jx, jy - 26 * up), mul(this.bikeAt(p, R, s), squish))), mid = ap(this.bikeAt(p, R), ...BIKE.mid)
    // going fast: lines of air streaming past behind it (new ones each frame: a blur), more when it's just shifted or boosted
    const dx = Math.cos(p.a), dy = Math.sin(p.a), rush = clamp(0.35 + 0.9 * R.lurch + 1.6 * (R.boost - 1) + 0.15 * R.gear, 0, 1.2)
    for (let i = 0; i < 6; i++) {
      const f = Math.floor(t * 30) * 6 + i, off = (hash(f, 1) - 0.5) * 110, back = 50 + 120 * hash(f, 2), len = 90 + 170 * hash(f, 3), w = 5 + 6 * hash(f, 4)
      const ax = p.x - dx * (back + len) - dy * off, ay = p.y - dy * (back + len) + dx * off
      st.draw(T.streak, mul(G, [dx * len, dy * len, -dy * w, dx * w, ax, ay]), 0.4 * rush, 1, 1)
    }
    // the tread just behind it, hot: white where the wheel is, cooling to orange, to nothing
    const P = R.tread.pts
    for (let i = 1; i <= Math.min(14, P.length); i++) {
      const q = P[P.length - i], e = (1 - i / 15) ** 1.5
      if (q.gap) break
      st.draw(T.glow_orange, mul(G, [46 * e + 10, 0, 0, 46 * e + 10, q[0], q[1]]), 0.5 * e * (0.6 + 0.4 * rush), 1, 1)
    }
    // afterimages: where it was a moment ago, glowing, fading
    for (let i = 3; i >= 1; i--) {
      const q = sample(R.path, Math.max(0, R.s - i * 34))
      const m = mul(G, mul(tr(0, -26 * up), mul(this.bikeAt(q, R, s), squish)))
      st.draw(T['bike/body'], m, 0.16 * (1 - i / 4) * rush, 1.3, 1)
    }
    // the shadow on the board, further off the higher it is
    st.draw(T.glow_white, mul(G, mul(tr(mid[0] + 8 + 28 * up, mid[1] + 13 + 38 * up), [Math.cos(head) * 84, Math.sin(head) * 84, -Math.sin(head) * 215, Math.cos(head) * 215, 0, 0])), 0.55 * (1 - 0.5 * up), 0)
    st.draw(T['bike/body'], body)
    st.draw(T['bike/front'], mul(body, about(BIKE.head[0], BIKE.head[1], R.steer))) // (its bars over the tank)
    // its headlight
    const hl = ap(body, BIKE.mid[0], 230)
    st.draw(T.glow_cream, [120 * G[0], 0, 0, 120 * G[0], hl[0], hl[1]], 0.35 + 0.1 * R.lurch, 1, 1)
    // the pipe's flame, a moment at each shift
    const f = 1 - clamp((t - R.pop) / 0.12)
    if (f > 0) { const e = ap(G, ...this.pipe(p, R)); st.draw(T.glow_orange, [70 * G[0] * f, 0, 0, 70 * G[0] * f, e[0], e[1]], f, 1, 1) }
  }

  /** the win's amount, in the gold digits, in the middle of the board */
  drawLabel(t, G) {
    const w = this.win
    if (!w?.label) return
    const a = t - w.at - 0.15
    if (a < 0) return
    const h = this.held(w, t) // (it fades as the win's let go)
    const k = backOut(a / 0.4, 2) * (0.85 + 0.15 * h), al = clamp(a / 0.1) * h
    this.st.draw(this.T.glow_white, mul(G, [760, 0, 0, 230, 975, 512]), 0.7 * al, 0)
    this.st.draw(this.T.glow_orange, mul(G, [620, 0, 0, 200, 975, 512]), 0.45 * al, 1, 1)
    this.text(w.label, 975, 548, 80 * k, G, al, BOARD[2] - 24, this.outlined)
  }

  /** Center the glyphs on their baseline and fit longer multipliers to their tile. */
  text(str, x, baseline, cap, G, alpha = 1, maxWidth = Infinity, set = this.glyphs) {
    const run = Array.from(str, (ch) => set[ch] ?? this.glyphs[ch]).filter(Boolean)
    const width = run.reduce((sum, glyph) => sum + glyph.advance, 0)
    if (!width || cap <= 0) return
    const scale = Math.min(cap / RIDER_CAP, maxWidth / width)
    let left = x - width * scale / 2
    for (const glyph of run) {
      this.st.draw(glyph.texture, mul(G, [scale, 0, 0, scale, left, baseline]), alpha)
      left += glyph.advance * scale
    }
  }

  drawRider(t, G, rock = true) {
    const { st, T } = this, R = this.rider, a = t - R.at
    // a pose swap: the new one fades in over the old, which goes once it's mostly covered (on the spot: they stand on the same soles)
    const k = clamp(a / SWAP), fresh = ss(0, 1, k), stale = R.from === R.to ? 0 : 1 - ss(0.5, 1, k)
    // the platform and his shadow on it (not in portrait: there he stands behind the board, it hides where he stands)
    if (rock) {
      st.draw(T['main/platform'], G)
      st.draw(T.glow_white, mul(G, [360, 0, 0, 46, FEET[0] - 4, FEET[1] - 4]), 0.5, 0)
    }
    const M = G
    // breathing: his top rises and falls (the legs stand), his weight shifts a little
    const b = 0.5 - 0.5 * Math.cos((TAU * t) / 4.2), sway = 0.35 * Math.sin((TAU * t) / 6.3) + 0.12 * Math.sin((TAU * t) / 3.7 + 1)
    // his idle (when it's cut: tools/rider_idle.py): rigid pieces, nothing bends. The legs stand; the body (arms, helmet, belt) breathes
    // (half a percent bigger about the waist: the shoulders up a px, the belt where it was) and sways a little; the head rides on it and
    // tilts about the neck, on its own slower beat
    const lean = 0.3 * Math.sin((TAU * t) / 6.3) + 0.1 * Math.sin((TAU * t) / 3.7 + 1)
    const B = about(WAIST[0], WAIST[1], lean, 1 + 0.005 * b)
    const tilt = clamp(1.0 * Math.sin((TAU * t) / 5.1 + 0.7) + 0.35 * Math.sin((TAU * t) / 2.9) - 0.5 * lean, -1.3, 1.3)
    const Hd = mul(B, about(NECK[0], NECK[1], tilt))
    const cut = !!T['rider/idle_head']
    const body = (pose, alpha) => {
      if (pose === 'idle' && cut) {
        st.draw(T['rider/idle_legs'], M, alpha)
        st.draw(T['rider/idle_body'], mul(M, B), alpha)
        st.draw(T['rider/idle_head'], mul(M, Hd), alpha)
        return
      }
      const tex = T[`rider/${pose}`], top = tex.y, bot = tex.y + tex.h
      st.mesh(tex, 8, 18, (p) => {
        const up = 1 - ss(top + (bot - top) * 0.55, top + (bot - top) * 0.86, p.y) // 1 above the belt, 0 at the boots
        const k = (FEET[1] - p.y) / (bot - top)
        p.y -= 2.2 * b * up
        p.x += sway * 6 * k * up + (p.x - FEET[0]) * 0.006 * b * up * (1 - ss(top, top + 200, p.y))
      }, M, alpha)
    }
    if (stale > 0.002) body(R.from, stale)
    body(R.to, fresh)
    // the helmet's star glints
    const [gx, gy] = R.to === 'idle' && cut ? ap(B, ...STAR.idle) : [STAR[R.to][0], STAR[R.to][1] - 2.2 * b], g = (t % 3.7), f = Math.exp(-(((g - 0.4) / 0.12) ** 2)) * fresh
    if (f > 0.02) st.draw(T.star, mul(M, about(0, 0, g * 60, 56 * f, gx, gy)), f, 1, 1)
  }
}

// ---- the route ----
/** a Rider Run's route as a path: from off the board on its side, along each cell's middle, off the other side, as a road's laid: straight
    along the cells, each turn a quarter circle inside its corner cell (half a cell's radius: in at one side's middle, out at the next's),
    a ramp's gap in the air, a burnout's donut a loop on the row: straight into it, twice round its block's middle, straight out on the
    same line. Samples every 6 px: x, y, s (distance), a (heading), k (bend) */
function route(r) {
  const dir = r.fromLeft ? 1 : -1
  const P = r.path.map(([c, y]) => [cx(c), cy(y)])
  const first = P[0], last = P.at(-1)
  const pts = [[first[0] - dir * CW * 1.6, first[1]], ...P]
  const air = new Set() // the segments (pts[i] → pts[i + 1]) a jump's in the air over
  if (r.jump) {
    const i = r.path.findIndex(([c, y]) => c === r.jump.from[0] && y === r.jump.from[1])
    if (i >= 0) air.add(i + 1)
  }
  let loop = null
  if (r.burnout) {
    // the loop: round the block's middle, touching the row (its radius the row's distance from it) where the row crosses the middle
    const [bx, by] = r.burnout.center, X = BOARD[0] + (bx + 0.5) * CW, Y = BOARD[1] + (by + 0.5) * CH, row = last[1]
    pts.push([X, row])
    loop = { at: pts.length - 1, X, Y, r: Math.abs(row - Y), a0: Math.atan2(row - Y, 0), turn: -dir * Math.sign(row - Y) }
    pts.push([X + dir * CW * 3.6, row])
  } else {
    const prev = P.length > 1 ? P.at(-2) : [last[0] - dir, last[1]]
    const d = Math.hypot(last[0] - prev[0], last[1] - prev[1]) || 1
    pts.push([last[0] + ((last[0] - prev[0]) / d) * CW * 2.6, last[1] + ((last[1] - prev[1]) / d) * CH * 2.6])
  }
  const out = [], STEP = 6, R0 = 0.5 * Math.min(CW, CH)
  const line = (a, b, o) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP); for (let j = 0; j < n; j++) out.push({ x: lerp(a[0], b[0], j / n), y: lerp(a[1], b[1], j / n), ...o }) }
  const arc = (X, Y, rad, a0, sweep, o) => { const n = Math.max(2, Math.ceil((Math.abs(sweep) * rad) / STEP)); for (let j = 0; j < n; j++) { const a = a0 + (sweep * j) / n; out.push({ x: X + Math.cos(a) * rad, y: Y + Math.sin(a) * rad, ...o }) } }
  let from = pts[0]
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1], o = { air: air.has(i - 1) }
    if (loop?.at === i) { line(from, b, o); arc(loop.X, loop.Y, loop.r, loop.a0, loop.turn * TAU * 2, { burn: true }); from = b; continue }
    if (!c) { line(from, b, o); break }
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1])
    const u = [(b[0] - a[0]) / l1, (b[1] - a[1]) / l1], w = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2]
    const th = Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1]) // (how far it turns there, signed)
    if (Math.abs(th) < 1e-3) { line(from, b, o); from = b; continue }
    const tn = Math.tan(Math.abs(th) / 2), t = Math.min(R0 * tn, l1 / 2, l2 / 2), rad = t / tn, side = Math.sign(th)
    const s0 = [b[0] - u[0] * t, b[1] - u[1] * t], m = [s0[0] - side * u[1] * rad, s0[1] + side * u[0] * rad]
    line(from, s0, o)
    arc(m[0], m[1], rad, Math.atan2(s0[1] - m[1], s0[0] - m[0]), th, {})
    from = [b[0] + w[0] * t, b[1] + w[1] * t]
  }
  out.push({ x: pts.at(-1)[0], y: pts.at(-1)[1] })
  return measure(out)
}
/** how far the burnout goes round, on a path (px) */
function burnLength(path) {
  const b = path.filter((p) => p.burn)
  return b.length ? b.at(-1).s - b[0].s : 0
}
/** a sampled path's distances (s), headings (a), bends (k) and how far through a jump each sample is (airK) */
function measure(out) {
  let s = 0
  out.forEach((p, i) => {
    if (i) s += Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y)
    p.s = s
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)]
    p.a = Math.atan2(b.y - a.y, b.x - a.x)
  })
  out.forEach((p, i) => {
    const a = out[Math.max(0, i - 3)], b = out[Math.min(out.length - 1, i + 3)]
    let d = b.a - a.a
    d = Math.atan2(Math.sin(d), Math.cos(d))
    p.k = d / Math.max(1, b.s - a.s) // turn per px
  })
  // a jump's air: how far through it (0…1) each sample is
  let i = 0
  while (i < out.length) {
    if (!out[i].air) { i++; continue }
    let j = i
    while (j < out.length && out[j].air) j++
    const s0 = out[i].s, s1 = out[Math.min(out.length - 1, j)].s
    for (let q = i; q < j; q++) out[q].airK = (out[q].s - s0) / Math.max(1, s1 - s0)
    i = j
  }
  return out
}
/** the path at distance s along it */
function sample(path, s) {
  let lo = 0, hi = path.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path[m].s <= s) lo = m; else hi = m }
  const a = path[lo], b = path[hi], k = clamp((s - a.s) / Math.max(1e-6, b.s - a.s))
  const d = Math.atan2(Math.sin(b.a - a.a), Math.cos(b.a - a.a))
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), a: a.a + d * k, k: lerp(a.k, b.k, k), air: !!a.air, airK: a.airK ?? 0, burn: !!a.burn }
}
/** the distance along the path where it comes nearest to (x, y) */
function nearest(path, x, y) {
  let best = Infinity, s = 0
  for (const p of path) { const d = Math.hypot(p.x - x, p.y - y); if (d < best) ((best = d), (s = p.s)) }
  return s
}
