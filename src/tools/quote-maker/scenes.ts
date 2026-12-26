/**
 * Moving scenes for the Living styles, drawn by the graphics chip with small programs written for Allume (GLSL).
 * A scene is worked out from the time alone, so any moment can be drawn: live, as a still, or frame by frame for
 * a video, and always comes out the same.
 */
import type { Ctx } from './templates'

export type SceneId = 'silk' | 'rain' | 'fireflies' | 'sea' | 'ink' | 'adire'

/** The moment shown in pictures, in seconds. */
export const STILL = 6

/*
 * Shared by every scene. P = the style's colours (see `palettes` in templates.ts), T = seconds,
 * B = half the height of the words, W = how much wider than a phone story the page is.
 * p runs from -0.5 (bottom) to 0.5 (top), with 0,0 in the middle.
 */
const HEAD = `#version 300 es
precision highp float;
uniform vec2 R; uniform float T; uniform float B; uniform vec3 P[6];
out vec4 o;
float W;
float h1(vec2 p) {
  uvec2 q = uvec2(ivec2(floor(p))) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15; n *= 2246822519u; n ^= n >> 13;
  return float(n) / 4294967295.;
}
vec2 h2(vec2 p) { return vec2(h1(p), h1(p + 57.)); }
float ns(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.), f.x), f.y);
}
float fbm(vec2 p) {
  float a = .5, s = 0.;
  for (int i = 0; i < 5; i++) { s += a * ns(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; }
  return s;
}
float soft(vec2 p) { return ns(p) * .68 + ns(p * 2.1 + 7.) * .26 + ns(p * 4.3 + 3.) * .06; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`

const TAIL = `
void main() {
  vec2 p = (gl_FragCoord.xy - .5 * R) / R.y;
  W = max(1., R.x / R.y / .5625);
  vec3 c = scene(p);
  c += (h1(gl_FragCoord.xy + floor(T * 12.) * vec2(37, 91)) - .5) * .03;
  o = vec4(c, 1);
}`

