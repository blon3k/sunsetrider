// The desert behind the board (Figma BG 104:7750, split by tools/bg_split.py): the land with the sky in it, four cloud
// banks billowing and drifting on their own, the sun's shine breathing, heat shimmering off the horizon, Figma's overlay
// darkening the floor, the rocks in front, dust on the air, now and then birds far off, and the sun's rays (path2208)
// turning slowly over it all.
//
// And the wind. A breeze, and every few seconds a gust that sweeps across from the left: its front reaches each thing in
// turn, so the bushes on the floor (each its own piece, the ground behind them repainted) and the rocks' grass bend one
// after another as it passes, each on its own spring (the small ones whip quick, the big ones lean and rock back), their
// leaves trembling and catching the light. A gust tears leaves off and tumbles them along, throws swooshes of air across
// the sky, hurries the clouds and the dust; a big one now and then sends a tumbleweed bouncing over the floor.
import { TAU, ss, clamp, wind, hash, mul, about, tr, sc } from './anim.js'
import { drawRig } from './spine.js'

/** a drawable showing only (x, y, w, h) of another (its box in design px), so a band of it can be drawn on its own */
export const sub = (t, x, y, w, h) => ({ ...t, x, y, w, h, u: t.u + (t.du * (x - t.x)) / t.w, v: t.v + (t.dv * (y - t.y)) / t.h, du: (t.du * w) / t.w, dv: (t.dv * h) / t.h })

// each bank: how far it drifts (px), in how long (s), its phase, and a slow rise and fall
const CLOUDS = [[34, 61, 0.3, 2.5], [26, 47, 2.1, 1.8], [30, 53, 4.0, 2.2], [38, 67, 1.2, 3]]
const HAZE = [376, 520] // the horizon band that shimmers (design y)

// ---- the wind
const FRONT = 1250 // how fast a gust's front crosses (design px/s)
const EVERY = 6.4 // a gust about this often (s), give or take
/** gust i: when its front sets off from the left edge, how strong it is (the odd one a big one) */
const gustOf = (i) => {
  const big = hash(i, 3) > 0.72 || i % 4 === 1 // (and the second, so one comes early)
  return { at: i * EVERY + hash(i, 1) * 3.2, k: (0.55 + 0.5 * hash(i, 2)) * (big ? 1.75 : 1), big }
}
/** a gust's push where its front has been for s seconds: a quick rise, a long fall (peak 1) */
const env = (s) => (s <= 0 ? 0 : ((1 - Math.exp(-s / 0.16)) * Math.exp(-s / 0.85)) / 0.59)
/** how hard the gusts push at x, at t (0 calm … ~2 in a big one) */
export function gust(t, x) {
  let g = 0
  const i0 = Math.floor(t / EVERY)
  for (let i = i0 - 3; i <= i0 + 1; i++) {
    const G = gustOf(i)
    g += G.k * env(t - G.at - (x + 150) / FRONT)
  }
  return g
}
/** the breeze between gusts, about 0 (it sways things both ways) */
const breeze = (t, x) => 0.5 * (wind(t - x / 900) - 0.65) + 0.12 * Math.sin(t * 1.3 + x * 0.004)

// the plants: [key, how far up they bend from (0 the box's foot), how much they give, how quick they are (Hz)]. Bushes are on the
// floor (drawn with the land); tufts on the rocks in front. The small ones quicker
const BUSHES = ['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8', 'b9', 'b10', 'b11', 'b12', 'b13', 'b14', 'b15', 'b16']
const TUFTS = ['tuft_l1', 'tuft_l2', 'tuft_r1', 'tuft_r2']
// the saguaros (tools/bg_front.py cuts them out of the land): stiff, so each rocks whole about the point it stands on (design px)
const CACTI = { cactus_0: [191, 566], cactus_1: [418, 586], cactus_2: [1681, 587] }

// sunsetrider's Spine desert: only its clouds (~28 layers drifting on perspective paths, a 16 s loop); its sky, sun and ground are its own
// painting's, ours are bg/land's. Skeleton units: y up from the frame's foot
const NOT_CLOUDS = new Set(['sky-clean', 'sun', 'sunHalo', 'sunLight', 'foreground']), SPINE = [1, 0, 0, -1, 0, 1080]

