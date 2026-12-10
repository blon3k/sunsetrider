// Where the Figma's 1920 × 1080 frame goes on a screen of w × h: the game (G, all of it in view; in portrait, the board across the
// screen) and the backdrop (B, covering it). scene.js draws with these, and the HTML screens are placed by them (.design, .cover).
export function fit(w, h) {
  const portrait = h > w * 1.05, sb = Math.max(w / 1920, h / 1080)
  if (!portrait) {
    const s = Math.min(w / 1920, h / 1080)
    return { portrait, G: [s, 0, 0, s, (w - 1920 * s) / 2, (h - 1080 * s) / 2], B: [sb, 0, 0, sb, (w - 1920 * sb) / 2, (h - 1080 * sb) / 2] }
  }
  const s = w / 1010
  return { portrait, G: [s, 0, 0, s, w / 2 - 975 * s, h * 0.41 - 510 * s], B: [sb, 0, 0, sb, w / 2 - 976 * sb, (h - 1080 * sb) / 2] }
}
/** the CSS's copy of it, on <html>; again on every resize */
export function fitCss() {
  const set = () => {
    const { G, B } = fit(innerWidth, innerHeight), st = document.documentElement.style
    st.setProperty('--gs', G[0]); st.setProperty('--gx', `${G[4]}px`); st.setProperty('--gy', `${G[5]}px`)
    st.setProperty('--bs', B[0]); st.setProperty('--bx', `${B[4]}px`); st.setProperty('--by', `${B[5]}px`)
  }
  set()
  addEventListener('resize', set)
  return () => removeEventListener('resize', set)
}
