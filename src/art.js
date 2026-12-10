// The game's pictures: public/img (tools/art.py builds them from the Figma exports) and art.json, where each one goes in
// Figma's 1920 × 1080 px ("design px"). A drawable's box is its place there, so drawn with the design → screen matrix it
// lands where Figma has it. Glows, sparks, dust and the like are painted here, once, on canvases.
import { canvas, image } from './stage.js'

/** the pictures the scene draws (App's loader only fetches these: the scene decodes them itself) */
/** the lights' colours (r,g,b) */
export const GLOWS = { white: '255,255,255', gold: '255,201,74', orange: '255,122,30', red: '255,60,40', blue: '63,176,255', violet: '154,61,255', pink: '255,63,210', cream: '255,240,200' }

export const SCENE_DIRS = ['bg', 'main', 'rider', 'sym', 'bike', 'bonus', 'letters']

export async function loadArt() {
  const man = await fetch('img/art.json').then((r) => r.json())
  const names = Object.keys(man).filter((k) => SCENE_DIRS.includes(k.split('/')[0]) && !k.endsWith('/meta'))
  // a few at a time: decoded all at once they're more than iOS likes to hold
  const imgs = {}, queue = [...names]
  await Promise.all(Array.from({ length: 6 }, async () => { for (let n; (n = queue.shift()); ) imgs[n] = await image(`img/${n}.webp`) }))
  return { man, imgs }
}