export class Backdrop {
  constructor(st, T, desert = null) {
    this.st = st
    this.T = T
    this.desert = desert
    this.motes = Array.from({ length: 46 }, (_, i) => ({ i, x: hash(i, 1) * 2100 - 90, y: 430 + hash(i, 2) * 620, s: 3 + hash(i, 3) * 7, v: 14 + hash(i, 4) * 26, a: 0.12 + hash(i, 5) * 0.3, ph: hash(i, 6) * TAU }))
    this.leaves = [] // torn off, tumbling on the wind
    this.lt = null // the plants' springs: last stepped at
    this.acc = {}
    this.drift = 0 // the dust, carried along by the wind (px)
  }
  /** after pack(): the horizon band, cut from the land; each plant's spring */
  ready() {
    this.haze = sub(this.T['bg/land'], 0, HAZE[0], 1920, HAZE[1] - HAZE[0])
    this.plants = [...BUSHES, ...TUFTS].filter((k) => this.T[`bg/${k}`]).map((k, i) => {
      const t = this.T[`bg/${k}`], h = t.h * 0.92
      // quicker the smaller; the tall ones give more
      return { k, tex: t, x: t.x + t.w / 2, root: t.y + h, h, f: clamp(3.6 - h / 45, 1.5, 3.2), give: clamp(0.55 + h / 160, 0.6, 1.3), b: 0, v: 0, g: 0, ph: hash(i, 7) * TAU, tuft: k.startsWith('tuft') }
    })
    // the cacti: slow and heavy (each its own pace), a lean in the breeze, a rock and a wobble back in a gust
    for (const [k, foot] of Object.entries(CACTI)) {
      const t = this.T[`bg/${k}`], i = this.plants.length
      if (t) this.plants.push({ k, tex: t, x: foot[0], foot, h: t.h, f: 0.95 + 0.3 * hash(i, 3), give: 1, b: 0, v: 0, g: 0, ph: hash(i, 7) * TAU })
    }
  }
  /** the plants' springs, on to t (1/120 s steps): pushed by the breeze and the gusts where each stands */
  step(t) {
    const dt = this.lt === null ? 3 : clamp(t - this.lt, 0, 0.25) // (the first frame warms them up, so a held moment's settled)
    this.lt = t
    for (const p of this.plants ?? []) {
      const w = TAU * p.f
      for (let s = 0; s < dt; s += 1 / 120) {
        const h = Math.min(1 / 120, dt - s), at = t - dt + s, g = gust(at, p.x)
        const target = p.give * (breeze(at, p.x) + 1.15 * g) + 0.1 * Math.sin(at * p.f * 2.1 + p.ph) * (0.3 + g)
        p.v += h * (w * w * (target - p.b) - 2 * 0.22 * w * p.v) // bouncy: it overshoots and rocks back
        p.b += h * p.v
      }
      p.g = gust(t, p.x)
    }
  }
  /** a plant, bent: from its root up, more the higher (an arc, so it doesn't stretch); its leaves trembling, flashing in a gust */
  plant(t, p, B) {
    if (p.foot) return void this.st.draw(p.tex, mul(B, about(p.foot[0], p.foot[1], 1.3 * p.b + 0.25 * Math.sin(t * 0.7 + p.ph), 1, 0, 0, 1 - 0.006 * Math.abs(p.b))))
    const bend = p.b * p.h * 0.26, g = p.g, droop = (bend * bend) / (2 * p.h)
    const n = clamp(Math.round(p.tex.w / 9), 4, 12), k = clamp(Math.round(p.tex.h / 9), 4, 12)
    this.st.mesh(p.tex, n, k, (q) => {
      const up = clamp((p.root - q.y) / p.h)
      if (up <= 0) return
      const u2 = up * up, tremble = (0.6 + 3.2 * g) * u2 * Math.sin(t * 15 + q.x * 0.23 + q.y * 0.11 + p.ph)
      q.x += bend * up ** 1.5 + tremble
      q.y += droop * u2 + 0.5 * tremble * Math.sin(q.x * 0.3)
      q.l = 1 + g * 0.16 * up * (0.5 + 0.5 * Math.sin(t * 9 + q.x * 0.17 - q.y * 0.09))
    }, B)
  }

