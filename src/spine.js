// The designer's Spine rigs for the premium symbols and the scatter (sunsetrider's assets/spine: gas, helmet, wheel (the tyre), fs), drawn
// by the stage like everything else: no Spine renderer of its own. A rig keeps no state: each time it's drawn its one skeleton is put in
// its setup pose, its animation applied at the time asked for, and its triangles (spine-core's SkeletonRendererCore) batched onto the
// stage. So any number of cells can show one rig, each at its own moment.
import { TextureAtlas, AtlasAttachmentLoader, SkeletonJson, Skeleton, SkeletonRendererCore, Texture, MixFrom, Physics, BlendMode } from '@esotericsoftware/spine-core'
import { image } from './stage.js'

/** where each rig sits in its cell (sunsetrider's layout.json spineFit, in its 294 × 266 cell: its scale, and its middle off the cell's) */
export const RIGS = {
  gas: { scale: 0.3983, cx: -2.5, cy: -1 },
  helmet: { scale: 0.3992, cx: 15.5, cy: -0.5 },
  wheel: { scale: 0.3989, cx: 2, cy: 4 },
  fs: { scale: 0.3995, cx: 1.5, cy: -4 },
}
const CELL = 294 // (sunsetrider's cell width, its fit's px)

/** a skeleton (json), its atlas (text) and pages (images), from public/spine/<n> */
export async function loadSpine(n) {
  const [json, atlas] = await Promise.all([fetch(`spine/${n}/${n}.json`).then((r) => r.json()), fetch(`spine/${n}/${n}.atlas`).then((r) => r.text())])
  const pages = {}
  for (const p of new TextureAtlas(atlas).pages) pages[p.name] = await image(`spine/${n}/${p.name}`)
  return { json, atlas, pages }
}
/** each rig's */
export async function loadRigs() {
  const out = {}
  await Promise.all(Object.keys(RIGS).map(async (n) => (out[n] = await loadSpine(n))))
  return out
}

/** spine-core's handle on a page: only carries the stage's drawable (the stage does its own filtering) */
class Page extends Texture {
  constructor(img, drawable) { super(img); this.drawable = drawable }
  setFilters() {}
  setWraps() {}
  dispose() {}
}

/** the rigs, their pages handed to the stage (before its pack()) */
export function makeRigs(st, loaded) {
  const rigs = {}
  for (const [n, { json, atlas: text, pages }] of Object.entries(loaded)) {
    const atlas = new TextureAtlas(text)
    for (const p of atlas.pages) {
      const img = pages[p.name]
      p.setTexture(new Page(img, st.texture(img, 0, 0, img.width, img.height, 0)))
    }
    const data = new SkeletonJson(new AtlasAttachmentLoader(atlas)).readSkeletonData(json)
    const anims = Object.fromEntries(data.animations.map((a) => [a.name, a]))
    rigs[n] = { data, skeleton: new Skeleton(data), anims, fit: RIGS[n] }
  }
  return rigs
}

/** a rig's place in a cell of tile px (w × h, its middle at mx, my): skeleton units (y up) → tile px (y down) */
export function rigInTile(rig, w, mx, my) {
  const { data: d, fit } = rig, k = w / CELL, s = k * fit.scale
  return [s, 0, 0, -s, mx + k * (fit.cx - fit.scale * (d.x + d.width / 2)), my + k * (fit.cy + fit.scale * (d.y + d.height / 2))]
}

const renderer = new SkeletonRendererCore()
/** the rig in animation name at time s (looped, or held at its end), drawn by m (skeleton units → the stage's) */
export function drawRig(st, rig, name, time, loop, m, alpha = 1, bright = 1, skip = null) {
  const { skeleton: sk } = rig, anim = rig.anims[name]
  sk.setupPose()
  if (anim) anim.apply(sk, time, time, loop, null, 1, MixFrom.setup, false, false, false)
  // slots not wanted here (a scene's own sky, say): emptied for this drawing
  if (skip) for (const s of sk.slots) if (skip.has(s.data.name)) (s.pose.setAttachment(null), s.appliedPose.setAttachment(null))
  sk.updateWorldTransform(Physics.none)
  for (let c = renderer.render(sk); c; c = c.next)
    st.tris(c.texture.drawable, c.positions, c.uvs, c.colors, c.indices, c.numVertices, c.numIndices, m, alpha, bright, c.blendMode === BlendMode.Additive ? 1 : 0)
}
