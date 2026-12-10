// The game's sounds and its music. The effects are recorded takes, one file each (public/audio/sfx: made with ElevenLabs by tools/sfx.mjs from
// the prompts in tools/sfx-prompts.js), all decoded up front; every one played is its own source, so they overlap freely, and all of them go
// through the effects' gain, so the slider and the mute reach their tails and loops too. What happens often is quiet and short; what's rare
// rings. A cue whose step climbs (a reel a step up each, the nth scatter, a gear) is one take, played a little faster each step (PITCHED).
export const speed = { skip: false } // (sunsetrider's tween.js flag: silent while a bonus is skipped)
const RATE = 44100
const semis = (n) => 2 ** (n / 12)

// every effect the game plays, and what plays it
export const SFX = [
  'click', // every HTML button
  'spin', // the reels set off
  'reels', // their whirr while they turn (looped: reels())
  'reel_stop', // a reel comes down (step: which, a step up each)
  'reel_held', // the reel waited for comes down, over its reel_stop
  'scatter', // a free spins sign lands (step: how many so far)
  'anticipation', // a reel in suspense (looped: tension(), calm())
  'lap', // the next of the free spins
  'rev', // a ride starts
  'route', // and its route (step: row, corner, snake, ramp, burnout)
  'engine', // the motor while it rides (looped, at its speed)
  'tyres', // its tyres on the dirt, under the motor while they touch it (looped)
  'shift', // a gear (step: which)
  'drift', // it slides
  'burnout', // it goes round in a burnout (looped till that ends)
  'takeoff', // it leaves the ground
  'touchdown', // it comes down
  'wild_drop', // a wild dropped (step: the nth this ride; what: its multiplier)
  'lock', // the sticky wilds held
  'nitro', // nitro picked up (step: its level)
  'fuel', // a can of fuel: two more spins
  'letter', // a letter of SUNSET (step: the nth)
  'upgrade', // an upgrade (step: its tier)
  'win_line', // a spin's wins (step: the more it pays, the higher)
  'win_small', 'win_big', 'win_super', 'win_epic', 'win_max', // the win screen: its first tier, and each it climbs to, each a bigger bang
  'win_count', // the money counter, looped under the count-up
  'win_end', // the figure lands
  'fs_trigger', // the bonus won
  'bonus_intro', // the free spins' emblem building
  'slam', // its number slamming into the dial
  'go', // and off into it
  'god_mode', // the Golden Hour
  'bonus_end', // the bonus over: the motor killed
  'start', // the welcome's tap: the kick-start
  'whistle', // the rider, tapped
]
export const LOOPS = new Set(['reels', 'anticipation', 'engine', 'tyres', 'burnout', 'win_count'])
// a climbing cue: [semitones a step, its first step, its last]: its take played that much faster each step (higher, and a touch shorter)
export const PITCHED = { reel_stop: [1, 0, 5], scatter: [2, 1, 5], route: [2, 0, 4], shift: [1, 0, 5], wild_drop: [1, 0, 8], nitro: [2, 0, 3], letter: [2, 1, 6], upgrade: [2, 0, 2], win_line: [1, 0, 9] }
export const pitch = (name, step = 0) => { const [k, a, b] = PITCHED[name] ?? [0, 0, 0]; return semis(k * (Math.max(a, Math.min(b, step | 0)) - a)) }
// the music gives way to these [s]
const LOUD = { fs_trigger: 1.6, bonus_intro: 1.4, slam: 0.6, win_big: 1, win_super: 1.2, win_epic: 1.4, win_max: 2, win_end: 0.6, god_mode: 2.2, bonus_end: 0.8, touchdown: 0.3, start: 0.8, upgrade: 0.6 }

/** what it all goes through: the effects, the music (dulled and far off while a reel's waited for, stepped back under a big moment), and over
 *  both the mute, a squeeze, and a ceiling nothing passes */