  /** the sky and land, to just behind the board. B: design → screen for the backdrop (it covers the screen) */
  back(t, B, { calm = 0 } = {}) {
    const { st, T } = this
    st.draw(T['bg/land'], B)
    // the clouds: sunsetrider's, drifting; then our land in front of the sky over them (tools/bg_front.py), so they pass behind the mesas
    if (this.desert && T['bg/front']) {
      drawRig(st, this.desert, 'idle', t, true, mul(B, SPINE), 1, 1, NOT_CLOUDS)
      st.draw(T['bg/front'], B)
    } else CLOUDS.forEach(([amp, per, ph, rise], k) => {
      const c = T[`bg/cloud_${k}`], mid = c.x + c.w / 2, push = gust(t - 0.5, mid) + 0.6 * gust(t - 1.2, mid)
      const dx = amp * Math.sin((TAU * t) / per + ph) + 6 * Math.sin((TAU * t) / (per * 0.43) + ph * 2) + 16 * push, dy = rise * Math.sin((TAU * t) / (per * 0.7) + ph)
      st.mesh(c, 10, 4, (p) => {
        const sw = Math.sin(t * 0.55 + p.x * 0.007 + k * 1.7), up = 1 - p.v
        p.x += dx + (p.x - mid) * 0.02 * push + 4 * up * Math.sin(t * 0.8 + p.y * 0.03 + k)
        p.y += dy + up * (5 * sw - 3 * push) + 2.5 * Math.sin(t * 1.1 + p.x * 0.013 + k * 2)
        p.l = 1 + 0.05 * sw * up
      }, B)
    })
    // birds: a few, far off, crossing the sky now and then (every 26 s, the flock's path seeded by which pass it is)
    const pass = Math.floor(t / 26), f = (t % 26) / 26
    if (f < 0.62 && hash(pass, 9) > 0.35) {
      const dir = hash(pass, 3) > 0.5 ? 1 : -1, y0 = 120 + hash(pass, 4) * 150
      for (let b = 0; b < 3 + Math.floor(hash(pass, 5) * 3); b++) {
        const k = f / 0.62, x = dir > 0 ? -60 + k * 2050 - b * 34 : 1980 - k * 2050 + b * 34, y = y0 + b * 11 - Math.sin(k * 3) * 30 + Math.sin(t * 2 + b) * 4
        const flap = Math.sin(t * (9 + b) + b * 2), s = 12 - b * 0.8
        st.draw(T.bird, mul(B, [s * 1.6 * dir, 0, 0, s * (0.35 + 0.65 * Math.abs(flap)) * (flap < -0.6 ? -0.6 : 1), x, y]), 0.55)
      }
    }
    // the horizon shimmers: the band drawn again over itself, its picture nudged sideways in thin waves rising off the ground
    const n = 24, k = 10
    st.mesh(this.haze, n, k, (p) => {
      const y = HAZE[0] + p.v * (HAZE[1] - HAZE[0]), lift = ss(HAZE[0], HAZE[0] + 40, y) * (1 - ss(HAZE[1] - 50, HAZE[1], y))
      p.u += (lift * (1.3 * Math.sin(y * 0.21 - t * 5.1 + p.u * 9) + 0.7 * Math.sin(y * 0.37 + t * 3.3 - p.u * 15))) / 1920
      p.a = lift
    }, B)
    // the bushes on the floor, in the wind (after the shimmer: it redraws the land, which no longer has them)
    this.step(t)
    for (const p of this.plants) if (!p.tuft) this.plant(t, p, B)
    // swooshes of air: a few with each gust's front, across the sky and the floor, each drawn on then off along its curve
    this.swooshes(t, B)
    // the sun's shine, breathing; then Figma's overlay over the floor
    const b = 1 + 0.035 * Math.sin((TAU * t) / 5.6) + 0.015 * Math.sin((TAU * t) / 2.8 + 1)
    st.draw(T.shine, mul(B, [700 * b, 0, 0, 690 * b, 976, 434]), 0.58 * (1 - calm * 0.5))
    st.draw(T.shine, mul(B, [300 * b, 0, 0, 290 * b, 976, 434]), 0.22, 1, 1)
    st.draw(T.fade, mul(B, [1943, 0, 0, 611, -16, 483]), 0.375)
  }

