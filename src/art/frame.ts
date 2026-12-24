// The frame: everything about how a post's art looks and behaves on the page.
// Generators (src/generators) only describe the image; this file decides the
// characters, palette, clearings, edges, scroll choreography and animation.
//
// Kept light on purpose:
// - nothing runs until the page has painted, and the art fades in when ready
// - per-cell values that don't change (header clearings, edges, dissolve order)
//   are computed once per resize, not every frame
// - characters are drawn as whole rows per colour, not one call per character
// - it updates 10 times a second, stops when scrolled past or the tab is hidden,
//   and falls back to a still image on slow devices or with reduced motion

import type { Field, Sample } from './types';
import { clamp, fbm, hash, lerp, smooth } from './util';

const CHARS = ' .:-=+*xX#%@';
const BG = [249, 248, 245]; // the page background, --bg in global.css
const COOL = [[31, 58, 95], [42, 127, 143]];
const WARM = [[217, 138, 61], [179, 69, 44]];
const FPS_MS = 100;         // 10 frames a second: the drift is slow, so this is plenty
const SLOW_MS = 18;         // average draw time that switches to a still image

// Colour buckets: tone (6) × density (4) × strength (8). Precomputed once.
// Fewer colours means fewer draw calls: each row is drawn once per colour it uses.
const TB = 6, VB = 4, AB = 8;
const COLORS: string[] = [];
for (let ti = 0; ti < TB; ti++)
  for (let vi = 0; vi < VB; vi++)
    for (let ai = 0; ai < AB; ai++) {
      const s = ti / (TB - 1), v = vi / (VB - 1), a = (ai + 1) / AB;
      const c = [0, 1, 2].map((k) => {
        const cool = lerp(COOL[0][k], COOL[1][k], v);
        const warm = lerp(WARM[0][k], WARM[1][k], v);
        return Math.round(lerp(BG[k], lerp(cool, warm, s), a));
      });
      COLORS.push(`rgb(${c[0]},${c[1]},${c[2]})`);
    }

export interface HeroElements {
  wrap: HTMLElement;          // holds the canvas; gets .ready when the art is drawn
  canvas: HTMLCanvasElement;
  header: HTMLElement;        // the site header that floats over the art
  title: HTMLElement;         // the post title + date block
  text: HTMLElement;          // where the post text begins
}