const open = (c) => Math.min(20000, c.sampleRate * 0.45) // Hz: a lowpass that passes it all
/** a → b → c ... (older Safari's connect returns nothing) */
const chain = (...n) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n.at(-1) }
function mixer(c) {
  const [effects, duck, far, tune, master, half, down] = Array.from({ length: 7 }, () => c.createGain()), blur = c.createBiquadFilter(), squash = c.createDynamicsCompressor(), top = c.createWaveShaper()
  squash.threshold.value = -14
  squash.ratio.value = 5
  half.gain.value = 0.5
  top.curve = Float32Array.from({ length: 2049 }, (_, i) => { const x = (i - 1024) / 512, a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)) })
  chain(effects, master)
  blur.type = 'lowpass' // (open, unless something's waited for)
  blur.frequency.value = open(c)
  chain(duck, blur, far, down, tune, master)
  chain(master, squash, half, top, c.destination)
  return { effects, duck, blur, far, down, tune, master }
}

// ---- the context (made at the first press: browsers hold one made before it, and complain), and what's kept: muted or not. Till then the
// effects and the music are decoded by an offline one
const AC = globalThis.AudioContext || globalThis.webkitAudioContext // (older iOS has only the prefixed one; with none, the game's silent)
const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext
const maker = AC && OAC ? new OAC(1, 1, RATE) : null
if (!maker && typeof window === 'object') console.warn('Web Audio unavailable: the game runs without sound')
const MUTE_KEY = 'sunsetrider.muted', vol = { music: 1, sound: 1 }
let ctx = null, mix = null, muted = false, woken = false, whirr = null
try { muted = localStorage.getItem(MUTE_KEY) === '1' } catch {}
const GAIN = { music: (v) => 0.5 * v * v, sound: (v) => 0.94 * v * v } // as loudness is heard (the music under the effects: at full, as gomblin's is at its 0.7)
const ready = () => ctx && (ctx.state === 'running' || woken) && !muted && !speed.skip
function wake() {
  if (!maker) return
  if (!ctx) {
    ctx = new AC()
    mix = mixer(ctx)
    mix.master.gain.value = muted ? 0 : 1
    mix.tune.gain.value = GAIN.music(vol.music)
    mix.effects.gain.value = GAIN.sound(vol.sound)
    loadSfx() // (if the loading screen hasn't: a story that opens on one screen)
  }
  woken = true // (resuming takes a moment: what this press plays waits for it)
  if (ctx.state !== 'running') ctx.resume().catch(() => {})
  sail()
}
if (typeof window === 'object' && maker) {
  for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(e, wake, true) // browsers want a press first
  document.addEventListener('visibilitychange', () => ctx && (document.hidden ? ((woken = false), ctx.suspend()) : ctx.resume()).catch(() => {}))
  document.addEventListener('click', (e) => e.target.closest?.('button') && sfx('click'), true) // every HTML button (spinbar, menus, dialogs) clicks
}

