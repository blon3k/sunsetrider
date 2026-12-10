// The renderer: one WebGL2 canvas, one shader, one growing vertex batch. Everything on the screen but the bottom bar is
// textured triangles in it, so a frame is a handful of draw calls and no browser compositing. Blending is premultiplied
// (ONE, 1 − srcA); a vertex's `add` takes the alpha out, which makes it linear dodge (plus-lighter) without a state
// change. multiply() switches to a multiply blend for a while (one state change, flushed either side). Blurs and drop shadows are textures, made once at load (blur()), never filters.

const VS = `#version 300 es
layout(location = 0) in vec2 pos;
layout(location = 1) in vec2 uv;
layout(location = 2) in vec3 k; // alpha, brightness, add
out vec2 t;
out vec3 c;
uniform vec2 size;
void main() { t = uv; c = k; gl_Position = vec4(pos.x / size.x * 2. - 1., 1. - pos.y / size.y * 2., 0., 1.); }`
const FS = `#version 300 es
precision highp float;
in vec2 t;
in vec3 c;
out vec4 o;
uniform sampler2D img;
uniform vec4 tint; // w 1: multiplying, by rgb where the texture's opaque
void main() {
  vec4 p = texture(img, t, -.6); // a little sharper than the mip it would pick
  p.rgb = min(p.rgb * c.y, p.aaa);
  o = p * c.x;
  o.a *= 1. - c.z;
  if (tint.w > .5) o.rgb = tint.rgb * o.a; // (blended DST_COLOR, 1 − srcA: what's under × mix(1, tint, alpha))
}`
const STRIDE = 7, MAX = 16384, SHUTTER = 1 / 120

export const I = [1, 0, 0, 1, 0, 0]
/** a · b: b first, then a */
export const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]
/** turn (deg), scale and shift about (px, py) */
export function about(px, py, deg = 0, s = 1, dx = 0, dy = 0, sy = s) {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r)
  return [c * s, n * s, -n * sy, c * sy, px + dx - c * s * px + n * sy * py, py + dy - n * s * px - c * sy * py]
}

