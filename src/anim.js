// Timing and matrices for the scene's motion. Everything that moves is a pure function of time (its pose at t), so any
// moment can be frozen (?t=) and nothing drifts; only particles keep state.
import { mul, about, I } from './stage.js'
export { mul, about, I }

export const TAU = Math.PI * 2, DEG = 180 / Math.PI
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a, b, k) => a + (b - a) * k
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const tr = (x, y) => [1, 0, 0, 1, x, y]
export const sc = (s, sy = s) => [s, 0, 0, sy, 0, 0]
/** a point through a matrix */
export const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]

/** a spring let go at a = 0: 0 → rings out */
export const boing = (a, f = 2.6, d = 5) => (a <= 0 ? 0 : Math.exp(-d * a) * Math.sin(TAU * f * a))
/** 1 at a = 0 (squashed flat), ringing out to 0 */
export const squash = (a, f = 3, d = 6) => (a <= 0 ? 0 : Math.exp(-d * a) * Math.cos(TAU * f * a))
/** in over i, held to b, out over o */
export const held = (a, i, b, o) => ss(0, i, a) * (1 - ss(b, b + o, a))
export const easeOut = (x) => 1 - (1 - clamp(x)) ** 3
export const easeIn = (x) => clamp(x) ** 3
export const easeInOut = (x) => (x = clamp(x), x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)
/** back out: overshoots by about s × 10 %, then settles */
export const backOut = (x, s = 1.7) => (x = clamp(x) - 1, 1 + x * x * ((s + 1) * x + s))
/** keys [[a, v], …], smoothstepped between, held outside */
export function keys(a, k) {
  if (a <= k[0][0]) return k[0][1]
  for (let i = 1; i < k.length; i++) if (a < k[i][0]) return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * ss(k[i - 1][0], k[i][0], a)
  return k.at(-1)[1]
}
/** the idle loop's length: everything that loops runs a whole number of times in it, so all of it closes together */
export const LOOP = 5.6
export const wave = (t, n = 1, lag = 0) => Math.sin((TAU * n * t) / LOOP - lag)
/** the desert's wind: one for every tuft, cloud and mote, so they gust together */
export const wind = (t) => 0.65 + 0.22 * Math.sin(0.83 * t) + 0.13 * Math.sin(1.91 * t + 1) + 0.08 * Math.sin(3.7 * t)
/** a seeded random in 0…1 from integers */
export const hash = (i, k = 0) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) }
