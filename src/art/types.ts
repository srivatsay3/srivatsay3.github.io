// How the frame asks an art file what to draw.
//
// The frame (frame.ts) owns everything about how the art looks and behaves on the
// page: characters, palette, the clearings around the header and title, edges,
// scroll fades and motion. The art file only says how dense the art is at each
// point and whether that point is on the cool or warm side.

/** Written for one character cell. Reused between calls. */
export interface Sample {
  /** Density 0–1. Picks the character and how strong it is. */
  v: number;
  /** 0 = cool side of the palette, 1 = warm side. */
  tone: number;
}

/**
 * x, y   position across the window, 0–1 (any window shape)
 * t      slow time, for drift (0 when motion is reduced)
 * aspect window height / width
 * out    write the result here (no new objects per call)
 */
export type Field = (x: number, y: number, t: number, aspect: number, out: Sample) => void;
