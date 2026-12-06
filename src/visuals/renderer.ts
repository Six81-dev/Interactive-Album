import type { Shot, Transition } from './shots'
import { shotAt } from './shots'

// The visual player's picture: one full-screen WebGL2 shader that moves a
// camera slowly over each painting and lays light, mist, dust, embers,
// candle flicker and water shimmer over it, then blends shots with
// fades, light burns, glowing dissolves and zooms. Driven by the song's clock
// so seeking lands on the right shot and motion.

const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

const FRAG = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes;
uniform float uTime, uMix, uFade, uKick, uRayQ;
uniform int uTrans;
uniform sampler2D uTexA, uTexB;
struct S { vec4 view; vec4 light; vec4 fx; vec4 fx2; vec4 water; vec4 grade; };
uniform S uA, uB;

float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + 1.), f.x), f.y);
}
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= .5; } return v; }
float lum(vec3 c) { return dot(c, vec3(.299, .587, .114)); }

// The painting; beyond its edges (tall screens) a dim, blurred reflection.
vec3 img(sampler2D tex, vec2 uv) {
  vec2 c = clamp(uv, 0., 1.);
  vec3 v = texture(tex, c).rgb;
  float out_ = max(max(-uv.x, uv.x - 1.), max(-uv.y, uv.y - 1.));
  if (out_ > 0.) {
    vec2 r = 1. - abs(1. - mod(uv, 2.));
    vec3 refl = textureLod(tex, r, 4.5 + min(out_ * 8., 2.)).rgb;
    v = mix(v, refl * mix(.5, .18, smoothstep(0., .5, out_)), smoothstep(0., .015, out_));
  }
  return v;
}
float inside(vec2 uv) { vec2 d = min(uv, 1. - uv); return smoothstep(-.005, .02, min(d.x, d.y)); }

// Floating specks: one layer of cells, each with a drifting point.
float motes(vec2 s, float scale, vec2 vel, float seed, float size, float keep) {
  float t = uTime;
  vec2 p = s * vec2(uRes.x / uRes.y, 1.) * scale + vel * t + seed;
  vec2 id = floor(p), f = fract(p);
  vec2 h = h22(id + seed);
  vec2 c = .2 + .6 * h + .14 * vec2(sin(t * .6 + h.x * 40.), cos(t * .45 + h.y * 30.));
  float d = length(f - c);
  float tw = .55 + .45 * sin(t * (1. + 2. * h.x) + h.y * 50.);
  return smoothstep(size * (.6 + h.y), 0., d) * step(1. - keep, h12(id * 1.7 + seed)) * tw;
}

