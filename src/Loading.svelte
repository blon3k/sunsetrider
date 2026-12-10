<script>
  import { onMount } from 'svelte'
  // The loading screen: the desert (a still of the land at first, the live scene once it's drawing behind), the game's tag in the
  // middle, a thin white bar filling at the foot. index.html's boot screen is its first frame (the same places, the same frame maths), so
  // it carries on from it unseen; and the welcome carries on from it: the tag glides up to its place, the cards rise, and the full bar
  // opens into TAP TO CONTINUE (Welcome.svelte, `intro`). Places in design px (.design), as the welcome's.
  let { progress = 0, live = false } = $props()
  let still = $state(false), now = $state(false), land, root
  onMount(() => {
    // (as irate's: the boot screen's entrance carried on from where it is, not from the start)
    const t = document.getElementById('boot')?.getAnimations({ subtree: true })[0]?.currentTime
    if (t != null) root.getAnimations({ subtree: true }).forEach((a) => a.effect.getTiming().iterations !== Infinity && (a.currentTime = t))
    // (the boot screen's still was up already, or it's here: shown at once, no fade)
    if (document.querySelector('#boot img.in') || (land.complete && land.naturalWidth)) (now = true), (still = true)
    document.getElementById('boot')?.remove()
    requestAnimationFrame(() => requestAnimationFrame(() => (now = false)))
  })
</script>

<div class="loading" class:live bind:this={root} role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress * 100)}>
  <div class="cover"><img class="land" class:in={still} class:now bind:this={land} src="img/bg/land.webp" alt="" onload={() => (still = true)} /></div>
  <div class="design">
    <img class="logo" src="img/welcome/logo.webp" alt="Sunset Rider" />
  </div>
  <i class="bar"><b style:width="{Math.round(progress * 1000) / 10}%"></b></i>
</div>

<style>
  .loading { position: fixed; inset: 0; z-index: 50; background: #000; transition: background-color 0.5s; }
  .loading.live { background-color: transparent; }
  /* the still: faded in once it's here, out once the scene's drawing the same desert under it */
  .land { position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; opacity: 0; transition: opacity 0.6s; }
  .land.in { opacity: 1; }
  .land.now { transition: none; }
  .live .land { opacity: 0; transition-duration: 0.45s; }
  /* the tag: big, in the middle, breathing (Welcome's starts here) */
  /* (irate's entrance: the tag comes out of a blur, the bar rises; then the tag breathes and a shine runs over the bar) */
  .logo { left: 700px; top: 366px; width: 520px; height: 347px; filter: drop-shadow(0 12px 24px rgba(40, 0, 10, 0.55));
    animation: load-in 0.9s cubic-bezier(0.23, 1, 0.32, 1) both, breathe 2.4s 0.9s ease-in-out infinite alternate; }
  @keyframes load-in { from { opacity: 0; scale: 0.9; filter: blur(12px) drop-shadow(0 12px 24px rgba(40, 0, 10, 0)); } }
  @keyframes breathe { to { scale: 1.025; } }
  /* the bar: where TAP TO CONTINUE will be */
  /* (at the screen's foot, whatever its shape: as Welcome's) */
  .bar { position: fixed; left: calc(50% - 130px); bottom: calc(32px + env(safe-area-inset-bottom)); width: 260px; height: 3px; border-radius: 2px; overflow: hidden; background: rgba(255, 255, 255, 0.2); box-shadow: 0 0 0 1px rgba(40, 0, 10, 0.25);
    animation: load-rise 0.7s 0.25s cubic-bezier(0.23, 1, 0.32, 1) both; }
  @keyframes load-rise { from { opacity: 0; translate: 0 40px; } }
  .bar b { display: block; height: 100%; border-radius: 2px; background: #fff; box-shadow: 0 0 8px rgba(255, 236, 200, 0.9); transition: width 0.25s; }
  .bar::after { content: ''; position: absolute; top: 0; bottom: 0; width: 30%; translate: -100% 0; background: linear-gradient(90deg, transparent, rgba(255, 210, 140, 0.9), transparent); animation: sheen 2s 1s linear infinite; }
  @keyframes sheen { 70%, 100% { translate: 334% 0; } }
  @media (prefers-reduced-motion: reduce) { .logo, .bar, .bar::after { animation: none; } }
</style>