const SCENES: Record<SceneId, string> = {
  // P: shadow, cloth, light, sheen
  silk: `
float fold(vec2 p) {
  p = rot(.55) * p;
  float a = soft(p * 1.5 + vec2(T * .09, -T * .05));
  float b = soft(p * vec2(2.2, .9) + a * 1.5 + vec2(-T * .07, T * .1));
  return sin(p.x * 7. + b * 9. + a * 2.5 + T * .2) * .5 + .5;
}
vec3 scene(vec2 p) {
  float e = .004, h = fold(p);
  vec2 d = vec2(fold(p + vec2(e, 0)) - h, fold(p + vec2(0, e)) - h) / e;
  vec3 n = normalize(vec3(-d * .1, 1.)), l = normalize(vec3(-.5, .65, .6));
  float k = max(dot(n, l), 0.), s = pow(max(dot(reflect(-l, n), vec3(0, 0, 1)), 0.), 7.);
  vec3 c = mix(P[0], P[1], k * k * 1.25);
  c = mix(c, P[2], pow(k, 5.) * .55 * h);
  c += P[3] * s * .2;
  return c * (1. - .45 * min(dot(p, p), .6));
}`,

  // P: low sky, high sky, glow over the street, three colours of light
  rain: `
vec3 city(vec2 p) {
  vec3 c = mix(P[0], P[1], smoothstep(-.5, .5, p.y)) + P[2] * exp(-pow((p.y + .12) * 4., 2.));
  for (int i = 0; i < 26; i++) {
    vec2 r = h2(vec2(i, 3));
    vec2 q = vec2((r.x - .5) * .75 * W, -.42 + r.y * r.y * .62);
    float s = (.022 + .036 * h1(vec2(i, 9))) * mix(1., W, .3), d = length(p - q), k = h1(vec2(i, 5));
    vec3 L = k < .5 ? P[3] : k < .75 ? P[4] : P[5];
    L *= .7 + .3 * sin(T * (.4 + r.x) + float(i));
    c += L * (.34 * smoothstep(s, s * .72, d) + .1 * exp(-d * d / (s * s * 5.))
      + .12 * smoothstep(s * 1.04, s * .93, d) * smoothstep(s * .8, s * .95, d));
  }
  return c;
}
// Drops running down in columns, each with a trail of beads. Returns how far to bend the view (xy), and wetness.
vec3 running(vec2 p, float n, float speed, float seed) {
  vec2 g = vec2(n, n * .34), q = p * g;
  float col = floor(q.x), r = h1(vec2(col, seed));
  q.y += T * speed * (.5 + r) + r * 19.;
  float row = floor(q.y), k = h1(vec2(col, row + seed * 7.));
  if (k < .35) return vec3(0);
  vec2 f = fract(q) - .5;
  float x = (h1(vec2(col + 3., row + seed)) - .5) * .55 + sin(q.y * 9. + k * 6.) * .05;
  float stick = .12 * sin(T * .9 + k * 20.);
  vec2 a = (f - vec2(x, -.22 + stick)) / g;
  float s = (.24 + .2 * k) / n, m = smoothstep(s, s * .55, length(a * vec2(1., .8)));
  vec2 bend = a / s * m;
  float up = f.y + .22 - stick;
  float trail = smoothstep(.13 * (1. - up), 0., abs(f.x - x)) * step(0., up) * smoothstep(.75, 0., up);
  vec2 b = vec2(f.x - x, fract(f.y * 7.) - .5) / vec2(n, n * 2.38);
  float bs = .09 / n * (1. - up), bm = smoothstep(bs, bs * .4, length(b)) * step(0., up);
  return vec3(bend + b / max(bs, 1e-4) * bm * .7, trail * .55 + m);
}
vec3 resting(vec2 p) {
  vec2 q = p * 30., i = floor(q), r = h2(i + 11.);
  float life = fract(T * .05 + r.x);
  vec2 a = q - i - .5 - (r - .5) * .6;
  float s = .26 * r.y * smoothstep(0., .1, life) * smoothstep(1., .7, life);
  float m = smoothstep(s, s * .4, length(a));
  return vec3(a / max(s, .01) * m, m * .5);
}
vec3 scene(vec2 p) {
  vec3 a = running(p, 10., .42, 1.) + running(p * 1.35 + .37, 13., .3, 2.) + resting(p);
  vec3 c = city(p - a.xy * .16) * (.62 + .6 * min(a.z, 1.));
  c += vec3(.75, .85, 1.) * smoothstep(.35, .9, dot(a.xy, vec2(-.5, .7))) * .3;
  return c * (1. - .7 * min(dot(p, p), .6));
}`,

  // P: low sky, high sky, firefly, mist, moon
  fireflies: `
float grass(vec2 p, float n, float tall, float seed) {
  float m = 0., y = p.y + .5;
  for (int k = 0; k < 5; k++) {
    float s = float(k) * .37 + seed;
    float x = p.x + s - (sin(T * .8 + p.x * 5. + s * 9.) * .035 + .02 * sin(T * 1.9 + p.x * 13. + s)) * y * y * 9.;
    float r = h1(vec2(floor(x * n), s * 31.)), H = tall * (.45 + .75 * r), w = .5 * (1. - y / H);
    m = max(m, smoothstep(0., .12, w - abs(fract(x * n) - .5 + (r - .5) * y * y * 22. + (r - .5) * .3)) * step(y, H));
  }
  return m;
}
vec3 scene(vec2 p) {
  vec3 c = mix(P[0], P[1], smoothstep(-.3, .45, p.y));
  vec2 mo = p - vec2(.13 * W, .33);
  float d = length(mo);
  c += mix(P[3], P[4], .5) * exp(-d * 7.) * .45;
  c = mix(c, P[4] * (.86 + .14 * fbm(mo * 30.)), smoothstep(.052, .049, d));
  float st = h1(floor(p * 90.));
  c += step(.985, st) * smoothstep(.28, 0., length(fract(p * 90.) - .5)) * (.45 + .45 * sin(T * 2. + st * 900.))
    * smoothstep(-.05, .2, p.y) * step(.07, d);
  float far = -.13 + .1 * fbm(vec2(p.x * 5. + 2., 1.)) + .03 * ns(vec2(p.x * 46., 4.));
  c = mix(c, P[0] * .42, smoothstep(.004, -.004, p.y - far));
  float mist = fbm(vec2(p.x * 2.2 - T * .07, p.y * 6. + T * .02));
  c += P[3] * mist * exp(-pow((p.y + .17) * 6.5, 2.)) * .65;
  float near = -.24 + .09 * fbm(vec2(p.x * 4. + 9., 2.));
  c = mix(c, P[0] * .26, smoothstep(.004, -.004, p.y - near));
  c = mix(c, P[0] * .19, grass(p, 85., .25, .1));
  for (int i = 0; i < 26; i++) {
    vec2 r = h2(vec2(i, 1)), s = h2(vec2(i, 8));
    vec2 q = vec2((r.x - .5) * .62 * W, -.4 + r.y * .5)
      + .055 * vec2(sin(T * (.25 + s.x * .4) + s.y * 6.), cos(T * (.2 + s.y * .45) + s.x * 9.));
    float b = pow(.5 + .5 * sin(T * (.7 + s.x * 1.1) + r.y * 20.), 3.), e = length(p - q);
    c += b * (P[2] * exp(-e * e * 36000.) * 1.3 + P[2] * vec3(.75, .93, .55) * exp(-e * 34.) * .33);
  }
  return mix(c, P[0] * .07, grass(p, 52., .2, .5));
}`,

  // P: middle of the sky, top of the sky, horizon, sun, deep water
  sea: `
const float H = -.17;
vec3 sky(vec2 p) {
  float y = p.y - H - .02;
  vec3 c = mix(mix(P[2], P[0], smoothstep(0., .17, y)), P[1], smoothstep(.14, .62, y));
  float k = fbm(vec2(p.x * 1.6 + T * .018, y * 4.2) + fbm(vec2(p.x * 1.6 + T * .018, y * 4.2) * 1.4 - T * .02) * 1.2);
  vec3 cloud = mix(mix(P[2], vec3(1), .12), P[0] * .72, smoothstep(.05, .32, y + k * .12));
  c = mix(c, cloud, smoothstep(.48, .78, k) * smoothstep(.02, .15, y) * .62 * smoothstep(.75, .3, y));
  float d = length(p - vec2(0, H + .075));
  c += P[2] * exp(-d * 7.) * .4;
  return mix(c, P[3], smoothstep(.073, .069, d));
}
vec3 scene(vec2 p) {
  if (p.y > H) return sky(p);
  float below = H - p.y, dep = .05 / (below + .004);
  vec2 w = vec2(p.x * (7. + dep * 9.), dep * 11. - p.y * 26.);
  float n = (ns(w + vec2(T * .35, T * .9)) + .5 * ns(w * 2.3 + vec2(-T * .6, T * 1.4)) + .25 * ns(w * 5.1 + vec2(T, T * 2.))) / 1.75;
  float slope = n - .5;
  vec3 c = sky(vec2(p.x + slope * .09, H + .03 + below * .9 + abs(slope) * .2)) * vec3(.6, .52, .64);
  c = mix(c, P[4], smoothstep(-.02, .4, below) * .8) * (.72 + n * .6);
  float path = exp(-pow(p.x / (.055 + below * .32), 2.));
  c += mix(P[2], P[3], .35) * path * smoothstep(.53, .62, n + path * .06) * (.95 - below);
  c += P[0] * smoothstep(.735, .8, n) * smoothstep(.05, .3, below) * .25;
  return c + P[2] * exp(-below * 70.) * .3;
}`,

  // P: paper, then four inks
  ink: `
vec3 scene(vec2 p) {
  vec3 c = P[0] - .035 * fbm(p * 60.);
  vec2 q = p * 1.5;
  float t = T * .07;
  vec2 a = vec2(fbm(q + vec2(0, t)), fbm(q + vec2(5.2, 1.3 - t)));
  vec2 b = vec2(fbm(q + 3.4 * a + vec2(1.7, 9.2 + t * 1.6)), fbm(q + 3.4 * a + vec2(8.3 - t * 1.3, 2.8)));
  float f = fbm(q + 3.2 * b);
  // The ink keeps clear of the words, however tall they are.
  float edge = max(0., abs(p.y) - max(B - .09, 0.)) * 1.75 + abs(p.x) / W * .12, breath = .04 * sin(T * .5);
  float wash = smoothstep(.36, .66, f * .62 + edge * .62 - .05 + breath);
  float deep = smoothstep(.5, .92, f * .55 + edge * .7 + b.x * .12 - .04 + breath);
  vec3 ink = mix(P[1], P[2], smoothstep(.2, .75, f));
  ink = mix(ink, P[3], smoothstep(.44, .66, b.x) * .85);
  ink = mix(ink, P[4], smoothstep(.55, .72, a.y) * .5);
  c = mix(mix(c, ink, .55 * wash), ink, deep);
  return c - smoothstep(.02, .4, wash) * smoothstep(.98, .55, wash) * .1 * (1. - ink);
}`,

  // P: dark dye, light dye, undyed cloth
  adire: `
float ring(float d, float r, float w) { return smoothstep(w, w * .35, abs(d - r)); }
float motif(vec2 f, float k, float t) {
  float d = length(f), a = atan(f.y, f.x), m = 0.;
  if (k < .28) {
    for (int i = 0; i < 4; i++) m = max(m, ring(d, .08 + .1 * float(i) + .018 * sin(t + float(i)), .022));
  } else if (k < .52) {
    m = max(ring(d, .27 + .13 * cos((a + t * .22) * 8.), .028), smoothstep(.09, .07, d));
    m = max(m, ring(d, .45, .018));
  } else if (k < .76) {
    for (int i = 0; i < 4; i++) m = max(m, ring(abs(f.x) + abs(f.y), .1 + .13 * float(i) + .022 * sin(t - float(i)), .026));
  } else {
    m = smoothstep(.27 + .1 * sin(t + dot(floor(f * 4.), vec2(1.1, .7))), .12, length(fract(f * 4.) - .5));
  }
  return m;
}
vec3 scene(vec2 p) {
  vec2 w = p + vec2(.012 * sin(p.y * 9. + T * .9) + .006 * sin(p.y * 21. - T * 1.3), .01 * sin(p.x * 10. + T * .7));
  vec2 q = w * 5.35 + vec2(.5, T * .09), i = floor(q), f = q - i - .5;
  float m = motif(f, h1(i + 4.), T * 1.3 - length(i) * .8);
  vec2 e = .5 - abs(f);
  m = max(m, smoothstep(.028, .012, min(e.x, e.y))) * (.72 + .4 * fbm(w * 34.));
  vec3 c = mix(mix(P[0], P[1], fbm(w * 4. + 3.)), P[2], clamp(m, 0., 1.) * .86);
  float band = smoothstep(B + .12, B + .045, abs(p.y));
  c = mix(c, P[0] * 1.15 + .03 * fbm(p * 30.), band * .95);
  return c * (1. + .065 * (sin(p.y * 9. + T * .9) + sin(p.x * 7. + p.y * 4. - T * .6)));
}`,
}

