// The frame: everything about how a post's art looks and behaves on the page.
// An art file only describes the image; this file decides the characters,
// palette, clearings, edges, scroll choreography and motion.
//
// The drawing happens on the graphics chip (WebGL), so scrolling stays smooth:
// - setup()   once: draws the characters into a small sheet and compiles the shader
// - layout()  once per window size: per-cell values that never change
// - keyframe() 4 times a second: the drifting image, on a coarse grid
// - draw()    every frame: a handful of numbers; the shader does the rest,
//             blending between keyframes so the drift is continuous
// It stops when you scroll past it or switch tabs, and holds still with reduced
// motion or data saver on, or on a device that can't keep up.

import type { Field, Sample } from './types';
import { clamp, fbm, hash, smooth } from './util';

const CHARS = ' .:-=+*xX#%@';
const BG = [249, 248, 245]; // the page background, --bg in global.css
const COOL = [[31, 58, 95], [42, 127, 143]];
const WARM = [[217, 138, 61], [179, 69, 44]];

const DRIFT_MS = 2600;      // higher = slower drift
const KEY_MS = 250;         // time between keyframes of the drift
const IDLE_MS = 30;         // redraw this often while nobody is scrolling (about 30 a second)
const SLOW_MS = 50;         // average time between frames that switches to a still image

export interface HeroElements {
  wrap: HTMLElement;          // holds the canvas; gets .ready when the art is drawn
  canvas: HTMLCanvasElement;
  header: HTMLElement;        // the site header that floats over the art
  title: HTMLElement;         // the post title + date block
  text: HTMLElement;          // where the post text begins
}

const rgb = (c: number[]) => `vec3(${c.map((n) => (n / 255).toFixed(4)).join(',')})`;

const VERTEX = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

// Runs once per pixel: finds which character cell the pixel is in, works out that
// cell's density and colour, and looks up the pixel in the character sheet.
const FRAGMENT = `
precision highp float;
uniform vec2 uRes, uCell, uGrid, uField;
uniform sampler2D uStatic, uKeyA, uKeyB, uSheet;
uniform float uMix, uTime, uMelt, uHead, uTitle, uFade;
uniform vec4 uBox;
uniform vec2 uMask;

float smooth1(float t) { t = clamp(t, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }

void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 cell = floor(px / uCell);
  vec2 inside = floor(px - cell * uCell);
  float x = cell.x / uGrid.x, y = cell.y / uGrid.y;

  // r: header clearing, g: soft bottom edge, b: noise, a: order of dissolving
  vec4 s = texture2D(uStatic, (cell + 0.5) / uGrid);

  // dissolves from the bottom up; each character fades rather than blinking out
  float stay = smooth1((s.a - uMelt * 1.06 + 0.06) / 0.06);

  // the clearing around the title follows it, and closes as it fades
  float d = length((vec2(x, y) - uBox.xy) / uBox.zw);
  float clear = smooth1((d - 0.55 - 0.45 * s.b) / 0.7);
  float m = (1.0 - (1.0 - clear) * uTitle) * s.g * (1.0 - (1.0 - s.r) * uHead);

  vec2 at = (cell * 0.5 + 0.5) / uField;
  vec2 f = mix(texture2D(uKeyA, at).ra, texture2D(uKeyB, at).ra, uMix);
  float v = f.x;

  // a light band along the top, so the header links are always framed
  float top = smooth1((0.17 - y) / 0.13);
  v = max(v, 0.32 * top * (0.5 + 0.5 * sin(x * 9.0 + y * 6.0 + s.b * 5.0 - uTime * 0.4)));

  v = clamp(v, 0.0, 1.0) * m;
  float k = floor(pow(v, 1.2) * ${(CHARS.length - 1).toFixed(1)} + 0.5);
  float ink = k < 0.5 ? 0.0
    : texture2D(uSheet, vec2((k * uCell.x + inside.x + 0.5) / (${CHARS.length.toFixed(1)} * uCell.x), (inside.y + 0.5) / uCell.y)).a;

  float low = 1.0 - 0.55 * smooth1(uMelt * 1.3 - 0.4 * (1.0 - y));
  float strength = clamp((0.3 + 0.6 * m) * (0.55 + 0.45 * v) * low, 0.125, 1.0);
  vec3 cool = mix(${rgb(COOL[0])}, ${rgb(COOL[1])}, v);
  vec3 warm = mix(${rgb(WARM[0])}, ${rgb(WARM[1])}, v);
  vec3 colour = mix(${rgb(BG)}, mix(cool, warm, f.y), strength);

  // nothing of the art is left behind the text
  float mask = 1.0 - clamp((px.y - uMask.x) / (uMask.y - uMask.x), 0.0, 1.0);
  float a = ink * stay * mask * uFade;
  gl_FragColor = vec4(colour * a, a);
}`;