export class Stage {
  constructor(gl) {
    this.gl = gl
    const sh = (type, src) => {
      const s = gl.createShader(type)
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s))
      return s
    }
    this.prog = gl.createProgram()
    gl.attachShader(this.prog, sh(gl.VERTEX_SHADER, VS))
    gl.attachShader(this.prog, sh(gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(this.prog)
    this.size = gl.getUniformLocation(this.prog, 'size')
    this.tint = gl.getUniformLocation(this.prog, 'tint')
    this.vao = gl.createVertexArray()
    gl.bindVertexArray(this.vao)
    this.v = new Float32Array(MAX * STRIDE)
    this.ix = new Uint16Array(MAX * 6)
    this.nv = this.ni = this.calls = 0
    this.vbo = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    this.ibo = gl.createBuffer()
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo)
    for (const [i, n, o] of [[0, 2, 0], [1, 2, 8], [2, 3, 16]]) (gl.enableVertexAttribArray(i), gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, o))
    gl.bindVertexArray(null)
    this.view = I
    this.fresh = []
    this.f = this.dt = 0
    this.gain = this.fade = 1 // how bright all that's drawn is, how much there
  }

  /** a drawable: canvas or (decoded) image `c`, with pad px of nothing round it, showing the box (x, y, w, h). It's on the GPU once pack()
      has run, and a canvas is emptied then: its pixels would stay till it's collected, and on iOS that's memory a page can be closed for */
  texture(c, x, y, w, h, pad = 0) {
    const t = { c, pad, x, y, w, h, id: null, u: 0, v: 0, du: 1, dv: 1 }
    this.fresh.push(t)
    return t
  }
  /** canvas c as a drawable of its own, showing the box (x, y, w, h), drawn as it is: no mipmaps (it's made at the size it's shown). In
      place of old, if given; c's emptied (as texture()'s). Between frames: it binds a texture */
  plain(c, x, y, w, h, old) {
    const { gl } = this, id = gl.createTexture()
    if (old) gl.deleteTexture(old.id)
    gl.bindTexture(gl.TEXTURE_2D, id)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
    c.width = c.height = 0
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    this.tex = null
    return { id, x, y, w, h, u: 0, v: 0, du: 1, dv: 1 }
  }
  /** the new drawables onto the GPU: the small ones side by side on shared sheets, so they draw in one call (rows, tallest
      first; GAP px between them, so three levels of mipmaps don't mix neighbours); each big one on a sheet of its own */
  pack() {
    const { gl } = this, MAXW = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)), GAP = 8
    const sheets = [], size = (t) => [t.c.width + 2 * t.pad, t.c.height + 2 * t.pad]
    for (const t of this.fresh.sort((a, b) => size(b)[1] - size(a)[1])) {
      const [w, h] = size(t)
      if (w > 1000 || h > 1000) { sheets.push({ W: w, H: h, at: [[t, 0, 0]], own: true }); continue }
      let s = sheets.findLast((q) => !q.own)
      if (s && s.x + w + GAP > MAXW) ((s.x = 0), (s.y = s.H))
      if (!s || s.y + h + GAP > MAXW) sheets.push((s = { W: 0, H: 0, x: 0, y: 0, at: [] }))
      s.at.push([t, s.x, s.y])
      s.x += w + GAP
      s.W = Math.max(s.W, s.x)
      s.H = Math.max(s.H, s.y + h + GAP)
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic')
    for (const s of sheets) {
      const id = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, id)
      gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, s.W, s.H)
      for (const [t, x, y] of s.at) {
        const [w, h] = size(t)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, x + t.pad, y + t.pad, gl.RGBA, gl.UNSIGNED_BYTE, t.c) // (the sheet starts out all 0: the pad's clear)
        if (t.c instanceof HTMLCanvasElement) t.c.width = t.c.height = 0
        Object.assign(t, { id, u: x / s.W, v: y / s.H, du: w / s.W, dv: h / s.H, c: null })
      }
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT))) // (crisp when turned or squashed)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }
    this.fresh = []
  }

  /** a frame, dt s after the last */
  begin(w, h, dt = 0) {
    const gl = this.gl
    this.f++
    this.dt = dt
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    this.W = w
    this.H = h
    this.calls = 0
    this.use()
  }
  /** (back) to this renderer's GL state: after anything else drew */
  use() {
    const gl = this.gl
    gl.viewport(0, 0, this.W, this.H)
    gl.useProgram(this.prog)
    gl.uniform2f(this.size, this.W, this.H)
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo)
    gl.activeTexture(gl.TEXTURE0)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.uniform4f(this.tint, 0, 0, 0, 0)
    this.tex = null
  }
  /** a texture to paint on, w × h px */
  layer(w, h) {
    const gl = this.gl, id = gl.createTexture(), fb = gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D, id)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, id, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return { id, fb, w, h }
  }
  /** f's drawing, onto a layer (its rows run up: what's drawn at y is at 1 - y / h of it) */
  paint(l, f) {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, l.fb)
    this.W = l.w
    this.H = l.h
    this.use()
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    f()
    this.release()
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  /** what's drawn till multiply(null) multiplies what's under it by rgb (0…1 each) where it's opaque, as a multiply layer does; its
      own colour's not used, only its alpha (and its alpha argument). Not for additive drawing */
  multiply(rgb) {
    const gl = this.gl
    this.flush()
    if (rgb) (gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA), gl.uniform4f(this.tint, rgb[0], rgb[1], rgb[2], 1))
    else (gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA), gl.uniform4f(this.tint, 0, 0, 0, 0))
  }
  /** nothing's drawn outside (x, y, w, h) of view m until clip(null) */
  clip(box, m) {
    const gl = this.gl
    this.flush()
    if (!box) return gl.disable(gl.SCISSOR_TEST)
    const [x, y, w, h] = box, x0 = Math.round(m[0] * x + m[4]), y0 = Math.round(m[3] * y + m[5])
    gl.enable(gl.SCISSOR_TEST)
    gl.scissor(x0, this.H - y0 - Math.round(m[3] * h), Math.round(m[0] * w), Math.round(m[3] * h))
  }
  flush() {
    if (!this.ni) return
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.tex)
    gl.bufferData(gl.ARRAY_BUFFER, this.v, gl.STREAM_DRAW, 0, this.nv * STRIDE) // fresh storage, so the GPU is never waited for
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.ix, gl.STREAM_DRAW, 0, this.ni)
    gl.drawElements(gl.TRIANGLES, this.ni, gl.UNSIGNED_SHORT, 0)
    this.calls++
    this.nv = this.ni = 0
  }
  /** flush, and hand the context over (Spine) */
  release() {
    this.flush()
    this.gl.bindVertexArray(null)
  }
  room(tex, nv, ni) {
    if (tex !== this.tex || this.nv + nv > MAX || this.ni + ni > MAX * 6) (this.flush(), (this.tex = tex))
  }

  /** motion blur: if the drawable (t.quick) has moved fast since the last frame, ghost(M, alpha) where it was through the
      half frame (1/120 s, whatever the screen's rate) before this one, fainter further back. It goes under the thing itself.
      Which of a drawable's several uses in a frame this is, is told by their order */
  smear(t, m, most, ghost) {
    const n = t.on === this.f ? ++t.nth : ((t.on = this.f), (t.nth = 0)), h = ((t.was ??= [])[n] ??= { f: -1, m }), o = h.m, seen = h.f === this.f - 1
    h.f = this.f
    h.m = m
    if (!seen || o === m || !(this.dt > 0.001 && this.dt < 0.05)) return
    let d = 0
    for (let i = 0; i < 4; i++) {
      const x = t.x + (i & 1) * t.w, y = t.y + (i >> 1) * t.h
      d = Math.max(d, Math.hypot((m[0] - o[0]) * x + (m[2] - o[2]) * y + m[4] - o[4], (m[1] - o[1]) * x + (m[3] - o[3]) * y + m[5] - o[5]))
    }
    const v = d / (60 * this.dt) // px it goes in 1/60 s
    if (v < 4 || v > 150) return // still enough; or not moved but put elsewhere
    const back = Math.min(1, SHUTTER / this.dt), k = Math.min(most, Math.ceil((d * back) / 3)), a = 0.38 * Math.min(1, (v - 4) / 8)
    for (let i = k; i > 0; i--) {
      const q = (back * i) / k
      ghost(m.map((x, j) => x + (o[j] - x) * q), a * (1 - (i - 1) / k))
    }
  }
  /** a drawable, moved by m */
  draw(t, m = I, alpha = 1, bright = 1, add = 0) {
    if (t.quick && !add) this.smear(t, m, 5, (M, a) => this.quad(t, M, alpha * a, bright, 0))
    this.quad(t, m, alpha, bright, add)
  }
  quad(t, m, alpha, bright, add) {
    if (alpha <= 0.002) return
    this.room(t.id, 4, 6)
    const M = this.view === I ? m : m === I ? this.view : mul(this.view, m), v = this.v
    let o = this.nv * STRIDE
    for (let i = 0; i < 4; i++) {
      const u = i & 1, w = i >> 1, x = t.x + u * t.w, y = t.y + w * t.h
      v[o] = M[0] * x + M[2] * y + M[4]
      v[o + 1] = M[1] * x + M[3] * y + M[5]
      v[o + 2] = t.u + u * t.du
      v[o + 3] = t.v + w * t.dv
      v[o + 4] = alpha * this.fade
      v[o + 5] = bright * this.gain
      v[o + 6] = add
      o += STRIDE
    }
    const n = this.nv, ix = this.ix
    ix.set([n, n + 1, n + 2, n + 1, n + 3, n + 2], this.ni)
    this.nv += 4
    this.ni += 6
  }

  /** triangles off drawable t (a Spine page): nv points (pos: x, y pairs; uv: 0…1 of t), their colours (ARGB, packed: the alpha's
      kept, the colour only as how bright it is: the shader has no tint), ni indices, moved by m */
  tris(t, pos, uv, colors, idx, nv, ni, m, alpha = 1, bright = 1, add = 0) {
    if (alpha <= 0.002 || !nv) return
    this.room(t.id, nv, ni)
    const M = this.view === I ? m : mul(this.view, m), v = this.v, n = this.nv
    let o = n * STRIDE
    for (let i = 0; i < nv; i++) {
      const x = pos[2 * i], y = pos[2 * i + 1], c = colors[i]
      v[o] = M[0] * x + M[2] * y + M[4]
      v[o + 1] = M[1] * x + M[3] * y + M[5]
      v[o + 2] = t.u + uv[2 * i] * t.du
      v[o + 3] = t.v + uv[2 * i + 1] * t.dv
      v[o + 4] = alpha * ((c >>> 24) / 255) * this.fade
      v[o + 5] = bright * (Math.max((c >>> 16) & 255, (c >>> 8) & 255, c & 255) / 255) * this.gain
      v[o + 6] = add
      o += STRIDE
    }
    const ix = this.ix
    for (let j = 0; j < ni; j++) ix[this.ni + j] = idx[j] + n
    this.nv += nv
    this.ni += ni
  }

  /** a drawable as an n × k grid, each point placed by at(p, t): p.x, p.y (box px, in and out), p.u, p.v (0…1 of the
      drawable, in and out), p.a, p.l (alpha, brightness, in and out) */
  mesh(t, n, k, at, m = I, alpha = 1, bright = 1, add = 0) {
    if (t.swift && !add) this.smear(t, m, 4, (M, a) => this.grid(t, n, k, at, M, alpha, bright, 0, a))
    this.grid(t, n, k, at, m, alpha, bright, add, 1)
  }
  grid(t, n, k, at, m, alpha, bright, add, fade) {
    this.room(t.id, (n + 1) * (k + 1), n * k * 6)
    const M = mul(this.view, m), v = this.v, p = P
    let o = this.nv * STRIDE
    for (let j = 0; j <= k; j++)
      for (let i = 0; i <= n; i++) {
        p.x = t.x + (t.w * i) / n
        p.y = t.y + (t.h * j) / k
        p.u = i / n
        p.v = j / k
        p.a = alpha
        p.l = bright
        at(p, t)
        v[o] = M[0] * p.x + M[2] * p.y + M[4]
        v[o + 1] = M[1] * p.x + M[3] * p.y + M[5]
        v[o + 2] = t.u + p.u * t.du
        v[o + 3] = t.v + p.v * t.dv
        v[o + 4] = p.a * fade * this.fade
        v[o + 5] = p.l * this.gain
        v[o + 6] = add
        o += STRIDE
      }
    const ix = this.ix, w = n + 1
    let q = this.ni
    for (let j = 0; j < k; j++)
      for (let i = 0; i < n; i++) {
        const a = this.nv + j * w + i
        ix[q++] = a
        ix[q++] = a + 1
        ix[q++] = a + w
        ix[q++] = a + 1
        ix[q++] = a + w + 1
        ix[q++] = a + w
      }
    this.nv += (n + 1) * (k + 1)
    this.ni = q
  }
}
const P = { x: 0, y: 0, u: 0, v: 0, a: 1, l: 1 }

