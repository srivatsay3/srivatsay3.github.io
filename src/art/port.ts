// The port: reads an art.json file (made by any generator, outside this site)
// and turns it into something the frame can draw.
//
// art.json, version 1
// {
//   "format":  "ascii-art",
//   "version": 1,
//   "width":   160,                 // grid columns
//   "height":  90,                  // grid rows
//   "density": "<base64>",          // width × height bytes, row by row: 0 = empty … 255 = densest
//   "tone":    "<base64>"           // optional, same shape: 0 = cool … 255 = warm
// }                                 // without "tone", the art runs cool on the left to warm on the right
//
// The grid is stretched to cover the window (cropping, never squashing), read
// smoothly between cells, and given a gentle drift so it isn't frozen.
// Anything that isn't a valid version 1 file is rejected, and the post simply
// shows without art.

import type { Field } from './types';
import { clamp, fbm, smooth } from './util';

interface ArtFile {
  format: string;
  version: number;
  width: number;
  height: number;
  density: string;
  tone?: string;
}

const decode = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export async function loadArt(url: string): Promise<Field> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`couldn't load ${url} (${res.status})`);
  const file: ArtFile = await res.json();

  if (file.format !== 'ascii-art') throw new Error('not an ascii-art file');
  if (file.version !== 1) throw new Error(`art format version ${file.version} isn't supported (this site reads version 1)`);
  const w = file.width | 0, h = file.height | 0;
  if (w < 2 || h < 2) throw new Error('art grid is too small');
  const vals = decode(file.density);
  if (vals.length !== w * h) throw new Error(`density has ${vals.length} values, expected ${w * h}`);
  const tones = file.tone ? decode(file.tone) : null;
  if (tones && tones.length !== w * h) throw new Error(`tone has ${tones.length} values, expected ${w * h}`);

  const at = (arr: Uint8Array, gx: number, gy: number) => {
    const x0 = Math.max(0, Math.min(w - 1, Math.floor(gx))), y0 = Math.max(0, Math.min(h - 1, Math.floor(gy)));
    const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    const fx = clamp(gx - x0), fy = clamp(gy - y0);
    const a = arr[y0 * w + x0], b = arr[y0 * w + x1], c = arr[y1 * w + x0], d = arr[y1 * w + x1];
    return ((a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy) / 255;
  };
  const gridAspect = h / w;

  return (x, y, t, aspect, out) => {
    // cover-fit: map the window onto the grid, cropping the longer side
    let u = x, v = y;
    if (aspect > gridAspect) u = 0.5 + (x - 0.5) * (gridAspect / aspect);
    else v = 0.5 + (y - 0.5) * (aspect / gridAspect);

    // gentle drift: a slow wobble in where we read, and a breathing density
    const wob = fbm(u * 3 + t * 0.05, v * 3) - 0.5;
    const gx = (u + wob * 0.012) * (w - 1), gy = (v + wob * 0.012) * (h - 1);
    const breathe = 0.85 + 0.15 * Math.sin(t * 0.6 + fbm(u * 4, v * 4) * 6);

    out.v = clamp(at(vals, gx, gy) * breathe);
    out.tone = tones ? at(tones, gx, gy) : smooth((x - 0.3) / 0.4);
  };
}