interface Program {
  program: WebGLProgram
  at: (name: string) => WebGLUniformLocation | null
}
interface Studio {
  canvas: HTMLCanvasElement
  gl: WebGL2RenderingContext
  programs: Map<SceneId, Program | null>
}

/** One drawing surface shared by every preview and export: browsers only allow a few. */
let studio: Studio | null | undefined
function getStudio(): Studio | null {
  // The graphics chip can be reset under us (a phone waking up, say): start afresh.
  if (studio?.gl.isContextLost()) studio = undefined
  if (studio !== undefined) return studio
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false })
  if (!gl) return (studio = null)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  return (studio = { canvas, gl, programs: new Map() })
}

function getProgram({ gl, programs }: Studio, id: SceneId): Program | null {
  const known = programs.get(id)
  if (known !== undefined) return known
  const program = gl.createProgram()
  const parts = [
    [
      gl.VERTEX_SHADER,
      '#version 300 es\nlayout(location=0) in vec2 a; void main() { gl_Position = vec4(a, 0, 1); }',
    ],
    [gl.FRAGMENT_SHADER, HEAD + SCENES[id] + TAIL],
  ] as const
  for (const [type, source] of parts) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  let made: Program | null = null
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const places = new Map<string, WebGLUniformLocation | null>()
    made = {
      program,
      at: (name) => {
        if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name))
        return places.get(name)!
      },
    }
  } else if (!gl.isContextLost()) console.error(`Scene ${id}:`, gl.getProgramInfoLog(program))
  programs.set(id, made)
  return made
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

