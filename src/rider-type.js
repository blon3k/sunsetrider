// Bake the actual color webfont into the stage's texture atlas once per GL context.
// Canvas text metrics describe the face. The extra space below it includes the copper extrusion.
import { canvas } from './stage.js'

const EM = 256
export const RIDER_CAP = EM * 0.7
const FONT = `${EM}px RiderGold`
const GLYPHS = '0123456789x.,'

// SUNSET's letters, in RiderWins (the win screen's font: the board's gold, its face in a gradient): the ones the bike collects
export const LETTERS = { font: `${EM}px RiderWins`, chars: 'SUNTE' }
// the God Ride's miss: an X in the same font, made grey and dim (a cell no letter landed on)
export const MISS = { font: LETTERS.font, chars: 'X', gray: 0.5 }

export const loadRiderGold = () => Promise.all([document.fonts.load(FONT, GLYPHS), document.fonts.load(LETTERS.font, LETTERS.chars + MISS.chars)])

/** the glyphs, each on its own texture; with stroke ({ width, color } in EM px), outlined under the fill (the copper extrusion's
    part of the font's fill, so the outline goes round it too). It's a colour font: its glyphs come in their own colours and canvas
    won't stroke them, so the outline's the glyph's shape made solid in the stroke's colour and stamped round a ring under it */
export function riderGlyphs(stage, stroke = null, { font: FONT = `${EM}px RiderGold`, chars = GLYPHS, gray = 0 } = {}) {
  const meter = canvas(1, 1).getContext('2d')
  meter.font = FONT
  const glyphs = {}
  for (const ch of chars) {
    const advance = meter.measureText(ch).width
    const sh = stroke?.shadow, pad = 8 + Math.ceil(stroke?.width ?? 0) + (sh ? Math.ceil(Math.max(Math.abs(sh[0]), Math.abs(sh[1])) + sh[2] * 2) : 0), baseline = Math.ceil(EM * 0.85) + pad - 8
    const sheet = canvas(advance + pad * 2, baseline + EM * 0.3 + pad - 8)
    const g = sheet.getContext('2d')
    g.font = FONT
    g.fillStyle = '#ffdc12'
    if (stroke) {
      const shape = canvas(sheet.width, sheet.height), s = shape.getContext('2d')
      s.font = FONT
      s.fillText(ch, pad, baseline)
      s.globalCompositeOperation = 'source-in'
      s.fillStyle = stroke.color
      s.fillRect(0, 0, shape.width, shape.height)
      const r = stroke.width, n = Math.max(16, Math.ceil(r * 2))
      // a drop shadow ([dx, dy, blur, colour]): the outlined shape, blurred, set off under it all
      if (sh) {
        const ring = canvas(sheet.width, sheet.height), q = ring.getContext('2d')
        for (let i = 0; i < n; i++) q.drawImage(shape, r * Math.cos((i / n) * 2 * Math.PI), r * Math.sin((i / n) * 2 * Math.PI))
        q.drawImage(shape, 0, 0)
        g.save()
        g.shadowColor = sh[3]; g.shadowBlur = sh[2]; g.shadowOffsetX = sh[0] + sheet.width * 2; g.shadowOffsetY = sh[1]
        g.drawImage(ring, -sheet.width * 2, 0) // (the shape off the sheet, only its shadow on it)
        g.restore()
      }
      for (let i = 0; i < n; i++) g.drawImage(shape, r * Math.cos((i / n) * 2 * Math.PI), r * Math.sin((i / n) * 2 * Math.PI))
      g.drawImage(shape, 0, 0) // (the middle filled too, under the glyph's own see-through bits)
    }
    g.fillText(ch, pad, baseline)
    // grey (each pixel its own brightness, darkened), and see-through by `gray`: there, but out of it
    if (gray) {
      const img = g.getImageData(0, 0, sheet.width, sheet.height), d = img.data
      for (let i = 0; i < d.length; i += 4) {
        const y = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) * 0.8
        d[i] = d[i + 1] = d[i + 2] = y
        d[i + 3] *= 1 - gray
      }
      g.putImageData(img, 0, 0)
    }
    glyphs[ch] = { advance, texture: stage.texture(sheet, -pad, -baseline, sheet.width, sheet.height, 1) }
  }
  return glyphs
}
