<script>
  import { onMount } from 'svelte'
  import { loadScene, Scene } from './scene.js'

  // The game's canvas (scene.js), as gomblin's: its time goes on by the screen's whole frame periods, its resolution follows what the device
  // keeps up with, and a lost WebGL context is made again. bare: only the desert (behind the welcome and the loading); ontap: a tap anywhere on it
  let { onfail, onready, ontap, bare = false, under = false } = $props()
  let canvas, scene = $state(null), clock = 0, scale = 1
  /** the scene, once it's up (the round's played through it) */
  export const get = () => scene

  $effect(() => { if (scene) scene.bare = bare })
  // under: a win screen's over it (a 90 % shade), so it's drawn at half the rate and resolution, leaving the frame to the count
  let held = false
  $effect(() => { held = under })
  onMount(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const q = new URLSearchParams(location.search), freeze = q.has('t') ? Number(q.get('t')) : null // ?t=3.2: that moment, held (screenshots)
    const times = new Array(61).fill(1 / 60)
    let last = 0, n = 0, period = 1 / 60, behind = 0
    const tick = (dt) => {
      if (dt > 0.1) return 1 / 60
      times[n++ % times.length] = dt
      if (n % 30 === 0) {
        const mid = times.toSorted((a, b) => a - b)[times.length >> 1], near = times.filter((x) => Math.abs(x - mid) < 0.3 * mid)
        period = Math.min(1 / 59.5, near.reduce((a, b) => a + b) / near.length)
      }
      const whole = Math.max(1, Math.round(dt / period)) * period, step = Math.abs(dt - whole) < 0.3 * period ? whole : dt
      behind += dt - step
      const fix = behind * 0.05
      behind -= fix
      return step + fix
    }
    // resolution: the screen's (up to 2.5×), stepped down while it can't keep up, back up when it can
    const best = Math.min(devicePixelRatio || 1, 2.5), floor = Math.min(best, Math.max(1, best * 0.75)) // (never far under the screen's own)
    let k = best, sum = 0, count = 0, bad = 0, good = 0
    const govern = (dt) => {
      if (dt > 0.25) return
      sum += dt
      count++
      if (sum < 1) return
      const avg = sum / count
      sum = count = 0
      if (avg > 1.15 * period) ((good = 0), ++bad >= 2 && k > floor && ((k = Math.max(floor, k * 0.85)), (bad = 0)))
      else if (avg < 1.05 * period && k < best && ++good >= 3) ((k = Math.min(best, k / 0.85)), (good = 0))
    }
    let raf = 0, gone = false, data, skip = 0, owed = 0
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' })
    const frame = (now) => {
      raf = requestAnimationFrame(frame)
      const dt = last ? (now - last) / 1000 : 0
      last = now
      if (dt > 0 && !still && !held) govern(dt)
      let step = freeze != null ? 1 / 60 : dt > 0 ? tick(dt) : 0
      if (held && (skip ^= 1)) return void (owed += step) // (every other frame, its time kept for the next)
      step += owed
      owed = 0
      const r = held ? Math.min(k, 1) * 0.5 : k, w = Math.round(innerWidth * r), h = Math.round(innerHeight * r)
      if (canvas.width !== w || canvas.height !== h) ((canvas.width = w), (canvas.height = h))
      scale = r
      clock = freeze != null && clock < freeze ? freeze : clock + step
      scene.frame(clock, Math.min(step, held ? 0.1 : 0.05), w, h)
      onready?.()
    }
    const start = () => {
      if (gone || gl.isContextLost()) return
      const s = new Scene(gl, data)
      s.bare = bare
      scene = s
      last = 0
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(frame)
    }
    const lost = (e) => (cancelAnimationFrame(raf), e.preventDefault())
    const back = () => data && start()
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', back)
    if (!gl) onfail?.(new Error("This browser can't show the game (it needs WebGL 2)."))
    else loadScene().then((d) => ((data = d), start())).catch((e) => gone || onfail?.(e))
    return () => {
      gone = true
      cancelAnimationFrame(raf)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', back)
      scene?.engine?.stop()
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
    }
  })
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<canvas bind:this={canvas} aria-label="Sunset Rider" onpointerdown={(e) => (scene?.tap(e.clientX * scale, e.clientY * scale), ontap?.())}></canvas>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100%; display: block; }
</style>
