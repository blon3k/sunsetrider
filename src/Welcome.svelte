<script>
  import { onMount } from 'svelte'
  import { MAX_WIN } from './sr/math.js'
  import { fit } from './fit.js'

  // WELCOME (Figma 4:1693), over the desert (the scene, bare): the logo drops in, the three stone cards rise one after another, their
  // chequered flags waving; the FS emblem bobs with a shine running over it and its HIDDEN EPIC BONUS badge wobbles under a twinkling
  // star; the bike idles on its suspension and now and then pops a wheelie; the titles catch the light. A tap (or a key) goes on.
  // intro: come from the loading screen (its tag in the middle glides up to its place here, its full bar opens into TAP TO CONTINUE)
  let { onstart, intro = false } = $props()
  let leaving = $state(false)
  // ---- the layout, the screen's own (not the 1920 × 1080 frame's): the logo over the three cards, in a row where the screen's wide, else
  // the MAX WIN card on its own on top and the other two side by side under it; whichever shows them bigger. In the cards' own px (a card
  // 488 × 709), scaled to fit between a little room at the top and TAP TO CONTINUE at the screen's foot. (The rows overlap where the top
  // card's stone runs out under its words: the lower cards' flags come up over it)
  const LOGO = [348, 232]
  const LAYOUTS = {
    row: { w: 1456, h: 939, logo: [554, 0], cards: [[0, 229], [488, 195], [968, 226]] },
    stack: { w: 976, h: 1523, logo: [314, 0], cards: [[0, 814], [244, 195], [488, 814]] },
  }
  const TOP = 20, FOOT = 78 // (css px: room over it; and under it, for TAP TO CONTINUE)
  let vw = $state(innerWidth), vh = $state(innerHeight)
  const plan = $derived.by(() => {
    const W = vw - 24, H = vh - TOP - FOOT
    const [name, L, k] = Object.entries(LAYOUTS).map(([n, L]) => [n, L, Math.min(1.2, W / L.w, H / L.h)]).sort((a, b) => b[2] - a[2])[0]
    return { name, L, k, x: (vw - L.w * k) / 2, y: TOP + (H - L.h * k) / 2 }
  })
  // from the loading screen: its tag (520 wide, its middle on the 1920 × 1080 frame's) glides up to the logo's place here; where that's
  // from, in the logo's own px (it turns and scales about 50% 80%)
  const glide = $derived.by(() => {
    const { G } = fit(vw, vh), { L, k, x, y } = plan, o = [LOGO[0] / 2, LOGO[1] * 0.8], c = [LOGO[0] / 2, LOGO[1] / 2]
    const s0 = (520 * G[0]) / (LOGO[0] * k), S = [G[4] + 960 * G[0], G[5] + 539.5 * G[0]]
    const t = [0, 1].map((i) => (S[i] - (i ? y : x)) / k - L.logo[i] - o[i] - s0 * (c[i] - o[i]))
    return `--gx0:${t[0]}px;--gy0:${t[1]}px;--gs0:${s0}`
  })
  // (the MAX and RIDE stones carry their description in the picture; the FS card's is text, as in Figma, word for word)
  // the max win as the math has it (Figma's art says 67,000x: the game's cap is MAX_WIN)
  const max = `${MAX_WIN.toLocaleString('en-US')}x`
  // lettering (gomblin's): words of letters, each { c, n: which it is, r, y: how it's askew }; a lit letter's layers, offset down (em)
  const spell = (text) => { let n = 0; return text.split(' ').map((w) => [...w].map((c) => (n++, { c, n, r: (((n * 37) % 9) - 4) * 0.95, y: (((n * 53) % 5) - 2) * 1.3 }))) }
  const RIM = [0.14, 0.1, 0.05, 0], BODY = [0.13, 0.115, 0.1, 0.085, 0.07, 0.055, 0.04, 0.025, 0.01]
  const SIDE = 0.45 // (the logo's side drops down and to the right: each layer this much right per down)
  const STRIPS = 14
  // ---- and off, into the game behind it (as gomblin's): the game starts at once (the board drops in behind, scene.js), while this stays
  // STAY ms on its way out: the cards squash like jelly and slide off to the sides, the tap line drops away, and the logo flies into the
  // game's own name at the top left, which flashes as it lands
  const STAY = 1120 // (App keeps it this long: stayOut)
  let root, logo, tap
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const go = () => {
    if (leaving) return
    leaving = true
    if (!still) leave()
    onstart?.()
  }
  function leave() {
    const run = (el, keys, duration, delay = 0, easing = 'ease') => el?.animate(keys, { duration, delay, easing, fill: 'both' }), SIDE = [-1, -1, 1]
    root.querySelectorAll('.card').forEach((el, i) => {
      const x = SIDE[i], far = 1300 * x, wait = [0, 110, 40][i]
      el.style.animation = 'none' // (its rise and float let go: it leaves from where it is)
      // drawn back, squeezed; then flung off, stretched, wobbling
      run(el, [
        { transform: 'none', opacity: 1, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' },
        { transform: `translateX(${-46 * x}px) scale(0.86, 1.13) skewX(${4 * x}deg)`, opacity: 1, offset: 0.26, easing: 'cubic-bezier(0.55, 0, 0.75, 0.4)' },
        { transform: `translateX(${far * 0.2}px) scale(1.22, 0.84) skewX(${-9 * x}deg)`, opacity: 1, offset: 0.48 },
        { transform: `translateX(${far * 0.45}px) scale(1.1, 0.93) skewX(${-4 * x}deg)`, opacity: 0.85, offset: 0.64 },
        { transform: `translateX(${far * 0.75}px) scale(1.26, 0.82) skewX(${-10 * x}deg)`, opacity: 0.5, offset: 0.82 },
        { transform: `translateX(${far}px) scale(1.1, 0.9)`, opacity: 0 },
      ], 640, wait)
    })
    tap.style.animation = 'none'
    run(tap, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(70px) scale(0.9, 1.1)' }], 260, 0, 'ease-in')
    // the logo: a dip, then off to the name, landing squashed and settling, gone as it lands
    const name = document.getElementById('gameName'), box = logo.getBoundingClientRect(), at = name?.getBoundingClientRect()
    const gs = box.width / 348
    logo.style.animation = 'none'
    logo.style.transformOrigin = '0 0'
    const z = at ? (at.height * 1.9) / box.height : 0.3, to = at ? `translate(${(at.left - at.height * 0.3 - box.left) / gs}px, ${(at.top - at.height * 0.45 - box.top) / gs}px)` : 'translate(-760px, -60px)'
    run(logo, [
      { transform: 'none', easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
      { transform: 'translateY(12px) scale(1.03, 0.97)', offset: 0.22, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' },
      { transform: `${to} scale(${0.97 * z}, ${1.04 * z})`, offset: 0.78 },
      { transform: `${to} scale(${1.01 * z}, ${0.99 * z})`, offset: 0.9 },
      { transform: `${to} scale(${z})` },
    ], 860)
    run(logo, [{ opacity: 1 }, { opacity: 0 }], 140, 760)
    run(name, [{ filter: 'none', scale: 1 }, { filter: 'brightness(2.4) drop-shadow(0 0 8px #ffd36b)', scale: 1.12, offset: 0.3 }, { filter: 'none', scale: 1 }], 520, 700, 'ease-out')
  }
  onMount(() => {
    document.getElementById('boot')?.remove()
    const key = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), go())
    const size = () => ((vw = innerWidth), (vh = innerHeight))
    addEventListener('keydown', key)
    addEventListener('resize', size)
    return () => (removeEventListener('keydown', key), removeEventListener('resize', size))
  })
</script>

{#snippet flag(flip)}
  <div class="flag" class:flip>
    {#each { length: STRIPS } as _, i}
      <i style:left="{(i * 483) / STRIPS}px" style:width="{483 / STRIPS + 1}px" style:background-position="{(-i * 483) / STRIPS}px 0" style:background-image="url(img/welcome/flag.webp)" style:--i={i}></i>
    {/each}
  </div>
{/snippet}

<!-- the cards' lettering, gomblin's way, in our own RiderCard (tools/font_card.py): each letter its own, set a little askew. A title's letters
     are painted as the logo's are: a gold face lit from above, cream along its top, on an orange body going dark at its foot, all of it in
     the stone's near-black outline; they slam in one after another. Its middle at (x, y), size px tall (each title sized to fill its stone) -->
{#snippet title(text, x, y, size)}
  <h2 class="title lettered" style="left: {x - 250}px; top: {y}px; width: 500px; font-size: {size}px" aria-label={text}>
    {#each spell(text) as word}<span class="word">{#each word as l}<b style="--k:{l.n};rotate:{l.r}deg;translate:0 {l.y * 0.018}em"><s>{l.c}</s><svg class="lit" aria-hidden="true" style="--px:{size}px"><text class="halo" x={0.08 * size} y={(0.87 + 0.17) * size}>{l.c}</text>{#each RIM as d}<text class="rim" x={SIDE * d * size} y={(0.87 + d) * size}>{l.c}</text>{/each}{#each BODY as d}<text class="body" class:foot={d > 0.09} x={SIDE * d * size} y={(0.87 + d) * size}>{l.c}</text>{/each}<text class="cream" y={0.865 * size}>{l.c}</text><text class="face" x={0.006 * size} y={0.885 * size}>{l.c}</text></svg></b>{/each}</span>{/each}
  </h2>
{/snippet}

<!-- a card's description (the stones' baked-in Sora is painted out: art.py stone_clean): white letters with the stone's dark outline and a
     stepped shadow down to the left; they pop in one by one -->
{#snippet desc(text, x, y)}
  <p class="desc lettered" style="left: {x}px; top: {y}px; width: 277px" aria-label={text}>{#each spell(text.toUpperCase()) as word}<span class="word" aria-hidden="true">{#each word as l}<b style="--k:{l.n}"><u>{l.c}</u><i>{l.c}</i></b>{/each}</span>{' '}{/each}</p>
{/snippet}

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="welcome" class:leaving class:intro onpointerdown={go} bind:this={root}>
  <svg width="0" height="0" aria-hidden="true" style="position: absolute"><linearGradient id="lit" x2="0" y2="1"><stop offset="0.15" stop-color="#ffd838" /><stop offset="0.55" stop-color="#fccc18" /><stop offset="0.9" stop-color="#f6b80f" /></linearGradient></svg>
  <div class="layout {plan.name}" style="transform: translate({plan.x}px, {plan.y}px) scale({plan.k}); width: {plan.L.w}px; height: {plan.L.h}px">
    <img class="logo" src="img/welcome/logo.webp" alt="Sunset Rider" bind:this={logo} style="left: {plan.L.logo[0]}px; top: {plan.L.logo[1]}px; {glide}" />

    <section class="card fs" style:--n="0" style:left="{plan.L.cards[0][0]}px" style:top="{plan.L.cards[0][1]}px">
      <img class="stone" src="img/welcome/stone_fs.webp" alt="" />
      {@render flag(false)}
      <img class="emblem" src="img/welcome/fs.webp" alt="" />
      <div class="badge"><img src="img/welcome/epic.webp" alt="Hidden epic bonus" /></div>
      <i class="star"></i>
      {@render title('FREE SPINS', 245, 404, 58)}
      {@render desc('Motorycycle drops wild gas spillage', 107, 472)}
    </section>

    <section class="card max" style:--n="1" style:left="{plan.L.cards[1][0]}px" style:top="{plan.L.cards[1][1]}px">
      <img class="stone" src="img/welcome/stone.webp" alt="" style="top: 121px; height: 588px" />
      {@render flag(true)}
      <!-- the max win in the designer's glossy gold (art.py: welcome/maxwin, redrawn with the game's cap) -->
      <div class="maxwin" role="img" aria-label={max}><img src="img/welcome/maxwin.webp" alt="" /><i class="gleam" style="-webkit-mask: url(img/welcome/maxwin.webp) center / 100% 100%; mask: url(img/welcome/maxwin.webp) center / 100% 100%"></i></div>
      {@render title('MAX WIN', 251, 420, 74)}
      {@render desc('Motorcycle drops wild gas spillage', 105, 514)}
    </section>

    <section class="card ride" style:--n="2" style:left="{plan.L.cards[2][0]}px" style:top="{plan.L.cards[2][1]}px">
      <img class="stone" src="img/welcome/stone.webp" alt="" style="top: 121px; height: 588px" />
      {@render flag(true)}
      <div class="bike"><img src="img/welcome/bike.webp" alt="" /></div>
      {@render title('WILD RIDE', 238, 450, 66)}
      {@render desc('Motorcycle drops wild gas spillage', 105, 514)}
    </section>

  </div>
  {#if intro}<i class="bar"></i>{/if}
  <p class="tap" bind:this={tap}>TAP TO CONTINUE</p>
</div>

<style>
  .welcome { position: fixed; inset: 0; z-index: 30; cursor: pointer; }
  .welcome.leaving { pointer-events: none; }
  .card { transform-origin: 50% 60%; }
  /* the logo (789, 45; 348 × 232): dropped in, breathing, a shine over it now and then */
  .layout { position: absolute; left: 0; top: 0; transform-origin: 0 0; pointer-events: none; }
  .layout > * { position: absolute; }
  .stack .fs, .stack .ride { z-index: 1; } /* (their flags over the top card's foot) */
  .logo { width: 348px; height: 232px; transform-origin: 50% 80%; animation: drop 0.9s 0.1s cubic-bezier(0.2, 1.5, 0.4, 1) both, breathe 3.6s 1s ease-in-out infinite alternate; filter: drop-shadow(0 10px 18px rgba(40, 0, 10, 0.5)); }
  @keyframes drop { from { translate: 0 -260px; scale: 0.7; opacity: 0; } 40% { opacity: 1; } }
  @keyframes breathe { to { scale: 1.035; } }
  /* from the loading: the tag (520 wide, its middle on the screen's) glides up into place, overshoots a touch, settles. (Scaled about its
     origin, 50% 80%: from there its middle sits at 960, 540) */
  .intro .logo { animation: glide 1.05s cubic-bezier(0.45, 0, 0.25, 1) both, breathe 3.6s 1.2s ease-in-out infinite alternate; }
  @keyframes glide { from { translate: var(--gx0) var(--gy0); scale: var(--gs0); } 62% { translate: 0 -16px; scale: 0.965; } 80% { translate: 0 5px; scale: 1.012; } to { translate: 0 0; scale: 1; } }
  .intro .card { animation-delay: calc(0.5s + var(--n) * 0.14s), calc(1.6s + var(--n) * 0.3s); }
  /* and its full bar: a flash, it swells into a glowing pill round where the words go, and they open out of it from the middle */
  /* the bar and the words: at the screen's foot, whatever its shape (Loading's bar's there too) */
  .bar { position: fixed; left: calc(50% - 130px); bottom: calc(32px + env(safe-area-inset-bottom)); width: 260px; height: 3px; border-radius: 2px; background: #fff; box-shadow: 0 0 8px rgba(255, 236, 200, 0.9); animation: pill 0.85s 0.15s cubic-bezier(0.3, 0, 0.2, 1) both; }
  @keyframes pill { 0% { scale: 1 1; opacity: 1; } 20% { scale: 1.04 1.6; opacity: 1; filter: brightness(1.6) drop-shadow(0 0 10px #ffe7b0); } 55% { scale: 1.5 11; opacity: 0.55; border-radius: 2px / 1.4px; } 100% { scale: 1.6 12; opacity: 0; } }
  .intro .tap { animation: open 0.55s 0.45s cubic-bezier(0.2, 0.9, 0.3, 1) both, blink 1.6s 1.6s ease-in-out infinite; }
  @keyframes open { from { clip-path: inset(0 50%); letter-spacing: 0.3em; opacity: 0.4; filter: brightness(2); } to { clip-path: inset(0 -5%); } }
  /* the cards: FS (246, 274), MAX (734, 240), RIDE (1214, 271), each 488 wide; risen in turn, then floating */
  .card { width: 488px; height: 709px; animation: rise 0.8s calc(0.35s + var(--n) * 0.14s) cubic-bezier(0.2, 1.3, 0.4, 1) both, float calc(4.2s + var(--n) * 0.7s) calc(1.4s + var(--n) * 0.3s) ease-in-out infinite alternate; }
  .card > * { position: absolute; }
  @keyframes rise { from { translate: 0 140px; scale: 0.9; opacity: 0; } 50% { opacity: 1; } }
  @keyframes float { to { translate: 0 -7px; } }
  .stone { left: 0; top: 148px; width: 488px; height: 540px; filter: drop-shadow(0 18px 24px rgba(30, 0, 0, 0.45)); }
  /* the flag: the cloth in strips, each lifted in turn, so a wave runs along it */
  .flag { left: 0; top: 0; width: 483px; height: 269px; }
  .flag.flip { scale: -1 1; }
  .flag i { position: absolute; top: 0; height: 269px; background-size: 483px 269px; background-repeat: no-repeat; animation: wave 1.9s calc(var(--i) * -0.16s) ease-in-out infinite alternate; }
  @keyframes wave { from { translate: 0 -3px; filter: brightness(1.06); } to { translate: 0 4px; filter: brightness(0.9); } }
  /* the FS emblem (96, 82; 284), its epic badge (324, 41; 207 × 198) and the star on it (432, -2; 61) */
  .emblem { left: 96px; top: 82px; width: 284px; height: 284px; animation: bob 2.8s 1.2s ease-in-out infinite alternate; -webkit-mask: linear-gradient(115deg, #000 42%, rgba(0, 0, 0, 0.55) 50%, #000 58%) 0 0 / 300% 100%; }
  @keyframes bob { from { translate: 0 2px; } to { translate: 0 -8px; } }
  .badge { left: 324px; top: 41px; width: 207px; height: 198px; animation: badge-in 0.6s 1.1s cubic-bezier(0.2, 1.8, 0.4, 1) both; }
  .badge img { width: 100%; height: 100%; animation: wobble 2.6s 1.7s ease-in-out infinite; }
  @keyframes badge-in { from { scale: 0; rotate: -40deg; } }
  @keyframes wobble { 0%, 100% { rotate: -4deg; scale: 1; } 50% { rotate: 4deg; scale: 1.05; } }
  .star { left: 432px; top: -2px; width: 61px; height: 61px; background: radial-gradient(circle, #fff 0 10%, transparent 30%), conic-gradient(from 0deg, transparent 0 20deg, #fff 22deg 23deg, transparent 25deg 110deg, #fff 112deg 113deg, transparent 115deg 200deg, #fff 202deg 203deg, transparent 205deg 290deg, #fff 292deg 293deg, transparent 295deg);
    clip-path: polygon(50% 0, 56% 44%, 100% 50%, 56% 56%, 50% 100%, 44% 56%, 0 50%, 44% 44%); background: #fff; filter: drop-shadow(0 0 6px #fff) drop-shadow(0 0 12px #ffd36b); animation: twinkle 2.2s 1.5s ease-in-out infinite; }
  @keyframes twinkle { 0%, 100% { scale: 0.4; rotate: 0deg; opacity: 0.4; } 45% { scale: 1.1; rotate: 45deg; opacity: 1; } 60% { scale: 0.8; rotate: 60deg; } }
  /* the bike (58, 71; 362 × 354): idling on its springs, a wheelie every few seconds */
  .bike { left: 58px; top: 71px; width: 362px; height: 354px; transform-origin: 22% 86%; animation: wheelie 5.2s 2s ease-in-out infinite; }
  .bike img { width: 100%; height: 100%; animation: idle 0.34s linear infinite alternate; }
  @keyframes idle { to { translate: 0 1.6px; } }
  @keyframes wheelie { 0%, 62%, 100% { rotate: 0deg; } 70% { rotate: -9deg; } 80% { rotate: -7deg; } 88% { rotate: 1.5deg; } 93% { rotate: -0.6deg; } }
  /* the titles (Rider 80, global.css .gold), each with a light running over it */
  .title { margin: 0; display: grid; place-items: center; font-size: 80px; }
  .value { margin: 0; display: grid; place-items: center; font-size: 104px; letter-spacing: -2px; animation: value 2.4s 1.4s ease-in-out infinite alternate; }
  @keyframes value { to { scale: 1.04; } }
  .shine { font-family: Rider, sans-serif; position: absolute; inset: -0.3em -0.6em; z-index: 1; display: grid; place-items: center; color: transparent; background: linear-gradient(105deg, transparent 42%, rgba(255, 255, 230, 0.85) 50%, transparent 58%) 160% 0 / 300% 100% no-repeat; -webkit-background-clip: text; background-clip: text; mix-blend-mode: plus-lighter; animation: shine 4.6s calc(2s + var(--n) * 0.5s) ease-in-out infinite; }
  @keyframes shine { 0% { background-position: 160% 0; } 40%, 100% { background-position: -60% 0; } }
  /* Rider 24 (Figma's Sora ExtraBold 23), #fff5da at .6, plus-lighter */
  /* the max win (470 wide, its middle where Figma's number was): slammed in once the card's up, then pulsing, a gleam over it now and then */
  .maxwin { left: 9px; top: 176px; width: 470px; height: 121px; animation: slam-in 0.7s calc(0.95s + var(--n) * 0.14s) cubic-bezier(0.3, 1.7, 0.45, 1) both, value 2.4s 1.8s ease-in-out infinite alternate; filter: drop-shadow(0 8px 10px rgba(40, 0, 10, 0.45)); }
  .intro .maxwin { animation-delay: calc(1.1s + var(--n) * 0.14s), 2s; }
  .maxwin img { width: 100%; height: 100%; }
  @keyframes slam-in { from { scale: 2.2; rotate: -7deg; opacity: 0; filter: brightness(2.5); } 45% { opacity: 1; } }
  .gleam { position: absolute; inset: 0; /* (masked to the number: inline, so Vite leaves the public path be) */
    background: linear-gradient(105deg, transparent 40%, rgba(255, 255, 235, 0.95) 50%, transparent 60%) 160% 0 / 300% 100% no-repeat; mix-blend-mode: plus-lighter; animation: shine 3.8s 2.2s ease-in-out infinite; }
  /* the lettering (gomblin's Welcome): RiderCard, each letter in its own box; a lit one drawn in layers (an SVG of the letter, many times) */
  @font-face { font-family: RiderCard; font-display: block; src: url('./fonts/rider-card.woff2') format('woff2'); }
  .lettered { margin: 0; font-family: RiderCard, sans-serif; font-weight: 400; text-align: center; }
  .lettered .word { display: inline-block; white-space: nowrap; }
  .lettered b { position: relative; display: inline-block; font-weight: 400; }
  .card .title.lettered { display: block; line-height: 1.1; white-space: nowrap; translate: 0 -50%; rotate: -1.6deg; filter: drop-shadow(0 6px 8px rgba(40, 0, 10, 0.45)); animation: sway 3.4s calc(2s + var(--n) * 0.4s) ease-in-out infinite alternate; }
  .title .word + .word { margin-left: 0.24em; }
  .title b { margin: 0 -0.012em; animation: slam 520ms calc(0.85s + var(--n) * 0.14s + var(--k) * 30ms) cubic-bezier(0.3, 1.5, 0.45, 1) both; }
  .intro .title b { animation-delay: calc(1.05s + var(--n) * 0.14s + var(--k) * 30ms); }
  .lettered s { text-decoration: none; visibility: hidden; } /* (it takes the letter's room) */
  .lit { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .lit text { stroke-linejoin: round; paint-order: stroke; letter-spacing: 0; }
  /* Sunset Rider's colours, as its logo is painted: a sunny yellow face, pale cream along its top edges, a tan-brown side dropping down and
     to the right, a deep maroon outline, and the plum halo round that */
  .halo { fill: #6c183c; stroke: #6c183c; stroke-width: calc(0.34 * var(--px)); }
  .rim { fill: #30000c; stroke: #30000c; stroke-width: calc(0.2 * var(--px)); }
  .body { fill: #b46024; stroke: #b46024; stroke-width: calc(0.06 * var(--px)); }
  .body.foot { fill: #7c3414; stroke: #7c3414; }
  .cream { fill: #fce49c; stroke: #fce49c; stroke-width: calc(0.06 * var(--px)); }
  .face { fill: url(#lit); stroke: url(#lit); stroke-width: calc(0.03 * var(--px)); }
  .desc.lettered { font-size: 26px; line-height: 1.25; letter-spacing: 0.02em; color: #fff3d0; opacity: 1; mix-blend-mode: normal; text-transform: none; }
  .desc u { text-decoration: none; color: #30000c; -webkit-text-stroke: 0.07em #30000c; text-shadow: 0.03em 0.035em 0 #30000c, 0.055em 0.07em 0 #6c183c, 0.07em 0.1em 0 #6c183c; }
  .desc b > i { position: absolute; inset: 0; font-style: normal; color: #fff3d0; }
  .desc b { animation: pop 420ms calc(1.15s + var(--n) * 0.14s + var(--k) * 16ms) cubic-bezier(0.2, 1.7, 0.4, 1) both; }
  .intro .desc b { animation-delay: calc(1.35s + var(--n) * 0.14s + var(--k) * 16ms); }
  @keyframes slam { 0% { transform: scale(3.2) rotate(12deg); opacity: 0; } 45% { transform: scale(0.82); opacity: 1; } 70% { transform: scale(1.12); } 100% { transform: none; } }
  @keyframes pop { from { transform: translateY(0.5em) scale(0) rotate(-24deg); } }
  @keyframes sway { from { rotate: -2.4deg; } to { rotate: -0.8deg; } }
  .desc { margin: 0; text-align: center; font: 400 24px/1.3 Rider, sans-serif; letter-spacing: 0.02em; text-transform: uppercase; color: #fff5da; opacity: 0.6; mix-blend-mode: plus-lighter; }
  .tap { position: fixed; left: 0; right: 0; bottom: calc(22px + env(safe-area-inset-bottom)); margin: 0; text-align: center; font: 400 22px/23px Rider, sans-serif; letter-spacing: 0.06em; color: #fff; animation: fade 0.6s 1.2s both, blink 1.6s 2s ease-in-out infinite; }
  @keyframes fade { from { opacity: 0; } }
  @keyframes blink { 50% { opacity: 0.4; } }
  @media (prefers-reduced-motion: reduce) { .welcome *, .welcome *::before { animation-duration: 0.01s !important; animation-iteration-count: 1 !important; } }
</style>
