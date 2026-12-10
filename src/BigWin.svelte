<script>
  import { onMount } from 'svelte'
  import { TIERS, tierOf } from './game.js'
  import { sfx, duck } from './sr/sound.js'
  import { quantize } from './sr/rgs.js'

  // The win screens (Figma 31:277 small, 31:284 big, 31:316 super, 31:298 epic, 31:305 max): the board darkened, the tier's light from
  // above, its title and the amount in the tier's color font. It counts up through the tiers it reaches (each one punched in with its colour),
  // glitter falling. A press while it counts lands it at the end; another closes it (in autoplay it closes by itself).
  let { x, units, money, any = false, onclose, autoClose = false } = $props()
  // face: the amount's font, RiderWins in the tier's palette (its own font, that palette its default: tools/win_palettes.py)
  const LOOK = {
    small: { title: '#1b1508', glow: '#ffb300', face: 'RiderWins' },
    big: { title: '#001221', glow: '#00aaff', face: 'RiderWinsBlue' },
    super: { title: '#001221', glow: '#9a3dff', face: 'RiderWinsViolet' },
    epic: { title: '#050019', glow: '#c0c6ff', face: 'RiderWinsSilver' },
    max: { title: '#050019', glow: '#ff10d3', face: 'RiderWinsRainbow' },
  }
  const top = tierOf(x) ?? (any ? 'small' : 'big')
  const steps = TIERS.filter((t) => t.at <= x && t.key !== 'small').map((t) => t.key)
  if (!steps.length || top === 'small') steps.splice(0, steps.length, top)
  // how long it counts: longer the bigger
  const COUNT_MS = Math.min(7000, 1600 + 1100 * (steps.length - 1) + Math.log10(1 + x) * 500)
  // The count runs outside Svelte: each frame the amount's canvas is redrawn, only when its digits change. Svelte's state changes just a
  // few times (a new tier, the end), and a new tier re-plays the punch on the same nodes (no remount).
  let tier = $state(steps[0]), done = $state(false), leaving = $state(false)
  const look = $derived(LOOK[tier])
  const digits = (u) => money(u).replace(/[^\d.,]/g, '') // (as Figma: the number alone)
  // Upper bounds for the font's digit and separator advances, in em: of the final amount, so its size stays put while it counts
  const final = digits(units)
  const amountEms = Math.max(1, final.replace(/[.,]/g, '').length * 0.705 + (final.match(/[.,]/g)?.length ?? 0) * 0.218)
  // the count: one smooth curve from 0 to the amount, easing out into the end (no steps, no change of pace at a tier). For a win many
  // times the first tier it runs through the orders of magnitude (log), not straight, so each tier still gets its moment; a smaller one
  // is mostly straight. A tier's punched in as the amount passes it
  const AT = Object.fromEntries(TIERS.map((t) => [t.key, t.at]))
  const marks = steps.map((key, i) => (i ? Math.min(x, AT[key]) : 0))
  const LOG = Math.min(1, Math.max(0, Math.log10(x / 12) / 2)) // (how much of it's in log: none at 12×, all from 1200×)
  const amountAt = (k) => {
    const e = 1 - (1 - k) ** 2.2
    const v = (1 - LOG) * x * e + LOG * Math.expm1(Math.log1p(x) * e) // (× the bet)
    return { n: marks.findLastIndex((m) => v >= m), units: (units * v) / x }
  }
  // glitter: a few dozen falling flakes, each its own path
  const flakes = Array.from({ length: 20 }, (_, i) => ({ x: (i * 41.3) % 100, d: (i * 0.37) % 3.2, t: 2.6 + ((i * 0.71) % 2.2), s: 0.6 + ((i * 0.53) % 1), r: (i * 67) % 360 }))

  let words, amount, raf = 0, t0 = 0, closeTimer = 0, leaveTimer = 0, gone = false, text = digits(0)
  const show = (str) => str !== text && ((text = str), paint())

  // The amount is drawn on a canvas, from each character's picture, made once (with its outline and drop) at the size it's on the screen.
  // As page text, every new digit had the browser paint the colour font's glyphs over again, eight times (the outline's six shadows, the
  // drop, the glyph), at the screen's full resolution, every frame of the count: that was the lag. Now a frame's a few image copies
  const CHARS = '0123456789.,', MARGIN = 0.15 // (the canvas reaches this much of an em past the line, above and below: the outline, the drop)
  const pictures = new Map()
  let em = 0
  /** the characters of a face at em px: each a canvas (the glyph over its outline, over its drop, as the old text-shadow), its advance */
  function glyphs(face) {
    const key = `${face} ${em}`
    if (pictures.has(key)) return pictures.get(key)
    const font = `${em}px ${face}`, meter = document.createElement('canvas').getContext('2d')
    meter.font = font
    const m = meter.measureText('0'), baseline = MARGIN * em + (em - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent
    const a = 0.025 * em, d = 0.018 * em, drop = 0.06 * em, side = Math.ceil(0.15 * em), set = {}
    for (const ch of CHARS) {
      const adv = meter.measureText(ch).width, w = Math.ceil(adv + 2 * side), h = Math.ceil(em * (1 + 2 * MARGIN))
      const solid = (color) => {
        const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d')
        g.font = font
        g.fillText(ch, side, baseline)
        g.globalCompositeOperation = 'source-in' // (a colour font fills in its own colours: made one colour after)
        g.fillStyle = color
        g.fillRect(0, 0, w, h)
        return c
      }
      const pic = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = pic.getContext('2d')
      g.drawImage(solid('rgba(20, 14, 34, 0.7)'), 0, drop)
      const black = solid('#000')
      for (const [ox, oy] of [[0, -a], [a, 0], [0, a], [-a, 0], [d, d], [-d, d]]) g.drawImage(black, ox, oy)
      g.font = font
      g.fillText(ch, side, baseline)
      set[ch] = { pic, adv, side }
    }
    pictures.set(key, set)
    return set
  }
  /** the canvas sized to its box on the screen (design px × the design's scale × the screen's px ratio), the amount drawn again */
  function fitCanvas() {
    if (!amount) return
    const k = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gs')) || 1) * devicePixelRatio
    amount.width = Math.round(amount.offsetWidth * k)
    amount.height = Math.round(amount.offsetHeight * k)
    em = Math.round(amount.height / (1 + 2 * MARGIN))
    paint()
  }
  /** the amount, in the middle of its canvas */
  function paint() {
    if (!amount?.width || !em) return
    const g = amount.getContext('2d'), set = glyphs(LOOK[tier].face), run = Array.from(text, (ch) => set[ch]).filter(Boolean)
    g.clearRect(0, 0, amount.width, amount.height)
    let left = (amount.width - run.reduce((sum, q) => sum + q.adv, 0)) / 2
    for (const q of run) ((g.drawImage(q.pic, Math.round(left - q.side), 0)), (left += q.adv))
  }
  const PUNCH = [{ scale: 0.6, opacity: 0 }, { opacity: 1, offset: 0.4 }, { scale: 1, opacity: 1 }]
  const punch = () => words?.animate(PUNCH, { duration: 550, easing: 'cubic-bezier(0.2, 1.6, 0.4, 1)' })
  const BUMP = [{ scale: 1 }, { scale: 1.16, offset: 0.35 }, { scale: 1 }]
  const bump = () => words?.animate(BUMP, { duration: 480, easing: 'cubic-bezier(0.3, 1.4, 0.5, 1)' })
  let counter = null // the money counter's loop, while it counts
  onMount(() => {
    // the faces it'll use, loaded (they're in no page text, so nothing else asks for them), then the canvas fitted
    Promise.all(steps.map((s) => document.fonts.load(`100px ${LOOK[s].face}`, CHARS))).then(() => gone || fitCanvas())
    addEventListener('resize', fitCanvas)
    sfx(`win_${steps[0]}`)
    counter = sfx('win_count') // (the money counter, under the whole count)
    duck(true) // (the music steps back under it)
    t0 = performance.now()
    punch()
    let at = 0
    const step = (now) => {
      if (gone || done) return
      const k = Math.max(0, Math.min(1, (now - t0) / COUNT_MS)) // (a frame can be stamped before the mount)
      if (k >= 1) return finish()
      raf = requestAnimationFrame(step)
      const { n, units: u } = amountAt(k)
      show(digits(quantize(u)))
      // a new tier, as the count passes it
      if (n !== at) ((at = n), (tier = steps[n]), paint(), bump(), sfx(`win_${steps[n]}`))
    }
    raf = requestAnimationFrame(step)
    return () => ((gone = true), removeEventListener('resize', fitCanvas), cancelAnimationFrame(raf), clearTimeout(closeTimer), clearTimeout(leaveTimer), counter?.stop(), duck(false))
  })
  function finish() {
    if (done || gone) return
    done = true
    cancelAnimationFrame(raf)
    if (tier !== steps.at(-1)) sfx(`win_${steps.at(-1)}`) // (pressed to the end: the tier it got to)
    counter?.stop(0.08)
    sfx('win_end') // (the figure lands)
    tier = steps.at(-1)
    text = ''
    show(final)
    bump()
    if (autoClose) closeTimer = setTimeout(close, 2600)
  }
  function close() {
    if (leaving || gone) return
    leaving = true
    clearTimeout(closeTimer)
    leaveTimer = setTimeout(() => onclose?.(), 220)
  }
  /** a press: to the end, or away (not in its first moment: a tap meant for the game mustn't skip it) */
  export function press() { if (performance.now() - t0 < 400) return; done ? close() : finish() }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="win" class:leaving onpointerdown={press} style:--glow={look.glow}>
  <div class="shade"></div>
  <div class="design">
    <div class="light" class:max={tier === 'max'}></div>
    <img class="rays" src="img/welcome/rays.webp" alt="" />
    {#each flakes as f}<i class="flake" style:left="{f.x}%" style:--d="{f.d}s" style:--t="{f.t}s" style:--s={f.s} style:--r="{f.r}deg"></i>{/each}
    <div class="words" style:--amount-ems={amountEms} bind:this={words}>
      <h2 class="title" style:--drop={look.title}>{tier} win</h2>
      <canvas class="amount" aria-hidden="true" bind:this={amount}></canvas>
    </div>
  </div>
  <p class="sr" aria-live="polite">{#if done}{tier} win, {money(units)}{/if}</p>
</div>

<style>
  .win { position: fixed; inset: 0; z-index: 40; cursor: pointer; animation: in 0.35s ease-out both; }
  .win.leaving { animation: out 0.22s ease-in both; }
  /* away: the words shrink to the middle as it fades, quick */
  .win.leaving .words { animation: shrink 0.22s cubic-bezier(0.5, 0, 0.9, 0.5) both; }
  @keyframes shrink { to { scale: 0.55; opacity: 0; } }
  @keyframes in { from { opacity: 0; } }
  @keyframes out { to { opacity: 0; } }
  /* Figma: a radial shade, rgba(0,0,0,.7) at 30.77 % to .9, at .7 opacity, round (960, 231) */
  .shade { position: absolute; inset: 0; background: radial-gradient(ellipse 120% 110% at 50% 21%, rgba(0, 0, 0, 0.7) 30.77%, rgba(0, 0, 0, 0.9) 100%); opacity: 0.9; }
  .design { overflow: visible; }
  /* the tier's light: Figma's ellipse at (446, -728), 1027 × 1458, blurred 125, plus-lighter */
  .light { left: 446px; top: -728px; width: 1027px; height: 1458px; border-radius: 50%; background: radial-gradient(closest-side, var(--glow), color-mix(in srgb, var(--glow) 40%, transparent) 55%, transparent); opacity: 0.3; animation: breathe 3s ease-in-out infinite alternate; will-change: opacity, scale; }
  .light.max { filter: blur(60px); background: conic-gradient(from 0deg, #a710ff, #ff10d3, #ff4346, #ffea00, #00ff11, #00ffd9, #a710ff); animation: breathe 3s ease-in-out infinite alternate, spin 6s linear infinite; }
  @keyframes breathe { to { opacity: 0.42; scale: 1.06; } }
  @keyframes spin { to { rotate: 360deg; } }
  .rays { left: 960px; top: 520px; width: 1500px; height: 1500px; translate: -50% -50%; opacity: 0.09; animation: turn 40s linear infinite; will-change: rotate; mask-image: radial-gradient(circle, #000 20%, transparent 62%); }
  @keyframes turn { to { rotate: 360deg; } }
  .flake { top: -40px; width: calc(14px * var(--s)); height: calc(14px * var(--s)); background: radial-gradient(circle, #fff 0 18%, var(--glow) 40%, transparent 70%); clip-path: polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%);
    animation: fall var(--t) var(--d) linear infinite; rotate: var(--r); will-change: translate, rotate; }
  @keyframes fall { from { translate: 0 0; } to { translate: 40px 1160px; rotate: calc(var(--r) + 540deg); } }
    /* the amount's middle is the screen's (540); the title sits over it, however big the amount is */
  .words { left: 0; top: 0; width: 1920px; height: 1080px; transform-origin: 960px 540px; will-change: scale, opacity;
    --amount-width: min(1400px, calc(90vw / var(--gs, 1)));
    --amount-size: min(226.465px, calc(var(--amount-width) / var(--amount-ems))); }
  /* the title: Rider 64, white, a hard drop of the tier's dark (0 8 0) */
  .title { position: absolute; left: 0; right: 0; bottom: calc(540px + var(--amount-size) / 2 + 12px); margin: 0; text-align: center; font: 400 64px/1 Rider, sans-serif; text-transform: uppercase; color: #fff; text-shadow: 0 8px 0 var(--drop); }
  /* the amount's canvas: the line (an em of --amount-size, its middle the screen's) and 0.15 em more above and below (MARGIN), the
     design's width; drawn by paint() (its outline and drop are in its pictures, as the old text-shadow had them) */
  .amount { position: absolute; left: 0; top: calc(540px - var(--amount-size) * 0.65); width: 1920px; height: calc(var(--amount-size) * 1.3); }
  .sr { position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  @media (prefers-reduced-motion: reduce) { .flake, .rays, .light { animation: none; } }
</style>