export function startHero(el: HeroElements, field: Field) {
  const cx = el.canvas.getContext('2d', { alpha: true });
  if (!cx) return;
  const links = [...el.header.querySelectorAll('a')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = (navigator as any).connection?.saveData === true;
  let still = reduce || saveData;

  let W = 0, H = 0, cw = 9, ch = 16, cols = 0, rows = 0, fontPx = 15;
  let hk = new Float32Array(0);     // header clearing per cell (1 = no clearing)
  let melt0 = new Float32Array(0);  // order in which cells dissolve
  let edge = new Float32Array(0);   // soft bottom edge per cell
  let nz = new Float32Array(0);     // noise per cell, for uneven clearings
  let blank: string[] = [];
  // the image is computed on a grid half as fine in each direction, then read smoothly in between
  let gcols = 0, grows = 0;
  let gv = new Float32Array(0), gt = new Float32Array(0);
  let textTop = 0;

  // live state, updated on scroll
  let hOp = 1, tOp = 1, fade = 1, melt = 0;
  let tBox = [0.5, 0.82, 0.34, 0.13];
  const t0 = performance.now();
  let frozenT = 0, last = 0, raf = 0, drawn = 0, total = 0;
  const out: Sample = { v: 0, tone: 0 };

  function layout() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    el.canvas.width = Math.round(W * dpr);
    el.canvas.height = Math.round(H * dpr);
    cx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    fontPx = W < 600 ? 13 : 15;
    cx!.font = `${fontPx}px "Latin Modern Mono", ui-monospace, monospace`;
    cx!.textBaseline = 'top';
    cw = cx!.measureText('M').width || fontPx * 0.6;
    ch = fontPx * 1.07;
    cols = Math.ceil(W / cw) + 1;
    rows = Math.ceil(H / ch) + 1;
    blank = new Array(cols).fill(' ');

    gcols = (cols >> 1) + 2; grows = (rows >> 1) + 2;
    gv = new Float32Array(gcols * grows); gt = new Float32Array(gcols * grows);
    const n = cols * rows;
    hk = new Float32Array(n); melt0 = new Float32Array(n);
    edge = new Float32Array(n); nz = new Float32Array(n);
    const holes = links.map((a) => {
      const b = a.getBoundingClientRect();
      return [(b.left + b.right) / 2, (b.top + b.bottom) / 2, b.width / 2 + 16, b.height / 2 + 12];
    });
    for (let r = 0; r < rows; r++) {
      const y = r / rows, py = r * ch + ch / 2;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, x = c / cols, px = c * cw + cw / 2;
        const noise = fbm(x * 3 + 11, y * 3 + 5);
        nz[i] = noise;
        edge[i] = 0.35 + 0.65 * smooth((1 - y) / 0.22 + (noise - 0.5) * 0.6);
        melt0[i] = hash(c * 1.7 + 3, r * 2.3 + 1) + 0.5 * (1 - y);
        let k = 1;
        for (const [hx, hy, rx, ry] of holes) {
          const d = Math.hypot((px - hx) / rx, (py - hy) / ry);
          if (d > 2.2) continue;
          k *= smooth((d - 0.72 - 0.42 * fbm(px / 38 + hx, py / 38 + 3)) / 0.5);
        }
        hk[i] = k;
      }
    }
    textTop = el.text.getBoundingClientRect().top + scrollY;
  }

  function draw(now: number) {
    const start = performance.now();
    const t = still ? frozenT : (now - t0) / 2600;
    if (!still) frozenT = t;
    const aspect = H / W;
    cx!.clearRect(0, 0, W, H);
    const [tx0, ty0, trx, try_] = tBox;

    for (let gr = 0; gr < grows; gr++) {
      const y = (gr * 2) / rows;
      for (let gc = 0; gc < gcols; gc++) {
        field((gc * 2) / cols, y, t, aspect, out);
        const j = gr * gcols + gc;
        gv[j] = out.v; gt[j] = out.tone;
      }
    }

    for (let r = 0; r < rows; r++) {
      const y = r / rows;
      const top = smooth((0.17 - y) / 0.13);   // a light band along the top, so the header links are always framed
      const gr = r >> 1, fy = (r & 1) * 0.5;
      const lines = new Map<number, string[]>();
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (melt > 0 && melt0[i] < melt * 1.5) continue;     // dissolves from the bottom up
        const x = c / cols;

        // title clearing follows the title and closes as it fades
        const tdx = (x - tx0) / trx, tdy = (y - ty0) / try_;
        const clear = smooth((Math.hypot(tdx, tdy) - 0.55 - 0.45 * nz[i]) / 0.7);
        let m = (1 - (1 - clear) * tOp) * edge[i];
        if (hOp > 0.01 && hk[i] < 1) m *= 1 - (1 - hk[i]) * hOp;
        if (m <= 0.02) continue;

        const gc = c >> 1, fx = (c & 1) * 0.5;
        const j = gr * gcols + gc;
        const v0 = gv[j] + (gv[j + 1] - gv[j]) * fx, v1 = gv[j + gcols] + (gv[j + gcols + 1] - gv[j + gcols]) * fx;
        let v = v0 + (v1 - v0) * fy;
        const t0_ = gt[j] + (gt[j + 1] - gt[j]) * fx, t1_ = gt[j + gcols] + (gt[j + gcols + 1] - gt[j + gcols]) * fx;
        const tone = t0_ + (t1_ - t0_) * fy;
        if (top > 0) {
          const drift = 0.5 + 0.5 * Math.sin(x * 9 + y * 6 + nz[i] * 5 - t * 0.4);
          v = Math.max(v, 0.32 * top * drift);
        }
        v = clamp(v) * m;
        const k = Math.round(Math.pow(v, 1.2) * (CHARS.length - 1));
        if (k <= 0) continue;

        const low = 1 - 0.55 * smooth(melt * 1.3 - 0.4 * (1 - y));
        const a = (0.3 + 0.6 * m) * (0.55 + 0.45 * v) * low;
        const b =
          (Math.round(clamp(tone) * (TB - 1)) * VB + Math.round(v * (VB - 1))) * AB +
          Math.max(0, Math.min(AB - 1, Math.round(a * AB) - 1));
        let line = lines.get(b);
        if (!line) { line = blank.slice(); lines.set(b, line); }
        line[c] = CHARS[k];
      }
      for (const [b, line] of lines) {
        cx!.fillStyle = COLORS[b];
        cx!.fillText(line.join(''), 0, r * ch);
      }
    }

    // watch a few early frames (skipping the first two, which are always slower
    // while the browser warms up); if this device is slow, stop animating
    const spent = performance.now() - start;
    if (!still && drawn < 10) {
      drawn++;
      if (drawn > 2) total += spent;
      if (drawn === 10 && total / 8 > SLOW_MS) still = true;
    }
  }

  function loop(now: number) {
    raf = 0;
    if (still || fade <= 0.01 || document.hidden) return;   // nothing to animate
    if (now - last >= FPS_MS) { draw(now); last = now; }
    raf = requestAnimationFrame(loop);
  }
  const wake = () => { if (!raf && !still && fade > 0.01 && !document.hidden) raf = requestAnimationFrame(loop); };

  // Everything is timed to the text rising: q goes from 0 (top of the page) to 1
  // (the first paragraph has reached the top of the window).
  const qstep = (q: number, a: number, b: number) => 1 - smooth((q - a) / (b - a));
  let pending = false;
  function onScroll() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const q = clamp(scrollY / Math.max(1, textTop - H * 0.1));
      hOp = qstep(q, 0, 0.2);
      tOp = qstep(q, 0.2, 0.7);
      melt = clamp(q * 0.75);
      fade = qstep(q, 0.4, 1);

      el.canvas.style.opacity = fade.toFixed(3);
      el.header.style.opacity = hOp.toFixed(3);
      el.header.style.pointerEvents = hOp < 0.05 ? 'none' : '';
      el.title.style.opacity = tOp.toFixed(3);

      const tb = el.title.getBoundingClientRect();
      tBox = [
        (tb.left + tb.width / 2) / W,
        (tb.top + tb.height / 2) / H,
        Math.min(0.34, (tb.width / 2 + 60) / W / 0.9),
        (tb.height / 2 + 40) / H / 0.9,
      ];

      // nothing of the art is left behind the text
      const at = el.text.getBoundingClientRect().top;
      const mk = `linear-gradient(to bottom, #000 ${Math.round(at - 160)}px, transparent ${Math.round(at - 10)}px)`;
      el.canvas.style.webkitMaskImage = mk;
      el.canvas.style.maskImage = mk;

      if (still && fade > 0.01) draw(performance.now());
      wake();
    });
  }

  let resizeTimer = 0;
  addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => { layout(); onScroll(); draw(performance.now()); }, 120);
  });
  addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', wake);

  layout();
  onScroll();
  requestAnimationFrame(() => {
    draw(performance.now());
    el.wrap.classList.add('ready');
    wake();
  });
}