  /** the rocks in front, their grass, the dust; then the rays (drawn as light). D's the same B */
  front(t, B, dt) {
    const { st, T } = this
    st.draw(T['bg/rock'], B)
    const g = wind(t)
    // the rocks' grass, in the same wind
    for (const p of this.plants) if (p.tuft) this.plant(t, p, B)
    // leaves: torn off the plants a gust's pushing hard, tumbling on, fluttering down
    dt = clamp(dt ?? 0, 0, 0.25)
    for (const p of this.plants) {
      const k = Math.max(0, p.g - 0.45)
      this.acc[p.k] = (this.acc[p.k] ?? 0) + k * (0.8 + p.h / 60) * dt
      while (this.acc[p.k] >= 1 && this.leaves.length < 60) {
        this.acc[p.k]--
        this.leaves.push({ x: p.x + (Math.random() - 0.5) * p.tex.w * 0.6, y: p.root - p.h * (0.6 + 0.4 * Math.random()), vx: 160 + 260 * p.g * Math.random(), vy: -50 - 120 * Math.random(),
          r: Math.random() * TAU, vr: (Math.random() - 0.5) * 16, s: 8 + 7 * Math.random() * (p.tuft ? 1.4 : 1), age: 0, life: 2.2 + Math.random() * 1.6, ph: Math.random() * TAU })
      }
    }
    for (let s = 0; s < dt; s += 1 / 60) {
      const h = Math.min(1 / 60, dt - s)
      for (const l of this.leaves) {
        const push = 120 * (gust(t, l.x) + 0.3)
        l.vx += h * (push - l.vx) * 1.4
        l.vy += h * (140 - l.vy * 0.9) + h * 260 * Math.sin(l.age * 7 + l.ph) // falling, fluttering
        l.x += h * l.vx; l.y += h * l.vy; l.r += h * l.vr; l.age += h
      }
    }
    this.leaves = this.leaves.filter((l) => l.age < l.life && l.x < 2000)
    for (const l of this.leaves) {
      const a = ss(0, 0.15, l.age) * (1 - ss(l.life - 0.6, l.life, l.age)), flip = Math.sin(l.age * 9 + l.ph) // (it turns over as it goes)
      const c = Math.cos(l.r), n = Math.sin(l.r)
      st.draw(T.leaf, mul(B, [c * l.s * 1.6, n * l.s * 1.6, -n * l.s * flip, c * l.s * flip, l.x, l.y]), a)
    }
    // a tumbleweed, on a big gust now and then: rolling in off the left, bouncing over the floor
    this.tumble(t, B)
    // dust on the wind: drifting across the floor, rising and fading; hurried along by a gust
    this.drift += dt * (0.5 + g + 1.4 * gust(t, 960))
    for (const m of this.motes) {
      const x = ((m.x + this.drift * m.v) % 2100) - 90, y = m.y - 18 * Math.sin(t * 0.4 + m.ph) - ((t * 6 + m.i * 40) % 90)
      const a = m.a * (0.6 + 0.4 * Math.sin(t * 0.9 + m.ph)) * ss(380, 520, y)
      st.draw(T.mote, mul(B, [m.s, 0, 0, m.s, x, y]), a)
    }
  }