vec3 shot(sampler2D tex, S sh, vec2 s, float zblur) {
  vec2 asp = vec2(uRes.x / uRes.y, 1.);
  vec2 ss = s;
  // Water shimmer inside its region.
  if (sh.water.z > sh.water.x) {
    vec2 w0 = sh.water.xy, w1 = sh.water.zw;
    float m = smoothstep(w0.x - .03, w0.x + .03, s.x) * smoothstep(w1.x + .03, w1.x - .03, s.x)
            * smoothstep(w0.y - .02, w0.y + .05, s.y) * smoothstep(w1.y + .03, w1.y - .03, s.y);
    float n = vnoise(vec2(s.x * 38., s.y * 110. - uTime * 1.7));
    ss.y += m * ((n - .5) * .005 + sin(s.y * 240. + uTime * 3.2) * .0009);
    ss.x += m * sin(s.y * 90. + uTime * 1.3) * .0012;
  }
  vec2 uv = sh.view.xy + ss * sh.view.zw;
  vec3 col;
  if (zblur > 0.) {
    col = vec3(0);
    for (int i = 0; i < 8; i++) {
      float k = float(i) / 7.;
      col += img(tex, sh.view.xy + (.5 + (ss - .5) * (1. - zblur * k)) * sh.view.zw);
    }
    col /= 8.;
  } else {
    // A breath of colour fringing toward the edges.
    vec2 d = (ss - .5) * .003 * sh.view.zw;
    col = vec3(img(tex, uv + d).r, img(tex, uv).g, img(tex, uv - d).b);
  }

  float beam = 0.;
  float rays = sh.light.z;
  float boost = 1. + sh.fx2.w * uKick * 1.6;
  if (rays > 0.) {
    vec2 L = sh.light.xy;
    const int N = 28;
    vec2 st = (ss - L) / float(N) * .92;
    vec2 p = ss - st * h12(gl_FragCoord.xy + fract(uTime) * 91.);
    vec3 acc = vec3(0);
    float decay = 1.;
    for (int i = 0; i < N; i++) {
      if (float(i) >= float(N) * uRayQ) break;
      p -= st;
      vec2 q = sh.view.xy + p * sh.view.zw;
      vec3 c = textureLod(tex, clamp(q, 0., 1.), 2.5).rgb * inside(q);
      float b = max(lum(c) - .58, 0.);
      acc += c * b * decay;
      decay *= .955;
    }
    acc /= float(N) * uRayQ;
    beam = lum(acc);
    // Rays breathe slowly, and swell with the drums.
    float breathe = .85 + .15 * sin(uTime * .7);
    float dist = length((ss - L) * asp);
    vec3 glow = acc * rays * 2.6 * boost * breathe / (1. + dist * 1.8) + vec3(1., .86, .62) * rays * boost * .08 / (1. + dist * dist * 30.);
    // Screen blend, so light builds without burning everything to white.
    col = 1. - (1. - min(col, 1.)) * (1. - min(glow, .92));
  }

  // Mist and smoke rolling through a band of the picture.
  if (sh.fx.x > 0.) {
    vec2 q = vec2(ss.x * asp.x * 1.6 + uTime * .028, ss.y * 2.6 + uTime * .005);
    float n = fbm(q + vec2(fbm(q * 1.3 + uTime * .035), 0.) * 1.3);
    float band = exp(-pow((ss.y - sh.fx.y) / .24, 2.));
    float m = smoothstep(.38, .85, n) * band * sh.fx.x;
    vec3 tint = textureLod(tex, vec2(.5, .3), 7.).rgb * 1.25 + .12;
    col = mix(col, tint, m * .6);
  }

  // Dust motes, brightest where the light falls.
  if (sh.fx.z > 0.) {
    float m = motes(s, 16., vec2(.05, -.02), 0., .05, .45) * .8
            + motes(s, 8., vec2(-.03, .015), 3.1, .06, .35) * .55
            + motes(s, 3.5, vec2(.02, .01), 7.7, .1, .25) * .25;
    col += vec3(1., .92, .78) * m * sh.fx.z * (.35 + beam * 5. + .25 * rays) * boost;
  }
  // Embers rising and swaying.
  if (sh.fx.w > 0.) {
    vec2 se = s + vec2(sin(s.y * 9. + uTime * .9) * .02, 0.);
    float m = motes(se, 11., vec2(.04, .55), 1.3, .055, .4) + motes(se, 6., vec2(-.03, .35), 5.2, .06, .3) * .7;
    float fl = .6 + .4 * vnoise(vec2(uTime * 6., s.x * 20.));
    col += vec3(1., .48, .14) * m * fl * sh.fx.w * (.4 + s.y) * 1.6;
  }
  // Candle and fire flicker.
  if (sh.fx2.z > 0.) {
    float d = length((ss - sh.fx2.xy) * asp);
    float fl = .7 + .3 * vnoise(vec2(uTime * 9., 1.)) + .15 * vnoise(vec2(uTime * 23., 5.)) - .1;
    col += vec3(1., .6, .25) * sh.fx2.z * fl * (.3 * exp(-d * d * 70.) + .07 * exp(-d * d * 5.));
    col *= 1. + (fl - .8) * .1 * sh.fx2.z;
  }

  float l = lum(col);
  col = mix(vec3(l), col, sh.grade.y);
  col *= vec3(1. + .08 * sh.grade.x, 1. + .015 * sh.grade.x, 1. - .11 * sh.grade.x);
  col *= 1. + sh.fx2.w * uKick * .16;
  return col;
}