// ---- making textures ----
export const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) })

export function image(src) {
  return new Promise((ok, no) => {
    const i = new Image()
    i.onload = () => ok(i)
    i.onerror = () => no(new Error(`missing ${src}`))
    i.src = src
  })
}

/** Gaussian blur of a canvas's alpha and colour (sigma in its px), on premultiplied values. By hand: Safari's 2D canvas
    has no filter. Only ever run on small canvases, at load. */
export function blur(c, sigma, color) {
  const { width: w, height: h } = c, ctx = c.getContext('2d', { willReadFrequently: true }), d = ctx.getImageData(0, 0, w, h)
  const r = Math.ceil(sigma * 3), g = Float32Array.from({ length: r + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma)))
  const sum = g[0] + 2 * g.subarray(1).reduce((a, b) => a + b, 0)
  let a = new Float32Array(w * h * 4), b = new Float32Array(w * h * 4)
  for (let i = 0; i < a.length; i += 4) {
    const al = d.data[i + 3] / 255
    for (let q = 0; q < 3; q++) a[i + q] = (color ? color[q] : d.data[i + q]) * al
    a[i + 3] = al
  }
  for (const [nx, ny, sx, sy] of [[w, h, 4, 4 * w], [h, w, 4 * w, 4]]) {
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const o = x * sx + y * sy
        let p0 = a[o] * g[0], p1 = a[o + 1] * g[0], p2 = a[o + 2] * g[0], p3 = a[o + 3] * g[0]
        for (let i = 1; i <= r; i++) {
          if (x >= i) { const q = o - i * sx; p0 += a[q] * g[i]; p1 += a[q + 1] * g[i]; p2 += a[q + 2] * g[i]; p3 += a[q + 3] * g[i] }
          if (x + i < nx) { const q = o + i * sx; p0 += a[q] * g[i]; p1 += a[q + 1] * g[i]; p2 += a[q + 2] * g[i]; p3 += a[q + 3] * g[i] }
        }
        b[o] = p0 / sum
        b[o + 1] = p1 / sum
        b[o + 2] = p2 / sum
        b[o + 3] = p3 / sum
      }
    ;[a, b] = [b, a]
  }
  for (let i = 0; i < a.length; i += 4) {
    const al = a[i + 3]
    for (let q = 0; q < 3; q++) d.data[i + q] = al > 0 ? a[i + q] / al : 0
    d.data[i + 3] = al * 255
  }
  ctx.putImageData(d, 0, 0)
  return c
}