export function startHero(el: HeroElements, field: Field) {
  const gl = el.canvas.getContext('webgl', {
    alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
  })!;
  if (!gl) throw new Error("this browser can't draw the art (no WebGL)");

  const links = [...el.header.querySelectorAll('a')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = (navigator as any).connection?.saveData === true;
  let still = reduce || saveData;

  let W = 0, H = 0, dpr = 1, cw = 9, ch = 16, cols = 0, rows = 0;
  let fieldW = 0, fieldH = 0;
  let bytes = new Uint8Array(0);              // one keyframe: density and tone per coarse cell
  let u: Record<string, WebGLUniformLocation | null> = {};
  let tex: Record<string, WebGLTexture> = {};
  let sheetFor = 0;

  // where things sit on the page, measured once so scrolling never has to
  let textTop = 0, title = { x: 0, y: 0, w: 0, h: 0 };

  // live state, updated on scroll
  let hOp = 1, tOp = 1, fade = 1, melt = 0;
  let raf = 0, dirty = true, last = 0, prev = 0, seen = 0, waited = 0, lost = false;
  let clock = 0, key = -1;                    // drift time in ms, and which keyframe is loaded
  const out: Sample = { v: 0, tone: 0 };

  function texture(unit: number, filter: number) {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  function setup() {
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error('the art shader failed: ' + gl.getProgramInfoLog(prog));
    gl.useProgram(prog);

    // one triangle that covers the whole canvas
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

    u = {};
    for (const n of ['uRes', 'uCell', 'uGrid', 'uField', 'uStatic', 'uKeyA', 'uKeyB', 'uSheet', 'uMix',
      'uTime', 'uMelt', 'uHead', 'uTitle', 'uFade', 'uBox', 'uMask']) u[n] = gl.getUniformLocation(prog, n);
    tex = {
      stat: texture(0, gl.NEAREST),
      keyA: texture(1, gl.LINEAR),
      keyB: texture(2, gl.LINEAR),
      sheet: texture(3, gl.NEAREST),
    };
    gl.uniform1i(u.uStatic, 0);
    gl.uniform1i(u.uSheet, 3);
    sheetFor = 0;
  }

  // The characters, side by side, drawn once at the exact size they're shown.
  function sheet(fontPx: number) {
    const c = document.createElement('canvas');
    const cx = c.getContext('2d')!;
    const font = `${fontPx * dpr}px "Latin Modern Mono", ui-monospace, monospace`;
    cx.font = font;
    cw = Math.max(1, Math.round(cx.measureText('M').width || fontPx * dpr * 0.6));
    ch = Math.max(1, Math.round(fontPx * dpr * 1.07));
    c.width = cw * CHARS.length;
    c.height = ch;
    cx.font = font;
    cx.textBaseline = 'top';
    cx.fillStyle = `rgb(${COOL[1].join(',')})`;
    for (let i = 0; i < CHARS.length; i++) {
      cx.save();
      cx.beginPath();
      cx.rect(i * cw, 0, cw, ch);
      cx.clip();
      cx.fillText(CHARS[i], i * cw, 0);
      cx.restore();
    }
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, tex.sheet);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  }

  // Where the title and text sit on the page. Cheap; also run when fonts arrive.
  function measure() {
    const b = el.title.getBoundingClientRect();
    title = { x: b.left + b.width / 2, y: b.top + b.height / 2 + scrollY, w: b.width, h: b.height };
    textTop = el.text.getBoundingClientRect().top + scrollY;
  }

  function layout() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = el.wrap.clientWidth;
    H = el.wrap.clientHeight;
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    el.canvas.width = pw;
    el.canvas.height = ph;
    gl.viewport(0, 0, pw, ph);

    const fontPx = W < 600 ? 13 : 15;
    if (sheetFor !== fontPx * dpr) { sheet(fontPx); sheetFor = fontPx * dpr; }
    cols = Math.ceil(pw / cw) + 1;
    rows = Math.ceil(ph / ch) + 1;

    const holes = links.map((a) => {
      const b = a.getBoundingClientRect();
      return [(b.left + b.right) / 2, (b.top + b.bottom) / 2, b.width / 2 + 16, b.height / 2 + 12];
    });
    const s = new Uint8Array(cols * rows * 4);
    for (let r = 0; r < rows; r++) {
      const y = r / rows, py = ((r + 0.5) * ch) / dpr;
      for (let c = 0; c < cols; c++) {
        const i = (r * cols + c) * 4, x = c / cols, px = ((c + 0.5) * cw) / dpr;
        const noise = fbm(x * 3 + 11, y * 3 + 5);
        let k = 1;
        for (const [hx, hy, rx, ry] of holes) {
          const d = Math.hypot((px - hx) / rx, (py - hy) / ry);
          if (d < 2.2) k *= smooth((d - 0.72 - 0.42 * fbm(px / 38 + hx, py / 38 + 3)) / 0.5);
        }
        s[i] = k * 255;
        s[i + 1] = (0.35 + 0.65 * smooth((1 - y) / 0.22 + (noise - 0.5) * 0.6)) * 255;
        s[i + 2] = noise * 255;
        s[i + 3] = ((hash(c * 1.7 + 3, r * 2.3 + 1) + 0.5 * (1 - y)) / 1.5) * 255;
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex.stat);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, s);

    // the image itself is computed on a grid half as fine, then read smoothly in between
    fieldW = (cols >> 1) + 2;
    fieldH = (rows >> 1) + 2;
    bytes = new Uint8Array(fieldW * fieldH * 2);
    gl.uniform2f(u.uRes, pw, ph);
    gl.uniform2f(u.uCell, cw, ch);
    gl.uniform2f(u.uGrid, cols, rows);
    gl.uniform2f(u.uField, fieldW, fieldH);
    key = -1;
    measure();
  }

  // Computes the image at one moment of the drift and hands it to the graphics chip.
  function keyframe(n: number, unit: number, t: WebGLTexture) {
    const time = (n * KEY_MS) / DRIFT_MS, aspect = H / W;
    for (let r = 0, j = 0; r < fieldH; r++) {
      for (let c = 0; c < fieldW; c++, j += 2) {
        field((c * 2) / cols, (r * 2) / rows, time, aspect, out);
        bytes[j] = clamp(out.v) * 255;
        bytes[j + 1] = clamp(out.tone) * 255;
      }
    }
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, fieldW, fieldH, 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, bytes);
  }

  function draw() {
    // two keyframes, one on each side of now
    const n = Math.floor(clock / KEY_MS);
    if (n !== key) {
      if (n !== key + 1 || key < 0) keyframe(n, 1 + (n & 1), n & 1 ? tex.keyB : tex.keyA);
      keyframe(n + 1, 1 + ((n + 1) & 1), n & 1 ? tex.keyA : tex.keyB);
      gl.uniform1i(u.uKeyA, 1 + (n & 1));
      gl.uniform1i(u.uKeyB, 1 + ((n + 1) & 1));
      key = n;
    }
    const ty = title.y - scrollY, at = textTop - scrollY;
    gl.uniform1f(u.uMix, clock / KEY_MS - n);
    gl.uniform1f(u.uTime, clock / DRIFT_MS);
    gl.uniform1f(u.uMelt, melt);
    gl.uniform1f(u.uHead, hOp);
    gl.uniform1f(u.uTitle, tOp);
    gl.uniform1f(u.uFade, fade);
    gl.uniform4f(u.uBox, title.x / W, ty / H, Math.min(0.34, (title.w / 2 + 60) / W / 0.9), (title.h / 2 + 40) / H / 0.9);
    gl.uniform2f(u.uMask, (at - 160) * dpr, (at - 10) * dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Everything is timed to the text rising: q goes from 0 (top of the page) to 1
  // (the first paragraph has reached the top of the window).
  const qstep = (q: number, a: number, b: number) => 1 - smooth((q - a) / (b - a));
  function follow() {
    const q = clamp(scrollY / Math.max(1, textTop - innerHeight * 0.1));
    hOp = qstep(q, 0, 0.2);
    tOp = qstep(q, 0.2, 0.7);
    melt = q * 0.75;
    fade = qstep(q, 0.4, 1);
    el.header.style.opacity = hOp.toFixed(3);
    el.header.style.pointerEvents = hOp < 0.05 ? 'none' : '';
    el.title.style.opacity = tOp.toFixed(3);
    el.canvas.style.visibility = fade > 0.005 ? '' : 'hidden';   // costs nothing while you read
  }

  const moving = () => !still && fade > 0.005 && !document.hidden;

  function frame(now: number) {
    raf = 0;
    if (lost) return;
    const gap = prev ? now - prev : 0;
    prev = now;
    if (moving()) {
      clock += Math.min(gap, 100);              // no jump after a pause
      // watch the first second (after a short warm-up); if frames arrive late, hold still
      if (seen < 40 && gap) {
        seen++;
        if (seen > 10) waited += gap;
        if (seen === 40 && waited / 30 > SLOW_MS) still = true;
      }
    }
    const scrolled = dirty;
    if (scrolled) { dirty = false; follow(); }
    if (scrolled || now - last >= IDLE_MS) {
      if (fade > 0.005) draw();
      last = now;
    }
    if (moving()) raf = requestAnimationFrame(frame);
    else prev = 0;
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const refresh = () => { dirty = true; wake(); };

  let resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      // phones "resize" whenever the address bar slides away; only a real change needs new art
      const same = el.wrap.clientWidth === W && el.wrap.clientHeight === H && Math.min(devicePixelRatio || 1, 2) === dpr;
      if (same) measure(); else if (!lost) layout();
      refresh();
    }, 80);
  });
  addEventListener('scroll', refresh, { passive: true });
  document.addEventListener('visibilitychange', wake);
  document.fonts.ready.then(() => { measure(); refresh(); });

  // the browser may reclaim the graphics chip (for example after sleep); pick up where we left off
  el.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  el.canvas.addEventListener('webglcontextrestored', () => { lost = false; setup(); layout(); refresh(); });

  setup();
  layout();
  follow();
  draw();
  dirty = false;
  el.wrap.classList.add('ready');
  wake();
}