/** the drawables: every picture at its design box (or, with no box, at 0, 0 in its own px), plus the painted ones */
export function textures(st, { man, imgs }) {
  const T = {}
  for (const [n, img] of Object.entries(imgs)) {
    const b = man[n].box ?? [0, 0, img.width, img.height]
    T[n] = st.texture(img, b[0], b[1], b[2], b[3], 1)
  }
  const paint = (n, w, h, f, box = [-w / 2, -h / 2, w, h]) => {
    const c = canvas(w, h)
    f(c.getContext('2d'), w, h)
    T[n] = st.texture(c, ...box, 1)
  }
  // soft round lights, white in the middle and gone at the rim, one per colour (the renderer has no tint)
  for (const [k, c] of Object.entries(GLOWS))
    paint(`glow_${k}`, 128, 128, (g, w) => {
      const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
      for (const [o, a] of [[0, 1], [0.2, 0.8], [0.45, 0.42], [0.7, 0.14], [1, 0]]) r.addColorStop(o, `rgba(${c},${a})`)
      g.fillStyle = r
      g.fillRect(0, 0, w, w)
    }, [-0.5, -0.5, 1, 1])
  // Figma's SHINE_SUN: #FFD954, 128 × 125, blurred 99: a wide, flat-topped glow
  paint('shine', 256, 256, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
    for (let i = 0; i <= 10; i++) { const o = i / 10; r.addColorStop(o, `rgba(255,217,84,${Math.exp(-((o * 2.3) ** 2)).toFixed(3)})`) }
    g.fillStyle = r
    g.fillRect(0, 0, w, w)
  }, [-0.5, -0.5, 1, 1])
  // a plain white px, for flat rects (the board's back, a flash)
  paint('white', 4, 4, (g) => ((g.fillStyle = '#fff'), g.fillRect(0, 0, 4, 4)), [0, 0, 1, 1])
  // Figma's FOREGROUND OVERLAY: transparent at its top, #000 at its bottom; drawn at 0.375 (75 % × fill 50 %)
  paint('fade', 4, 128, (g, w, h) => {
    const r = g.createLinearGradient(0, 0, 0, h)
    r.addColorStop(0, 'rgba(38,18,8,0)')
    r.addColorStop(1, 'rgba(0,0,0,1)')
    g.fillStyle = r
    g.fillRect(0, 0, w, h)
  }, [0, 0, 1, 1])
  // a four-pointed glint (the helmet's star, the trophy's sparkle, the win's glitter)
  paint('star', 128, 128, (g, w) => {
    g.translate(w / 2, w / 2)
    const ray = (len, wid, a) => {
      g.save(); g.rotate(a)
      const r = g.createLinearGradient(0, -len, 0, len)
      r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(0.5, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = r
      g.beginPath(); g.moveTo(0, -len); g.quadraticCurveTo(wid, 0, 0, len); g.quadraticCurveTo(-wid, 0, 0, -len); g.fill()
      g.restore()
    }
    ray(62, 9, 0); ray(62, 9, Math.PI / 2); ray(34, 5, Math.PI / 4); ray(34, 5, -Math.PI / 4)
    const c = g.createRadialGradient(0, 0, 0, 0, 0, 22)
    c.addColorStop(0, 'rgba(255,255,255,1)'); c.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = c; g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill()
  }, [-0.5, -0.5, 1, 1])
  // dust: a soft lump; smoke: many lumps, its rim faded (vapour, not a disc)
  for (const [k, c] of [['mote', '255,226,176'], ['ember', '255,170,60']])
    paint(k, 32, 32, (g, w) => {
      const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2)
      r.addColorStop(0, `rgba(${c},1)`); r.addColorStop(0.4, `rgba(${c},0.5)`); r.addColorStop(1, `rgba(${c},0)`)
      g.fillStyle = r; g.fillRect(0, 0, w, w)
    }, [-0.5, -0.5, 1, 1])
  // a far bird: a dark V (it flaps by being squashed)
  paint('bird', 48, 24, (g) => {
    g.fillStyle = '#3a1424'
    g.beginPath(); g.moveTo(1, 6); g.quadraticCurveTo(14, 4, 24, 16); g.quadraticCurveTo(34, 4, 47, 6); g.quadraticCurveTo(34, 9, 24, 21); g.quadraticCurveTo(14, 9, 1, 6); g.fill()
  }, [-0.5, -0.66, 1, 1])
  // the wind's things (backdrop.js): a leaf torn off a bush (ochre, its shaded half darker, flat like the land's art); a swoosh
  // of air (white, tapering to its tail, brightest near its head; drawn along a curve); a tumbleweed (a ball of dry, crossing twigs)
  paint('leaf', 32, 16, (g) => {
    const blade = (c, half) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(1, 8)
      g.quadraticCurveTo(12, half ? 8 : -1, 31, 8); if (!half) g.quadraticCurveTo(12, 17, 1, 8); g.fill()
    }
    blade('#bf5819', 0); g.save(); g.beginPath(); g.rect(0, 8, 32, 8); g.clip(); blade('#783c1f', 0); g.restore(); blade('#f6711a', 1)
  }, [-0.5, -0.5, 1, 1])
  paint('streak', 256, 24, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const s = x / w, k = Math.min(1, s / 0.85) ** 1.6 * Math.min(1, (1 - s) / 0.15), r = 2 + 8 * k
      const q = g.createLinearGradient(0, h / 2 - r, 0, h / 2 + r)
      q.addColorStop(0, 'rgba(255,240,214,0)'); q.addColorStop(0.5, `rgba(255,240,214,${k})`); q.addColorStop(1, 'rgba(255,240,214,0)')
      g.fillStyle = q; g.fillRect(x, h / 2 - r, 1, 2 * r)
    }
  }, [0, -0.5, 1, 1])
  paint('tumble', 128, 128, (g, w) => {
    let s = 11
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    g.lineCap = 'round'
    // a dark, see-through heart (so it reads as a ball, not a wire), then the twigs over it, dark to lit
    const core = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, 50)
    core.addColorStop(0, 'rgba(75,42,36,0.55)'); core.addColorStop(0.75, 'rgba(75,42,36,0.3)'); core.addColorStop(1, 'rgba(75,42,36,0)')
    g.fillStyle = core; g.fillRect(0, 0, w, w)
    for (const [c, n, lw] of [['#35201c', 40, 5.5], ['#613522', 50, 4.4], ['#984814', 46, 3.4], ['#bf5819', 34, 2.6], ['#fc8d3e', 16, 1.8]])
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.28, r = 20 + rnd() * 34, b = a + 1.2 + rnd() * 2.2, rr = 16 + rnd() * 40
        g.strokeStyle = c; g.lineWidth = lw; g.beginPath()
        g.moveTo(w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r)
        g.quadraticCurveTo(w / 2 + Math.cos((a + b) / 2 + 0.6) * rr * 1.3, w / 2 + Math.sin((a + b) / 2 + 0.6) * rr * 1.3, w / 2 + Math.cos(b) * r, w / 2 + Math.sin(b) * r)
        g.stroke()
      }
  }, [-0.5, -0.5, 1, 1])
  paint('smoke', 128, 128, (g, w) => {
    let s = 7
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 46; i++) {
      const a = rnd() * 6.28, d = rnd() * 34, x = w / 2 + Math.cos(a) * d, y = w / 2 + Math.sin(a) * d, r = 12 + rnd() * 22
      const q = g.createRadialGradient(x, y, 0, x, y, r)
      q.addColorStop(0, 'rgba(255,255,255,0.09)'); q.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = q; g.fillRect(0, 0, w, w)
    }
    g.globalCompositeOperation = 'destination-in'
    const f = g.createRadialGradient(w / 2, w / 2, w * 0.2, w / 2, w / 2, w / 2)
    f.addColorStop(0, '#fff'); f.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = f; g.fillRect(0, 0, w, w)
  }, [-0.5, -0.5, 1, 1])
  // a drop of spilt fuel (the wild's splash)
  paint('drop', 32, 48, (g) => {
    const r = g.createRadialGradient(16, 30, 2, 16, 28, 16)
    r.addColorStop(0, '#fff6c0'); r.addColorStop(0.45, '#ffb21e'); r.addColorStop(1, 'rgba(219,100,0,0)')
    g.fillStyle = r
    g.beginPath(); g.moveTo(16, 2); g.bezierCurveTo(24, 18, 30, 26, 30, 32); g.arc(16, 32, 14, 0, Math.PI); g.bezierCurveTo(2, 26, 8, 18, 16, 2); g.fill()
  }, [-0.5, -0.66, 1, 1])
  // the rays a winning tile turns behind its icon (the tile's own path2208, as light)
  paint('burst', 256, 256, (g, w) => {
    g.translate(w / 2, w / 2)
    const n = 14
    for (let i = 0; i < n; i++) {
      g.rotate((Math.PI * 2) / n)
      const r = g.createLinearGradient(0, 0, 0, -w / 2)
      r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = r
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-w * 0.07, -w / 2); g.lineTo(w * 0.07, -w / 2); g.fill()
    }
  }, [-0.5, -0.5, 1, 1])
  // a ring (a landing's shock wave, the scatter's ping)
  paint('ring', 128, 128, (g, w) => {
    g.strokeStyle = '#fff'; g.lineWidth = 7; g.shadowColor = '#fff'; g.shadowBlur = 10
    g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 12, 0, 7); g.stroke()
  }, [-0.5, -0.5, 1, 1])
  return T
}
