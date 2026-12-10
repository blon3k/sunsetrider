<script>
  import './global.css'
  import './sr/studio.css'
  import './sr/game.css'
  import { onMount, onDestroy, tick } from 'svelte'
  import { Tween } from 'svelte/motion'
  import { cubicOut } from 'svelte/easing'
  import IMAGES from 'virtual:images'
  import Main from './Main.svelte'
  import Loading from './Loading.svelte'
  import Welcome from './Welcome.svelte'
  import BigWin from './BigWin.svelte'
  import FreeSpins from './FreeSpins.svelte'
  import { Game, TIERS } from './game.js'
  import { SCENE_DIRS } from './art.js'
  import { money } from './sr/rgs.js'
  import { MAX_WIN } from './sr/math.js'
  import { startClock } from './sr/ui.js'
  import { music, sfx, load } from './sr/sound.js'
  import { fitCss } from './fit.js'

  // The screens (as gomblin's App): loading, the welcome, the game (its canvas, sunsetrider's bottom bar over it), the bonus buy and the game
  // info (sunsetrider's, over the game), the free spins' start and the win screens. #<id> in the URL opens one (in dev); Storybook gives
  // `start`. Opened by id, the free spins and the wins show an example; in play they come up as the round has them. Storybook's SPECIAL
  // also gives `force` (a feature, as ?force= below) and `spin` (a round, played as soon as the game's up).
  const SCREENS = ['loading', 'welcome', 'main', 'free-spins', 'buy-bonus', 'game-info', 'small-win', 'big-win', 'super-win', 'epic-win', 'max-win']
  const fromHash = () => (SCREENS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'loading')
  let { start, force: forced, spin = false } = $props()
  // svelte-ignore state_referenced_locally
  let screen = $state(start ?? fromHash())
  const go = (s) => ((screen = s), start || !import.meta.env.DEV || history.replaceState(null, '', `#${s}`))
  // a free round of a feature, forced (the demo wallet's QA switch): ?force=run | fs | big | ramp | burnout | corner | snake | row
  // (set every time: Storybook keeps one page across its stories, a forced one mustn't carry over)
  // svelte-ignore state_referenced_locally
  globalThis.__force = (start ? forced : new URLSearchParams(location.search).get('force')) || null

  let main = $state(), error = $state(''), notice = $state(null), ready = $state(false), live = $state(false), intro = $state(false)
  const game = new Game(() => main?.get(), {
    freeSpins: (spins) => say({ spins }),
    bigWin: (x, units, any) => say({ x, units, any }),
  })
  /** shows it over the game till it's closed */
  let closeNotice
  const say = (what) => new Promise((ok) => {
    notice = what
    closeNotice = () => ((notice = null), ok())
  })
  // an example of what's opened by id
  const EXAMPLE = { small: 6.4, big: 21.5, super: 45.28, epic: 120.4, max: MAX_WIN }
  const preview = $derived(screen === 'free-spins' ? { spins: 8 } : screen.endsWith('-win') ? { x: EXAMPLE[screen.slice(0, -4)], units: Math.round(EXAMPLE[screen.slice(0, -4)] * game.bet), any: screen === 'small-win' } : null)
  const shown = $derived(notice ?? preview)
  const playing = $derived(['main', 'buy-bonus', 'game-info'].includes(screen) || !!preview)

  // Loading: every picture the screens use fetched and decoded (the scene's it decodes itself), the fonts, the wallet, the scene's first frame,
  // the base game's music
  let loading = $state(screen === 'loading'), loaded = $state(0)
  const SCENE = new Set(IMAGES.filter((s) => SCENE_DIRS.includes(s.split('/')[1])))
  const toLoad = IMAGES.length - SCENE.size + 5
  const shownLoad = Tween.of(() => loaded / toLoad, { duration: 250, easing: cubicOut })
  const step = (p) => p.catch(() => {}).finally(() => loaded++)
  let drawn
  const firstFrame = new Promise((r) => (drawn = r))
  const decode = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => i.decode().then(ok, ok); i.onerror = ok; i.src = src })

  let unfit, unclock
  onDestroy(() => (unfit?.(), unclock?.()))
  onMount(async () => {
    unfit = fitCss()
    unclock = startClock()
    const auth = game.start().catch((e) => (error = e.message))
    if (!loading) {
      document.getElementById('boot')?.remove()
      await auth
      ready = true
      enter()
      return
    }
    const t0 = performance.now(), pics = IMAGES.filter((s) => !SCENE.has(s)), lanes = 6
    await Promise.all([
      step(auth), step(Promise.race([firstFrame, new Promise((r) => setTimeout(r, 20000))])),
      step(document.fonts.load('80px Rider')), step(document.fonts.load('800 23px Sora')), step(load()),
      ...Array.from({ length: lanes }, async (_, l) => { for (let i = l; i < pics.length; i += lanes) await step(decode(pics[i])) }),
    ])
    await new Promise((r) => setTimeout(r, Math.max(0, 900 - (performance.now() - t0)) + 300))
    ready = true
    loading = false
    if (screen === 'loading') ((intro = true), go('welcome')) // (the welcome carries on from the loading: its tag, its bar)
    enter()
  })
  /** what each screen opens: the bar (and its bonus buy, game info) over the game */
  let hud = false
  async function enter() {
    await tick()
    if (!ready) return
    const over = ['main', 'buy-bonus', 'game-info'].includes(screen)
    if (over && !hud) ((hud = true), game.mountHud(false))
    if (!over && hud && !preview) ((hud = false), game.unmount())
    if (screen === 'buy-bonus') game.openShop(() => go('main'))
    if (screen === 'game-info') game.openInfo(() => go('main'))
    if (spin && screen === 'main' && !spun) ((spun = true), firstFrame.then(() => setTimeout(() => game.press(), 700)))
  }
  let spun = false
  // the welcome stays a moment on its way out (its cards and logo leaving over the game: Welcome.svelte)
  const stayOut = () => ({ duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1120 })
  $effect(() => { screen; enter() })
  onDestroy(() => (game.unmount(), music('base')))
  // dev: the game and its scene, from the console
  if (import.meta.env.DEV) globalThis.__sun = { game, scene: () => main?.get() }
</script>

<svelte:window onhashchange={() => start || (screen = fromHash())} />

<Main bind:this={main} bare={!playing} under={!!shown && !shown.spins} ontap={() => game.skip()} onready={() => ((live = true), drawn())} onfail={(e) => (error = e.message)} />
<div id="gameName"><span>SUNSET RIDER</span> <b id="clock">00:00</b></div>
<div id="toast" hidden></div>

{#if shown}
  {#if shown.spins}
    <FreeSpins spins={shown.spins} onclose={notice ? closeNotice : () => go('main')} ms={notice && game.auto ? 6000 : 0} />
  {:else}
    {#key shown}<BigWin x={shown.x} units={shown.units} any={shown.any} {money} autoClose={!!notice && game.auto > 0} onclose={notice ? closeNotice : () => go('main')} />{/key}
  {/if}
{/if}
{#if screen === 'welcome' && !loading}<div class="stay" out:stayOut|global><Welcome {intro} onstart={() => (sfx('start'), go('main'))} /></div>{/if}
{#if loading}<Loading progress={shownLoad.current} {live} />{/if}
{#if error}<p class="error" role="alert">{error}<br /><small>Please reload the game.</small></p>{/if}

<style>
  .error { position: fixed; inset: 0; z-index: 9999; display: grid; place-content: center; margin: 0; padding: 24px; text-align: center; font: 700 20px/1.4 Sora, sans-serif; background: rgba(0, 0, 0, 0.85); }
</style>
