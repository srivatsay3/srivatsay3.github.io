# Opening art: how it's displayed

A post opens with full-screen ASCII art when its folder (in `posts/`) has an `art.json`.
The art itself comes from the separate art generator project. This folder is
only the site's side: it reads the file and displays it.

| File | What it does |
| --- | --- |
| `port.ts` | Reads `art.json` (format version 1), checks it, and turns it into something to draw. The only code here that knows the file format. |
| `frame.ts` | Everything about how the art looks and behaves: characters, palette, clearings around the header and title, edges, scroll fades, motion, and speed safeguards. The same for every post. |
| `Art.astro` | Places the canvas, then loads the file and starts the frame after the page has painted. |
| `types.ts`, `util.ts` | Shared types and small math helpers. |

`src/layouts/Post.astro` looks for `art.json` next to each post and uses this
only when it finds one.

## The file format (version 1)

```json
{
  "format":  "ascii-art",
  "version": 1,
  "width":   160,
  "height":  90,
  "density": "<base64: width × height bytes, row by row, 0 = empty … 255 = densest>",
  "tone":    "<base64: same shape, 0 = cool … 255 = warm (optional)>"
}
```

If a file is missing, broken or a different version, the post shows its plain
title instead, and the browser console says why.

## Speed

- The post's text shows first. The art starts loading alongside it, then fades in.
- About 4 KB of script, plus the art file (typically 10–20 KB compressed), only on posts that have art.
- The graphics chip does the drawing (WebGL), so it keeps pace with your scrolling. It stops when you scroll past it or switch tabs.
- A browser without WebGL shows the plain title instead.
- It holds still with reduced motion or data saver on, and on devices too slow to keep up.