// decodeAudioData: the promise form is newer than the callback form (older Safari)
const decode = (b) => new Promise((ok, no) => { const p = maker.decodeAudioData(b, ok, no); if (p?.then) p.then(ok, no) })
const get = (url) => fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${url}: ${r.status}`)))).then(decode)
// the effects, by name: each one's buffer, once it's in (one that fails to load stays silent)
const buffers = {}
let sfxLoading = null
const loadSfx = () => (sfxLoading ??= Promise.all(SFX.map((name) => get(`audio/sfx/${name}.mp3`).then((b) => void (buffers[name] = b), (e) => console.warn('sound effect not loaded:', e.message)))))

/** one take, from now: its own source → its gain → a panner → the effects. Returns its source and gain, or nothing if it isn't in yet */
function voice(name, { volume = 1, rate = 1, pan = 0, loop = LOOPS.has(name), at = 0 } = {}) {
  const buffer = buffers[name]
  if (!buffer) return null
  const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain()
  Object.assign(s, { buffer, loop })
  s.playbackRate.value = rate
  g.gain.value = volume
  if (p.pan) p.pan.value = Math.max(-1, Math.min(1, pan))
  chain(s, g, p, mix.effects)
  s.onended = () => (s.disconnect(), g.disconnect(), p.disconnect())
  s.start(ctx.currentTime + at)
  return { s, g }
}
/** a voice let go: faded out over about `fade` s (a cut clicks), and stopped */
function hush(v, fade = 0.05) {
  if (!v || v.gone) return
  v.gone = true
  const t = ctx.currentTime
  v.g.gain.cancelScheduledValues(t)
  v.g.gain.setTargetAtTime(0, t, Math.max(0.005, fade) / 3)
  v.s.stop(t + Math.max(0.02, fade) * 2)
}

const NONE = { stop() {}, rate() {}, ground() {} }
/** a sound: an effect, once (step: the step it's on; what: what it's about, as each has it), or (a loop) running till it's stopped; the engine
 *  is the motor and its tyres. Returns { stop(fade s), rate(×: the engine's speed), ground(on: its tyres on the dirt) }. Silent while a
 *  bonus is skipped */
export function sfx(name, { step = 0, what, volume = 1, rate = 1, pan = 0, loop } = {}) {
  if (!ready()) return NONE
  if (name === 'engine') return engine(volume)
  if (!SFX.includes(name)) return NONE
  if (name === 'wild_drop') volume *= Math.min(1.5, 1 + 0.08 * Math.log2(Math.max(1, what ?? 1))) // (the bigger its multiplier, the louder it rings)
  const v = voice(name, { volume, rate: rate * pitch(name, step), pan, loop })
  if (name === 'reel_stop' && what) voice('reel_held', { volume, pan }) // (the one waited for comes down harder)
  if (LOUD[name]) {
    const now = ctx.currentTime
    mix.duck.gain.cancelScheduledValues(now)
    mix.duck.gain.setTargetAtTime(0.6, now, 0.03)
    mix.duck.gain.setTargetAtTime(1, now + LOUD[name], 0.4)
  }
  if (!v) return NONE
  if (name === 'burnout' && what > 0) setTimeout(() => hush(v, 0.2), what * 1000 + 500) // (it's cut where the burnout ends; this, if nothing does)
  return { stop: (fade = 0.05) => hush(v, fade), rate() {}, ground() {} }
}
/** the bike's motor while it rides: its loop at its speed (1: a dirt bike's working revs), and its tyres on the dirt under it while they touch */
function engine(volume) {
  const motor = voice('engine', { volume: 0.0001 }), dirt = voice('tyres', { volume: 0 })
  if (!motor) return NONE
  let speed = 1, grip = true
  motor.g.gain.setTargetAtTime(volume, ctx.currentTime, 0.03)
  const set = (t) => {
    motor.s.playbackRate.setTargetAtTime(Math.min(1.8, 0.55 + 0.5 * speed), ctx.currentTime, t)
    if (dirt) (dirt.g.gain.setTargetAtTime(grip ? volume * Math.min(1, 0.4 + 0.4 * speed) : 0, ctx.currentTime, 0.03), dirt.s.playbackRate.setTargetAtTime(0.8 + 0.2 * speed, ctx.currentTime, t))
  }
  set(0.001)
  return {
    rate(r) { r = Math.max(0.3, Math.min(3, r)); if (Math.abs(r - speed) > 0.005) ((speed = r), set(0.08)) }, // (it's told each frame)
    ground(on) { if (grip !== !!on) ((grip = !!on), set(0.08)) },
    stop(fade = 0.15) { // (it goes off the board: its note falls as it goes)
      motor.s.playbackRate.setTargetAtTime(Math.min(1.8, 0.55 + 0.5 * speed) * 0.82, ctx.currentTime, fade * 2)
      hush(motor, fade * 3)
      hush(dirt, fade * 3)
    },
  }
}
let waits = null // the anticipation that sounds
/** a reel's waited for, d s; n: how much hangs on it (the more, the higher and louder the bed). The music's far off and dull, behind a rock,
 *  till calm() */
export function tension(n, d, pan = 0) {
  calm()
  if (!ready()) return
  const k = Math.max(1, Math.min(4, n)) - 1
  waits = voice('anticipation', { volume: 0.75 + 0.15 * k, rate: semis(1.5 * k), pan: pan * 0.5 })
  if (!waits) return
  const w = waits
  setTimeout(() => waits === w && calm(), (d + 1) * 1000) // (calm() ends it; this, if nothing does)
  far(320, 0.4, 0.09)
}
/** it's stopped: what was left of it cut short, the music back */
export function calm() {
  if (!waits || !ctx) return
  hush(waits, 0.1)
  waits = null
  far(open(ctx), 1, 0.45)
}
function far(hz, gain, t) {
  for (const [p, to] of [[mix.blur.frequency, hz], [mix.far.gain, gain]]) (p.cancelScheduledValues(ctx.currentTime), p.setTargetAtTime(to, ctx.currentTime, t))
}
/** the reels' own noise while they turn. 0 stops it; else how many reels are still going (of 1): quieter and slower as they come down */
export function reels(level) {
  if (!ctx) return
  if (!level) return void (whirr && (hush(whirr, 0.15), (whirr = null)))
  if (!whirr && !ready()) return
  whirr ??= voice('reels', { volume: 0 })
  if (!whirr) return
  whirr.g.gain.setTargetAtTime(0.4 + 0.6 * level, ctx.currentTime, 0.08)
  whirr.s.playbackRate.setTargetAtTime(0.85 + 0.15 * level, ctx.currentTime, 0.1)
}

// ---- the music: the base game's and the free spins' (tools/music.py). Each file has a little of its end before its start and of its start
// after its end, so wherever a decoder's padding puts it, the stretch between from and to [s] joins itself
const track = (name, bars, bpm) => ({ url: `audio/${name}.m4a`, from: 0.2, to: 0.2 + (bars * 4 * 60) / bpm })
export const TRACKS = { base: track('theme', 48, 140), bonus: track('bonus', 32, 168) }
let wanted = 'base', band = null // what's wanted ('base', 'bonus', none); what plays: { kind, s, g }
const loading = {}
const fetched = (kind) => (loading[kind] ??= get(TRACKS[kind].url).catch((e) => ((loading[kind] = null), Promise.reject(e))))
/** for the loading screen: the base game's music and every effect, fetched and decoded (the free spins' music follows, unwaited) */
export function load() {
  if (!maker) return Promise.resolve()
  return Promise.all([fetched('base').then(() => void fetched('bonus').catch(() => {}), () => {}), loadSfx()])
}
async function sail() { // plays what's wanted, if it may be heard. The last goes on till the next is there
  if (!wanted || !ctx || muted || !vol.music) return
  const kind = wanted
  let buffer
  try { buffer = await fetched(kind) } catch { return }
  if (wanted !== kind) return
  if (band?.kind !== kind) {
    if (band) fade(band)
    const s = ctx.createBufferSource(), g = ctx.createGain(), { from, to } = TRACKS[kind]
    Object.assign(s, { buffer, loop: true, loopStart: from, loopEnd: to })
    g.gain.value = 0
    chain(s, g, mix.duck)
    s.start(0, from)
    band = { kind, s, g }
  }
  band.g.gain.setTargetAtTime(1, ctx.currentTime, 0.4)
}
function fade(b) {
  b.g.gain.setTargetAtTime(0, ctx.currentTime, 0.4)
  setTimeout(() => (b.s.stop(), b.g.disconnect()), 2500)
}
/** which music: 'base', 'bonus', or none. The old fades out, the new comes in from its top */
export function music(kind) {
  wanted = kind || null
  if (!ctx) return // (it's sailed at the first press)
  if (wanted) return void sail()
  if (band) (fade(band), (band = null))
}
/** a big moment's up (a win screen, the free spins' start): the music steps back under it */
export function duck(on) {
  if (ctx) mix.down.gain.setTargetAtTime(on ? 0.35 : 1, ctx.currentTime, on ? 0.1 : 0.5)
}
/** the bar's sliders, 0-100 */
export function setVolume(musicPct, sfxPct) {
  vol.music = Math.max(0, Math.min(1, musicPct / 100))
  vol.sound = Math.max(0, Math.min(1, sfxPct / 100))
  if (!ctx) return // (it's set as it's made)
  mix.tune.gain.setTargetAtTime(GAIN.music(vol.music), ctx.currentTime, 0.03)
  mix.effects.gain.setTargetAtTime(GAIN.sound(vol.sound), ctx.currentTime, 0.03)
  sail()
}
export const isMuted = () => muted
/** the sound on/off button: every sound at once, remembered for the next visit */
export function setMuted(on) {
  muted = !!on
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0') } catch {}
  if (ctx) mix.master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.02)
  if (!muted) wake()
}
