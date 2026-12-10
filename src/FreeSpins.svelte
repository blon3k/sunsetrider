<script>
  import { onMount } from 'svelte'
  import { sfx } from './sr/sound.js'
  import CORNERS from './fs-corners.json'

  // BONUS FS intro (Figma 32:307): the game blurred and darkened behind; the emblem builds itself (the dial pops in, the bolts flash on behind
  // it, the flags swing up), the spins' number slams into the empty dial with a flash and a shock ring, FREE SPINS rises under it, the
  // tyre piles roll in to the screen's own corners; then the explainer and PRESS TO CONTINUE. All of it keeps moving after (the flags wave,
  // the bolts crackle, the tyres rock, the number beats, a shine runs over the title). A press while it builds lands it at its end; a
  // press after closes it (in autoplay it closes by itself after ms).
  let { spins = 8, onclose, ms = 0 } = $props()
  // the spins' number, in our RiderWins (its gold, default palette): as tall as the dial's 8 was, smaller if more digits need it to fit the
  // dial (~210 px across; a digit's ~0.705 em wide)
  const countSize = $derived(Math.min(243, 210 / (String(spins).length * 0.705)))
  // the tyre piles, cut (tools/fs_corners.py) into what moves on its own: the bolts behind them flicker, the flag's loose end flutters about
  // its fold, the dust billows, the pebbles bob, a glint runs round the front wheel's rim. In the cut's px: drawn at half
  const PILES = ['l', 'r'].map((side) => {
    const m = CORNERS[side], box = (b) => `left:${b[0] / 2}px;top:${b[1] / 2}px;width:${b[2] / 2}px;height:${b[3] / 2}px`
    const origin = (b, [x, y]) => `transform-origin:${(x - b[0]) / 2}px ${(y - b[1]) / 2}px`
    return {
      side, size: `width:${m.size[0] / 2}px;height:${m.size[1] / 2}px`, box,
      bolts: Object.keys(m).filter((k) => k.startsWith('bolt')).map((k, i) => ({ src: `img/fs/corner_${side}_${k}.webp`, at: box(m[k]), i })),
      base: box(m.base), rim: box(m.rim), rimSrc: `img/fs/corner_${side}_rim.webp`,
      flag: `${box(m.flag)};${origin(m.flag, m.pivot)};--swing:${m.swing}deg`,
      dust: `${box(m.dust)};${origin(m.dust, m.dustFoot)}`,
      pebbles: m.pebbles.map((_, i) => box(m[`pebble${i}`])),
    }
  })
  let leaving = $state(false), built = $state(false), root, countEl = $state()
  // the number's painted on a canvas (once): a colour font can't take a CSS stroke, and as live text under a filter that scales, the
  // browser rasterises it in tiles and a seam line shows through it. Its black outline is its silhouette stamped round a ring
  const PX = 2, OUTLINE = 0.04, SHADOW = 6
  async function paintCount(el, size, text) {
    const font = `${size}px RiderWins`
    await document.fonts.load(font, text).catch(() => {})
    const r = Math.round(size * OUTLINE * PX), pad = r + (SHADOW + 10) * PX
    const m = document.createElement('canvas').getContext('2d')
    m.font = font
    const w = Math.ceil(m.measureText(text).width * PX) + 2 * pad, h = Math.ceil(size * 1.25 * PX) + 2 * pad
    const glyph = Object.assign(document.createElement('canvas'), { width: w, height: h }), g = glyph.getContext('2d')
    g.font = `${size * PX}px RiderWins`; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(text, w / 2, h / 2)
    const sil = Object.assign(document.createElement('canvas'), { width: w, height: h }), k = sil.getContext('2d')
    k.drawImage(glyph, 0, 0); k.globalCompositeOperation = 'source-in'; k.fillStyle = '#120804'; k.fillRect(0, 0, w, h)
    el.width = w; el.height = h; el.style.width = `${w / PX}px`; el.style.height = `${h / PX}px`
    const c = el.getContext('2d')
    c.clearRect(0, 0, w, h)
    // its drop shadow (the outlined shape, blurred, down a little), then the outline, then the gold
    c.save(); c.shadowColor = 'rgba(0, 0, 0, 0.5)'; c.shadowBlur = SHADOW * PX; c.shadowOffsetY = SHADOW * PX
    c.drawImage(sil, 0, 0); c.restore()
    const n = Math.max(16, 2 * r)
    for (let i = 0; i < n; i++) c.drawImage(sil, r * Math.cos((i / n) * 2 * Math.PI), r * Math.sin((i / n) * 2 * Math.PI))
    c.drawImage(glyph, 0, 0)
  }
  $effect(() => { if (countEl) paintCount(countEl, countSize, String(spins)) })
  const sparks = Array.from({ length: 30 }, (_, i) => ({ x: 560 + ((i * 97) % 820), d: (i * 0.29) % 2.6, t: 1.8 + ((i * 0.43) % 1.6), s: 0.5 + ((i * 0.61) % 1) }))
  const BUILD_MS = 1900
  // the flags (art.py: each its pole, and its cloth, in the emblem's box): the cloth in strips, a wave run through them from the pole out,
  // the further from the pole the more it moves. How hard it waves follows what's going on: it unfurls as they swing up, cracks as the
  // number slams in, ripples in gusts after, and whips as it all goes
  const FLAGS = [
    { side: 'l', pole: [193, 0, 114.5, 169], cloth: [8, 28.5, 300, 247.5], hoist: 308, phase: 0 },
    { side: 'r', pole: [380.5, 0.5, 114.5, 168.5], cloth: [380.5, 22.5, 299.5, 253.5], hoist: 380.5, phase: 1.7 },
  ]
  const STRIPS = 22
  const strips = FLAGS.map(() => [])
  /** a strip's element, kept for flutter() (an action: they're only written, never read by the markup) */
  const keep = (el, [j, i]) => { strips[j][i] = el; return { destroy: () => (strips[j][i] = null) } }
  let t0 = 0, raf = 0, phase = 0, gone = -1, last = 0
  /** how hard the cloth's going at t (s since it opened) */
  const strength = (t) => {
    const after = (at, k, fall) => (t > at ? k * Math.exp(-(t - at) / fall) : 0)
    return 1 + 0.3 * Math.sin(0.9 * t) * Math.sin(0.37 * t + 1) + after(0.55, 2.2, 0.5) + after(0.95, 1.8, 0.3) + (gone >= 0 ? 3 * Math.min(1, (t - gone) / 0.15) : 0)
  }
  function flutter(now) {
    raf = requestAnimationFrame(flutter)
    const t = (now - t0) / 1000, k = strength(t), dt = last ? Math.min(0.05, (now - last) / 1000) : 0
    last = now
    phase += (6.2 + 3.2 * (k - 1)) * dt
    FLAGS.forEach((f, j) => {
      const [x, , w] = f.cloth, sw = w / STRIPS
      const y = (cx) => { const d = Math.min(1, Math.abs(cx - f.hoist) / w); return 8.5 * k * d ** 1.25 * Math.sin(phase + f.phase - 5.8 * d) }
      strips[j].forEach((el, i) => {
        if (!el) return
        const a = x + i * sw, ya = y(a), yb = y(a + sw), lit = 1 + 0.012 * (yb - ya) * (f.side === 'l' ? -1 : 1)
        el.style.transform = `translateY(${(ya + yb) / 2}px) skewY(${Math.atan2(yb - ya, sw)}rad)`
        el.style.filter = `brightness(${lit.toFixed(3)})`
      })
    })
  }
  let slamTimer = 0, slammed = false
  const slam = () => slammed || ((slammed = true), sfx('slam'))
  onMount(() => {
    sfx('bonus_intro')
    t0 = performance.now()
    raf = requestAnimationFrame(flutter)
    slamTimer = setTimeout(slam, 900)
    const b = setTimeout(() => (built = true), BUILD_MS)
    const c = ms ? setTimeout(close, ms) : 0
    return () => (clearTimeout(slamTimer), clearTimeout(b), clearTimeout(c), cancelAnimationFrame(raf))
  })
  /** everything that's still building, at its end (the loops started where they'd be) */
  function skip() {
    built = true
    t0 = Math.min(t0, performance.now() - BUILD_MS) // (the flags too: at their gusts, not unfurling)
    clearTimeout(slamTimer)
    slam()
    for (const a of root?.getAnimations({ subtree: true }) ?? []) {
      const { iterations, delay } = a.effect.getTiming()
      if (iterations !== Infinity) a.finish()
      else if (a.currentTime < delay && !a.effect.target.classList.contains('spark')) a.currentTime = delay // (the sparks keep their stagger)
    }
  }
  function close() {
    if (leaving) return
    leaving = true
    gone = (performance.now() - t0) / 1000
    sfx('go')
    setTimeout(() => onclose?.(), 520)
  }
  /** a press: to the end, or away */
  export function press() { built ? close() : skip() }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="fs" class:leaving onpointerdown={press} bind:this={root}>
  <div class="blur"></div>
  <!-- the tyre piles: at the screen's bottom corners whatever its shape, at the frame's scale -->
  {#each PILES as p (p.side)}
    <div class="corner {p.side}">
      <div class="tyres" style={p.size}>
        {#each p.bolts as b (b.i)}
          <img class="pile-glow" src={b.src} alt="" style="{b.at};animation-delay:{1.3 + 0.7 * b.i}s" />
          <img class="pile-bolt" src={b.src} alt="" style="{b.at};animation-delay:{1.3 + 0.7 * b.i}s" />
        {/each}
        <img src="img/fs/corner_{p.side}_base.webp" alt="" style={p.base} />
        <i class="pile-sweep" style="{p.rim};-webkit-mask:url({p.rimSrc}) 0 0/100% 100%;mask:url({p.rimSrc}) 0 0/100% 100%"></i>
        <img class="pile-flag" src="img/fs/corner_{p.side}_flag.webp" alt="" style={p.flag} />
        {#each p.pebbles as at, i (i)}<img class="pile-pebble" src="img/fs/corner_{p.side}_pebble{i}.webp" alt="" style="{at};animation-delay:{1.3 + 0.35 * i}s" />{/each}
        <img class="pile-dust" src="img/fs/corner_{p.side}_dust.webp" alt="" style={p.dust} />
      </div>
    </div>
  {/each}
  <div class="design">
    <img class="rays" src="img/welcome/rays.webp" alt="" />
    <i class="light"></i>
    {#each sparks as p}<i class="spark" style:left="{p.x}px" style:--d="{p.d}s" style:--t="{p.t}s" style:--s={p.s}></i>{/each}
    <div class="emblem">
      <div class="quake">
        <img class="bolts" src="img/fs/emblem_bolts.webp" alt="" />
        {#each FLAGS as f, j}
          <div class="flag {f.side}">
            {#each { length: STRIPS } as _, i}
              {@const sw = f.cloth[2] / STRIPS}
              <div class="strip" use:keep={[j, i]} style:left="{f.cloth[0] + i * sw}px" style:top="{f.cloth[1]}px" style:width="{sw + 2.5}px" style:height="{f.cloth[3]}px">
                <img src="img/fs/flag_{f.side}_cloth.webp" alt="" style:left="{-i * sw}px" style:width="{f.cloth[2]}px" style:height="{f.cloth[3]}px" />
              </div>
            {/each}
            <img class="pole" src="img/fs/flag_{f.side}_pole.webp" alt="" style:left="{f.pole[0]}px" style:top="{f.pole[1]}px" style:width="{f.pole[2]}px" style:height="{f.pole[3]}px" />
          </div>
        {/each}
        <img class="core" src="img/fs/emblem_core.webp" alt="" />
        <i class="ring"></i>
        <canvas class="count" aria-hidden="true" bind:this={countEl}></canvas>
        <i class="flash"></i>
      </div>
    </div>
    <div class="title"><img src="img/fs/title.webp" alt="Free spins" /><i class="shine" style="-webkit-mask: url(img/fs/title.webp) 0 0 / 100% 100%; mask: url(img/fs/title.webp) 0 0 / 100% 100%"></i></div>
    <p class="explain">Quick explainer how the bonus work for example this and this..</p>
    <p class="press">PRESS TO CONTINUE</p>
  </div>
  <p class="sr" aria-live="polite">{spins} free spins</p>
</div>

<style>
  .fs { position: fixed; inset: 0; z-index: 170; cursor: pointer; } /* (over the bottom bar: it blurs with the game) */
  .fs > * { pointer-events: none; }
  /* (faded each on its own: an opacity on .fs would cut the blur off from the game under it) */
  .blur { position: absolute; inset: 0; backdrop-filter: blur(14px) brightness(0.36) saturate(0.85); -webkit-backdrop-filter: blur(14px) brightness(0.36) saturate(0.85); background: radial-gradient(ellipse at 50% 42%, rgba(30, 8, 4, 0.2), rgba(0, 0, 0, 0.55) 75%); animation: fade-in 0.45s ease-out both; }
  @keyframes fade-in { from { opacity: 0; } }

  /* ---- the light behind ---- */
  .rays { left: 984px; top: 380px; width: 1700px; height: 1700px; translate: -50% -50%; opacity: 0.1; mix-blend-mode: plus-lighter; mask-image: radial-gradient(circle, #000 18%, transparent 60%); animation: turn 36s linear infinite, fade-in 1s 0.3s both; }
  @keyframes turn { to { rotate: 360deg; } }
  .light { left: 984px; top: 400px; width: 900px; height: 700px; translate: -50% -50%; border-radius: 50%; background: radial-gradient(closest-side, rgba(255, 150, 30, 0.35), transparent); mix-blend-mode: plus-lighter; animation: fade-in 0.8s 0.25s both, glow 2.4s 1s ease-in-out infinite alternate; }
  @keyframes glow { to { opacity: 0.6; scale: 1.08; } }
  .spark { top: 760px; width: calc(10px * var(--s)); height: calc(10px * var(--s)); border-radius: 50%; background: radial-gradient(circle, #fff6c0, #ffa81e 45%, transparent 70%); mix-blend-mode: plus-lighter; opacity: 0; animation: rise var(--t) calc(0.8s + var(--d)) ease-out infinite; }
  @keyframes rise { 0% { opacity: 0; translate: 0 0; } 15% { opacity: 1; } 100% { opacity: 0; translate: 30px -620px; } }

  /* ---- the emblem (Figma's at 640, 101.5; its layers all the box's size); the dial's middle at (343, 304) ---- */
  .emblem { left: 640px; top: 101.5px; width: 688px; height: 527.5px; transform-origin: 343px 304px; animation: bob 3.2s 1.9s ease-in-out infinite alternate; }
  @keyframes bob { from { translate: 0 0; rotate: -0.6deg; } to { translate: 0 -10px; rotate: 0.6deg; } }
  .quake { position: absolute; inset: 0; animation: quake 0.45s 0.95s linear both; }
  @keyframes quake { 0%, 100% { translate: 0 0; } 15% { translate: -9px 6px; } 30% { translate: 8px -5px; } 45% { translate: -6px -4px; } 60% { translate: 5px 4px; } 80% { translate: -2px 1px; } }
  .quake > img { position: absolute; inset: 0; width: 100%; height: 100%; }
  /* the dial: pops in turning */
  .core { transform-origin: 343px 304px; animation: pop 0.7s 0.15s cubic-bezier(0.2, 1.5, 0.35, 1) both; }
  @keyframes pop { from { scale: 0.15; rotate: -25deg; opacity: 0; } 45% { opacity: 1; } }
  /* the bolts: flash on where they are (they stay put: nothing scales them out), then crackle */
  .bolts { animation: shoot 0.4s 0.45s ease-out both, crackle 1.6s 1.2s steps(1) infinite; }
  @keyframes shoot { from { opacity: 0; filter: brightness(3); } 40% { opacity: 1; } }
  @keyframes crackle { 0%, 100% { filter: brightness(1); } 8% { filter: brightness(1.7) drop-shadow(0 0 14px #ffc640); } 14% { filter: brightness(1.05); } 20% { filter: brightness(1.5) drop-shadow(0 0 10px #ffc640); } 28% { filter: brightness(1); } 62% { filter: brightness(1.35) drop-shadow(0 0 8px #ff9a20); } 68% { filter: brightness(1); } }
  /* the flags: each swings up about where its pole goes behind the dial, then sways on it; the cloth's wave is flutter()'s */
  .flag { position: absolute; inset: 0; animation: swing 0.8s 0.55s cubic-bezier(0.25, 1.7, 0.4, 1) both, sway 2.3s 1.4s ease-in-out infinite alternate; }
  .flag.l { transform-origin: 288px 210px; --swing: -55deg; --sway: -2.5deg; --whip: -24deg; }
  .flag.r { transform-origin: 398px 210px; --swing: 55deg; --sway: 2.5deg; --whip: 24deg; animation-delay: 0.62s, 1.75s; }
  .flag > * { position: absolute; }
  .strip { overflow: hidden; transform-origin: 50% 0; will-change: transform; backface-visibility: hidden; }
  .strip img { position: absolute; top: 0; max-width: none; }
  @keyframes swing { from { rotate: var(--swing); opacity: 0; } 30% { opacity: 1; } }
  @keyframes sway { from { rotate: 0deg; } to { rotate: var(--sway); } }
  .leaving .flag { animation: whip 0.4s cubic-bezier(0.4, 0, 0.7, 0.5) both; }
  @keyframes whip { to { rotate: var(--whip); } }
  /* the number: slams into the dial, then beats */
  .count { position: absolute; left: 343px; top: 304px; translate: -50% -50%; margin: 0; animation: slam 0.5s 0.8s cubic-bezier(0.3, 1.7, 0.45, 1) both, beat 1.6s 2s ease-in-out infinite; }
  @keyframes slam { from { scale: 3.2; opacity: 0; filter: blur(6px); } 60% { opacity: 1; filter: none; } }
  @keyframes beat { 0%, 40%, 100% { scale: 1; } 12% { scale: 1.09; } 24% { scale: 0.98; } }
  .flash { position: absolute; left: 343px; top: 304px; width: 420px; height: 420px; translate: -50% -50%; border-radius: 50%; background: radial-gradient(closest-side, #fff, rgba(255, 200, 80, 0.6) 40%, transparent); mix-blend-mode: plus-lighter; opacity: 0; animation: flash 0.6s 1s ease-out both; }
  @keyframes flash { 0% { opacity: 0; scale: 0.3; } 20% { opacity: 1; } 100% { opacity: 0; scale: 1.5; } }
  .ring { position: absolute; left: 343px; top: 304px; width: 260px; height: 260px; translate: -50% -50%; border-radius: 50%; border: 10px solid #ffd860; box-shadow: 0 0 30px #ffa81e, inset 0 0 20px #ffa81e; mix-blend-mode: plus-lighter; opacity: 0; animation: shock 0.8s 1s cubic-bezier(0.1, 0.7, 0.3, 1) forwards; }
  @keyframes shock { 0% { opacity: 1; scale: 0.6; border-width: 18px; } 100% { opacity: 0; scale: 3.4; border-width: 1px; } }

  /* ---- FREE SPINS (692, 529): rises, then a shine runs over it now and then (masked to the title, inline: its url from the page's) ---- */
  .title { left: 693.5px; top: 530.5px; width: 605.5px; height: 138px; animation: rise-in 0.6s 0.55s cubic-bezier(0.2, 1.4, 0.4, 1) both, sway 2.6s 1.6s ease-in-out infinite alternate; }
  .title img { width: 100%; height: 100%; display: block; }
  @keyframes rise-in { from { translate: 0 70px; scale: 0.7; opacity: 0; } }
  @keyframes sway { to { scale: 1.035; } }
  .shine { position: absolute; inset: 0; background: linear-gradient(105deg, transparent 42%, rgba(255, 255, 255, 0.85) 50%, transparent 58%) 0 0 / 300% 100% no-repeat; mix-blend-mode: plus-lighter; animation: sweep 3s 1.3s ease-in-out infinite both; }
  @keyframes sweep { 0% { background-position: 100% 0; } 45%, 100% { background-position: 0 0; } }

  /* ---- the tyre piles: Figma's (-29, 506.5) and (1352, 540.5) are off the frame's sides and bottom by as much off the screen's ---- */
  .corner { position: fixed; bottom: 0; --k: var(--gs, 1); }
  .corner.l { left: 0; width: 583.5px; height: 591.5px; transform-origin: 0 100%; transform: translate(calc(-29px * var(--k)), calc(18px * var(--k))) scale(var(--k)); }
  .corner.r { right: 0; width: 597.5px; height: 575px; transform-origin: 100% 100%; transform: translate(calc(29.5px * var(--k)), calc(35.5px * var(--k))) scale(var(--k)); }
  @media (max-aspect-ratio: 20/21) { .corner { --k: calc(var(--gs, 1) * 0.6); } }
  .tyres { position: relative; animation: roll-in 0.9s 0.35s cubic-bezier(0.2, 1.25, 0.4, 1) both, rock 1.9s 1.3s ease-in-out infinite alternate; }
  .l .tyres { --from: -520px; --rock: -1.6deg; transform-origin: 30% 100%; }
  .r .tyres { --from: 520px; --rock: 1.6deg; transform-origin: 70% 100%; animation-delay: 0.42s, 1.55s; }
  @keyframes roll-in { from { translate: var(--from) 140px; rotate: calc(var(--from) / -30 * 1deg); } }
  /* the piles' pieces (all of them in place at rest: each move only ever goes one way from the art) */
  .tyres > * { position: absolute; display: block; }
  .pile-bolt { animation: flicker 2.9s infinite; }
  .pile-glow { filter: blur(7px) brightness(1.7) saturate(1.3); opacity: 0; animation: aura 2.9s infinite; }
  .r .pile-bolt, .r .pile-glow { animation-duration: 3.4s; }
  .pile-flag { animation: flutter 2.3s 1.2s ease-in-out infinite; }
  .r .pile-flag { animation-duration: 2.7s; animation-delay: 1.5s; }
  .pile-dust { animation: billow 2.6s 1.2s ease-in-out infinite alternate; }
  .pile-pebble { animation: bob 1.4s ease-in-out infinite alternate; }
  .pile-sweep { background: linear-gradient(115deg, transparent 40%, rgba(255, 244, 210, 0.95) 50%, transparent 60%) no-repeat; background-size: 300% 100%; background-position: 150% 0; mix-blend-mode: plus-lighter; animation: sweep 3.6s 1.6s ease-in-out infinite; }
  .r .pile-sweep { animation-delay: 2.4s; }
  @keyframes flicker { 0%, 30%, 38%, 62%, 100% { filter: none; } 33% { filter: brightness(1.45); } 35% { filter: brightness(1.1); } 36% { filter: brightness(1.35); } 50% { filter: brightness(1.15); } }
  @keyframes aura { 0%, 26%, 70%, 100% { opacity: 0; scale: 1; } 34% { opacity: 0.9; scale: 1.08; } 40% { opacity: 0.5; scale: 1.05; } 50% { opacity: 0.7; scale: 1.1; } }
  @keyframes flutter { 0%, 100% { rotate: 0deg; } 22% { rotate: var(--swing); } 34% { rotate: calc(var(--swing) * 0.55); } 46% { rotate: calc(var(--swing) * 0.85); } 70% { rotate: calc(var(--swing) * 0.2); } }
  @keyframes billow { from { scale: 1; } to { scale: 1.05 1.07; } }
  @keyframes bob { from { translate: 0 0; } to { translate: 0 -9px; } }
  @keyframes sweep { 0% { background-position: 150% 0; } 45%, 100% { background-position: -50% 0; } }
  @keyframes rock { from { rotate: 0deg; translate: 0 0; } to { rotate: var(--rock); translate: 0 -7px; } }

  /* ---- the explainer (709, 766; 562 × 84) and the press (792, 970), in Rider ---- */
  .explain { left: 735px; top: 766px; width: 510px; margin: 0; text-align: center; font: 400 26px/1.5 Rider, sans-serif; letter-spacing: 0.02em; text-transform: uppercase; color: #fff; animation: fade-up 0.5s 1.25s both; }
  .press { left: 660px; width: 600px; top: 970px; margin: 0; text-align: center; font: 400 40px/1 Rider, sans-serif; letter-spacing: 0.04em; color: #fff; animation: fade-up 0.5s 1.5s both, blink 1.4s 2s ease-in-out infinite; }
  @keyframes fade-up { from { opacity: 0; translate: 0 16px; } }
  @keyframes blink { 50% { opacity: 0.45; scale: 0.97; } }

  /* ---- away: the emblem up and out, the title and words down, the tyres back off the corners, the blur last ---- */
  .leaving .blur { animation: fade-out 0.5s 0.05s ease-in both; }
  .leaving .rays, .leaving .light, .leaving .spark { animation: fade-out 0.3s ease-in both; }
  .leaving .emblem { animation: leave-up 0.45s cubic-bezier(0.5, -0.4, 0.8, 0.6) both; }
  .leaving .title { animation: leave-down 0.42s 0.03s cubic-bezier(0.5, -0.4, 0.8, 0.6) both; }
  .leaving .explain, .leaving .press { animation: leave-down 0.35s ease-in both; }
  .leaving .tyres { animation: roll-out 0.5s cubic-bezier(0.5, -0.3, 0.8, 0.6) both; }
  @keyframes fade-out { to { opacity: 0; } }
  @keyframes leave-up { to { scale: 1.25; translate: 0 -40px; opacity: 0; } }
  @keyframes leave-down { to { translate: 0 60px; scale: 0.9; opacity: 0; } }
  @keyframes roll-out { to { translate: var(--from) 160px; rotate: calc(var(--from) / -30 * 1deg); } }

  .sr { position: fixed; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  @media (prefers-reduced-motion: reduce) { .fs *, .fs *::before { animation-duration: 0.01s !important; animation-iteration-count: 1 !important; } }
</style>