  /** the air in a gust: swooshes riding its front (two to four, seeded by which gust), each a curve drawn on from its tail and
      off again, some ending in a curl */
  swooshes(t, B) {
    const { st, T } = this
    const i0 = Math.floor(t / EVERY)
    for (let i = i0 - 2; i <= i0; i++) {
      const G = gustOf(i)
      for (let j = 0; j < 2 + Math.floor(hash(i, 11) * 2.99) + (G.big ? 1 : 0); j++) {
        const s = t - G.at - j * 0.22 - hash(i * 7 + j, 4) * 0.3, life = 1.5
        if (s <= 0 || s >= life) continue
        const y0 = (hash(i * 7 + j, 5) > 0.45 ? 470 + hash(i * 7 + j, 6) * 420 : 110 + hash(i * 7 + j, 6) * 220), L = 520 + hash(i * 7 + j, 8) * 380
        const x0 = -250 + FRONT * s * 0.95 - L + hash(i * 7 + j, 9) * 600, amp = 14 + hash(i * 7 + j, 10) * 18, curl = hash(i * 7 + j, 12) > 0.45, R0 = 30 + 20 * hash(i * 7 + j, 13)
        // the curve: a lazy wave, then (for some) a loop up and over at its head
        const pt = (q) => {
          const x = x0 + L * Math.min(q, 0.78) / 0.78, y = y0 + amp * Math.sin(TAU * 1.1 * q + i)
          if (!curl || q <= 0.78) return [x, y]
          const th = ((q - 0.78) / 0.22) * TAU * 0.85
          return [x + R0 * Math.sin(th), y - R0 * (1 - Math.cos(th))]
        }
        const k = s / life, head = Math.min(1, k * 1.7), tail = clamp((k - 0.35) * 1.6) // drawn on, then off
        if (head - tail < 0.01) continue
        const a = 0.5 * Math.min(1, G.k) * (y0 < 400 ? 0.8 : 1)
        st.mesh(T.streak, 24, 1, (p) => {
          const q = tail + (head - tail) * p.u, [x, y] = pt(q), [x2, y2] = pt(Math.min(1, q + 0.01))
          const d = Math.hypot(x2 - x, y2 - y) || 1, w = 9 * (p.v - 0.5) * 2
          p.x = x - ((y2 - y) / d) * w
          p.y = y + ((x2 - x) / d) * w
        }, B, a)
      }
    }
  }

  /** a tumbleweed, on each big gust: in off the left with its front, bouncing ever lower, rolling as it goes, dust where it lands */
  tumble(t, B) {
    const { st, T } = this
    const i0 = Math.floor(t / EVERY)
    for (let i = i0 - 2; i <= i0; i++) {
      const G = gustOf(i)
      if (!G.big) continue
      const s = t - G.at - 0.3
      if (s <= 0 || s > 9) continue
      const r = 44 + 10 * hash(i, 14), lane = 880 + 26 * hash(i, 15), v = 330 + 90 * hash(i, 16)
      const x = -80 + v * s - 14 * s * s, hop = 0.62 // (it slows as the gust dies)
      if (x > 2020) continue
      const n = s / hop, b = Math.floor(n), f = n - b, high = 95 * Math.exp(-0.18 * b) // each hop lower
      const lift = high * 4 * f * (1 - f), land = Math.exp(-f * 14) // squashed just after it lands
      const y = lane - r - lift + 0.12 * r * land
      const spin = (x - -80) / r
      // its shadow on the floor, then it
      st.draw(T.mote, mul(B, [r * 2.4 * (1 - lift / 260), 0, 0, r * 0.45, x, lane - 2]), 0.22, 0)
      const c = Math.cos(spin), q = Math.sin(spin), sq = 1 - 0.14 * land, sx = 2 * r * (1 + 0.1 * land), sy = 2 * r * sq
      st.draw(T.tumble, mul(B, mul([sx, 0, 0, sy, x, y], [c, q, -q, c, 0, 0])), 1)
      if (land > 0.9 && b > 0 && !this.acc[`tw${i}_${b}`]) {
        this.acc[`tw${i}_${b}`] = 1
        for (let d = 0; d < 6; d++) this.leaves.push({ x: x + (d - 3) * 8, y: lane - 6, vx: 60 + d * 20, vy: -60 - 40 * Math.random(), r: Math.random() * TAU, vr: 6, s: 6, age: 0, life: 1, ph: d })
      }
    }
  }

  /** the rays: path2208 over the scene (overlay at 25 % in Figma; here light added), turning about the sun */
  rays(t, B, k = 1, cx = 976, cy = 434) {
    const { st, T } = this
    const r = T['bg/rays'], pulse = 0.85 + 0.15 * Math.sin((TAU * t) / 4.2)
    // its box is centred on (976, 434): turned and moved about that
    st.draw(r, mul(B, mul(tr(cx - 976, cy - 434), about(976, 434, t * 2.2, 1.15))), 0.06 * k * pulse, 1, 1)
  }
}