void main() {
  vec2 s = vec2(gl_FragCoord.x / uRes.x, 1. - gl_FragCoord.y / uRes.y);
  vec3 col;
  float m = uMix;
  if (m <= 0.) col = shot(uTexA, uA, s, 0.);
  else if (m >= 1.) col = shot(uTexB, uB, s, 0.);
  else if (uTrans == 4) {
    // Zoom: rush into the old picture, out of the new one.
    vec3 a = shot(uTexA, uA, s, m * .35);
    vec3 b = shot(uTexB, uB, s, (1. - m) * .35);
    col = mix(a, b, smoothstep(.3, .7, m)) + vec3(1., .9, .7) * sin(m * 3.1416) * .12;
  } else {
    vec3 a = shot(uTexA, uA, s, 0.);
    vec3 b = shot(uTexB, uB, s, 0.);
    if (uTrans == 2) {
      // Light burn: a flash, with the new picture's highlights first.
      float k = clamp(m * 1.9 - (1. - lum(b)) * .9, 0., 1.);
      float flash = pow(sin(m * 3.1416), 2.);
      col = mix(a, b, smoothstep(0., 1., k)) + vec3(1., .82, .55) * flash * .8;
    } else if (uTrans == 3) {
      // Dissolve with a glowing, smouldering edge.
      float n = fbm(s * vec2(uRes.x / uRes.y, 1.) * 3. + 3.);
      float e = m * 1.3 - .15;
      float k = smoothstep(n - .05, n + .05, e);
      float edge = smoothstep(.07, 0., abs(n - e));
      col = mix(a, b, k) + vec3(1., .66, .3) * edge * .9;
    } else col = mix(a, b, smoothstep(0., 1., m));
  }
  float vig = smoothstep(1.2, .3, length((s - .5) * vec2(1.3, 1.5)));
  col *= mix(.5, 1., vig);
  col = col / (1. + col * .2) * 1.12;
  col += (h12(gl_FragCoord.xy + fract(uTime * 7.) * 317.) - .5) * .045;
  o = vec4(col * uFade, 1.);
}`

const TRANS: Record<Transition, number> = { black: 0, fade: 1, burn: 2, dissolve: 3, zoom: 4 }
const FIELDS = ['view', 'light', 'fx', 'fx2', 'water', 'grade'] as const

interface Tex {
  tex: WebGLTexture | null
  w: number
  h: number
}

export interface Levels {
  bass: number
}

export class VisualRenderer {
  private gl: WebGL2RenderingContext
  private u: Record<string, WebGLUniformLocation | null> = {}
  private textures = new Map<string, Tex>()
  private shots: Shot[] = []
  private bassAvg = 0
  private kick = 0
  private quality = 1
  private slow = 0
  private lastFrame = 0
  readonly ok: boolean

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
    this.ok = !!gl
    this.gl = gl!
    if (!gl) return
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    const p = gl.createProgram()!
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT))
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
    gl.useProgram(p)
    for (const n of ['uRes', 'uTime', 'uMix', 'uFade', 'uKick', 'uRayQ', 'uTrans', 'uTexA', 'uTexB']) this.u[n] = gl.getUniformLocation(p, n)
    for (const k of ['uA', 'uB']) for (const f of FIELDS) this.u[`${k}.${f}`] = gl.getUniformLocation(p, `${k}.${f}`)
    gl.uniform1i(this.u.uTexA, 0)
    gl.uniform1i(this.u.uTexB, 1)
    gl.bindVertexArray(gl.createVertexArray())
  }

  setShots(shots: Shot[]) {
    this.shots = shots
  }

  /** Load a shot's picture once; keeps only those near the playhead on the GPU. */
  private texture(url: string): Tex | null {
    const have = this.textures.get(url)
    if (have) return have.tex ? have : null
    const entry: Tex = { tex: null, w: 1, h: 1 }
    this.textures.set(url, entry)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      if (this.textures.get(url) !== entry) return
      const gl = this.gl
      const t = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      entry.tex = t
      entry.w = img.naturalWidth
      entry.h = img.naturalHeight
    }
    img.src = url
    return null
  }

  private keepNear(i: number) {
    const want = new Set<string>()
    for (let k = i - 1; k <= i + 2; k++) if (this.shots[k]) want.add(this.shots[k].image)
    for (const [url, t] of this.textures) {
      if (!want.has(url)) {
        if (t.tex) this.gl.deleteTexture(t.tex)
        this.textures.delete(url)
      }
    }
    for (const url of want) this.texture(url)
  }

  /** True once the shot at time t can be drawn. */
  ready(t: number) {
    const s = this.shots[shotAt(this.shots, t)]
    return !!s && !!this.textures.get(s.image)?.tex
  }

  frame(t: number, duration: number, levels: Levels) {
    const gl = this.gl
    if (!this.ok || !this.shots.length) return
    const now = performance.now()
    this.adapt(now)

    // Size the drawing buffer to the screen, within the quality budget.
    const dpr = Math.min(devicePixelRatio || 1, 1.5) * this.quality
    const cw = this.canvas.clientWidth
    const ch = this.canvas.clientHeight
    const w = Math.max(1, Math.round(cw * dpr))
    const h = Math.max(1, Math.round(ch * dpr))
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    gl.viewport(0, 0, w, h)

    // A kick is bass rising above its recent average.
    this.bassAvg += (levels.bass - this.bassAvg) * 0.04
    const k = Math.max(0, levels.bass - this.bassAvg * 1.05) * 4
    this.kick = Math.max(k, this.kick * 0.88)
    const kick = Math.min(1, this.kick)

    const i = shotAt(this.shots, t)
    this.keepNear(i)
    const cur = this.shots[i]
    const prev = this.shots[i - 1]
    const m = Math.min(1, Math.max(0, (t - cur.start) / Math.max(0.01, cur.inTime)))
    const curTex = this.textures.get(cur.image)?.tex ? this.textures.get(cur.image)! : null
    const prevTex = prev && this.textures.get(prev.image)?.tex ? this.textures.get(prev.image)! : null

    let fade = 1
    let A: [Shot, Tex] | null = null
    let B: [Shot, Tex] | null = null
    let mix = 0
    if (curTex && m < 1 && cur.in !== 'black' && prev && prevTex) {
      A = [prev, prevTex]
      B = [cur, curTex]
      mix = m
    } else if (curTex) {
      A = [cur, curTex]
      if (cur.in === 'black' || !prev) fade = Math.min(1, Math.max(0, (t - cur.start) / Math.max(0.01, cur.inTime)) ** 1.5)
    } else if (prevTex) A = [prev, prevTex]
    const last = this.shots[this.shots.length - 1]
    if (duration > 0 && i === this.shots.length - 1) fade *= Math.min(1, Math.max(0, (duration - t) / last.outTime))
    if (!A) fade = 0

    gl.uniform2f(this.u.uRes, w, h)
    gl.uniform1f(this.u.uTime, now / 1000)
    gl.uniform1f(this.u.uMix, B ? mix : 0)
    gl.uniform1f(this.u.uFade, fade)
    gl.uniform1f(this.u.uKick, kick)
    gl.uniform1f(this.u.uRayQ, this.quality < 0.75 ? 0.5 : 1)
    gl.uniform1i(this.u.uTrans, B ? TRANS[B[0].in] : 0)
    if (A) this.bind('uA', 0, A, t, w / h, kick)
    if (B) this.bind('uB', 1, B, t, w / h, kick)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** Where the camera sits on a shot at time t, and its effects, as uniforms. */
  private bind(key: 'uA' | 'uB', unit: number, [s, tex]: [Shot, Tex], t: number, aspect: number, kick: number) {
    const gl = this.gl
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex.tex)

    // Motion runs from this shot's start to the end of the next one's arrival.
    const idx = this.shots.indexOf(s)
    const next = this.shots[idx + 1]
    const end = next ? next.start + next.inTime : s.start + 40
    const p = Math.min(1.08, Math.max(0, (t - s.start) / Math.max(1, end - s.start)))
    const e = 0.4 * p + 0.6 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, p))) + Math.max(0, p - 1) * 0.4
    const lerp = (a: number, b: number) => a + (b - a) * e
    let cx = lerp(s.from[0], s.to[0])
    let cy = lerp(s.from[1], s.to[1])
    let z = lerp(s.from[2], s.to[2])
    z *= 1 + 0.018 * s.pulse * kick

    // The visible window, in fractions of the picture. Tall screens keep more
    // of the width and let the picture's edge smear above and below it.
    const ia = tex.w / tex.h
    let vw = aspect > ia ? 1 : aspect / ia
    if (aspect < 1) vw = Math.max(vw, 0.4)
    let vh = (vw * ia) / aspect
    vw /= z
    vh /= z
    const fit = (c: number, v: number) => (v >= 1 ? 0.5 : Math.min(1 - v / 2, Math.max(v / 2, c)))
    cx = fit(cx, vw)
    cy = fit(cy, vh)
    // Drum hits shake the camera.
    const time = performance.now() / 1000
    const sh = s.shake * kick * 0.006
    cx += sh * Math.sin(time * 53.1) * vw
    cy += sh * Math.cos(time * 47.3) * vh
    const ox = cx - vw / 2
    const oy = cy - vh / 2
    const toScreen = (x: number, y: number) => [(x - ox) / vw, (y - oy) / vh]
    const [lx, ly] = toScreen(s.light[0], s.light[1])
    const u = (f: string) => this.u[`${key}.${f}`]
    gl.uniform4f(u('view'), ox, oy, vw, vh)
    gl.uniform4f(u('light'), lx, ly, s.rays, 0)
    const [, my] = toScreen(0, s.mistY)
    gl.uniform4f(u('fx'), s.mist, my, s.dust, s.embers)
    if (s.flicker) {
      const [fx, fy] = toScreen(s.flicker[0], s.flicker[1])
      gl.uniform4f(u('fx2'), fx, fy, s.flicker[2], s.pulse)
    } else gl.uniform4f(u('fx2'), 0, 0, 0, s.pulse)
    if (s.water) {
      const [x0, y0] = toScreen(s.water[0], s.water[1])
      const [x1, y1] = toScreen(s.water[2], s.water[3])
      gl.uniform4f(u('water'), x0, y0, x1, y1)
    } else gl.uniform4f(u('water'), 0, 0, 0, 0)
    gl.uniform4f(u('grade'), s.warm, s.sat, 0, 0)
  }

  /** Drop resolution, then ray quality, if frames run slow. */
  private adapt(now: number) {
    const dt = this.lastFrame ? now - this.lastFrame : 16
    this.lastFrame = now
    if (dt > 200) return // tab was hidden
    this.slow = this.slow * 0.95 + (dt > 26 ? 1 : 0) * 0.05
    if (this.slow > 0.6 && this.quality > 0.5) {
      this.quality = Math.max(0.5, this.quality * 0.85)
      this.slow = 0
    }
  }

  dispose() {
    for (const t of this.textures.values()) if (t.tex) this.gl.deleteTexture(t.tex)
    this.textures.clear()
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