/**
 * Draws a scene over the whole page. `band` is half the height of the words, as a share of the page.
 * Returns false when this device can't, so the caller can draw something simpler.
 */
export function drawScene(
  ctx: Ctx,
  w: number,
  h: number,
  id: SceneId,
  colours: string[],
  time: number,
  band: number,
): boolean {
  const s = getStudio()
  const p = s && getProgram(s, id)
  if (!s || !p) return false
  const { gl, canvas } = s
  // Draw at the target's real resolution, whatever scale it's using.
  const scale = ctx.getTransform().a
  const [pw, ph] = [Math.round(w * scale), Math.round(h * scale)]
  if (canvas.width < pw) canvas.width = pw
  if (canvas.height < ph) canvas.height = ph
  gl.viewport(0, 0, pw, ph)
  gl.useProgram(p.program)
  gl.uniform2f(p.at('R'), pw, ph)
  gl.uniform1f(p.at('T'), time + 20)
  gl.uniform1f(p.at('B'), band)
  gl.uniform3fv(p.at('P'), Array.from({ length: 6 }, (_, i) => channels(colours[i] ?? '#000000')).flat())
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  if (gl.isContextLost()) return false
  ctx.drawImage(canvas, 0, canvas.height - ph, pw, ph, 0, 0, w, h)
  return true
}
