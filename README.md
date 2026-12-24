# srivatsay3.github.io

My personal site. Pushing to `main` publishes it at **https://srivatsay3.github.io** in about a minute.

---

## The short version

```bash
npm run dev                  # preview the site at http://localhost:4321 (leave it running)
npm run new "Post title"     # start a new post
npm run posts                # list every post: what to edit, where to preview it
```

A post is a folder in `posts/`. Write in its `index.mdx`. Delete `draft: true` to publish, then:

```bash
git add -A && git commit -m "Describe the change" && git push
```

---

## Everyday tasks

### Preview the site

```bash
npm run dev
```

Open http://localhost:4321. Leave this running in its own terminal. The page refreshes every time you save a file. Press `Ctrl+C` to stop it.

### Write a new post

```bash
npm run new "Why evals are hard"
```

This creates the post and tells you where it is:

```
posts/why-evals-are-hard/
└── index.mdx            ← write here
```

Open `index.mdx`, write below the `---` lines, and preview it at the address the command printed, here http://localhost:4321/writing/why-evals-are-hard/.

The folder name becomes the address: `posts/why-evals-are-hard/` → `/writing/why-evals-are-hard/`.

### Edit a post

```bash
npm run posts
```

This lists every post with its file and preview address. Open the file, edit, and save. The preview updates by itself.

### Publish a post

New posts are drafts: you see them while previewing, but they never go live. When a post is ready:

1. Delete the `draft: true` line at the top of its `index.mdx`.
2. Push:
   ```bash
   git add -A
   git commit -m "Publish: Why evals are hard"
   git push
   ```

It's live about a minute later. To watch it deploy, open the repo's **Actions** tab on GitHub.

### Unpublish or delete a post

- **Hide it again:** add `draft: true` back to the top, then push.
- **Delete it for good:** delete its folder in `posts/`, then push.

### Give a post opening art

Make an `art.json` with the art generator (a separate project), and put it in the post's folder:

```
posts/why-evals-are-hard/
├── index.mdx
└── art.json             ← the post now opens with full-screen art
```

Remove the art by deleting the file. Posts without `art.json` open with a plain title.

### Add images to a post

Put the image in the post's folder, then either:

```mdx
![A short description](./loss-curve.png)
```

or, for a caption, import it at the top of the post and use `Figure`:

```mdx
import lossCurve from './loss-curve.png';

<Figure src={lossCurve} alt="Loss falling over training" caption="Figure 1. Training loss." />
```

### Change the homepage text

Edit **`intro.md`** at the top of the project: one paragraph per block, links as `[text](https://…)`.

### Change your name or links

Edit **`site.config.ts`** at the top of the project.

### Change how the site looks

Edit **`src/styles/global.css`**. Colors and the text thickness are set at the top of the file.

---

## Writing reference

Posts are Markdown (`.mdx`), plus a few extras that work in every post without any setup:

| You write | You get |
| --- | --- |
| `**bold**`, `*italics*`, `[a link](https://…)` | the usual Markdown |
| `## Heading` | a section heading, listed in the contents in the left margin (`###` for subsections) |
| `$x^2$` and, on their own lines, `$$ … $$` | math, inline and displayed |
| ```` ```python ```` … ```` ``` ```` | highlighted code |
| `word<Sidenote>An aside.</Sidenote>` | a numbered note in the margin (it moves below the line on phones) |
| `<Figure src={image} alt="…" caption="…" />` | an image with a caption (add `wide` to make it larger) |
| `a claim[^1]` … `[^1]: The source.` | a footnote |
| `> a quote` | a block quote |

`posts/example-post/` uses all of them. It's a good file to copy from.

The top of each post (between the `---` lines) holds its settings:

```yaml
---
title: "Why evals are hard"
description: "One line for search results and link previews."   # optional
date: 2026-12-16
draft: true                                                      # delete to publish
toc: false                                                       # optional: hide the contents list
---
```

Every post automatically gets a "Cite this post" block with BibTeX at the end. On wide screens, a post with two or more sections also gets a contents list in the left margin that follows you as you read.

---

## Where everything is

```
website/
├── README.md            ← this file
├── posts/               ← every post, one folder each   (you'll work here)
│   └── example-post/
│       ├── index.mdx        the post
│       └── art.json         its opening art (optional)
├── intro.md             ← the text under your name on the homepage   (you'll work here)
├── site.config.ts       ← your name and links   (you'll work here)
├── public/              ← files served as they are: fonts, favicon, shared images
├── scripts/             ← what `npm run new` and `npm run posts` run
└── src/                 ← how the site is built (only needed to change the site itself)
    ├── pages/               one file per address
    │   ├── index.astro          the homepage  (/)
    │   └── writing/
    │       ├── index.astro      the list of posts  (/writing/)
    │       └── [...slug].astro  every post page  (/writing/<post>/)
    ├── layouts/             the frames pages sit in
    │   ├── Base.astro           every page: header, footer, fonts
    │   └── Post.astro           a post: title or opening art, the text, the citation
    ├── components/          pieces used inside pages and posts
    │   ├── Sidenote.astro       margin notes
    │   ├── Toc.astro            the contents list beside a post
    │   ├── Figure.astro         images with captions
    │   └── PostList.astro       the dated list of posts
    ├── art/                 shows a post's art.json (see src/art/README.md)
    ├── styles/global.css    the whole look
    ├── lib/posts.ts         gets the list of posts and formats dates
    └── content.config.ts    what goes at the top of a post (title, date, draft…)
```

---

## Building on it

- **Add a page** (for example `/about/`): create `src/pages/about.astro`. Wrap it in `<Base title="About">…</Base>`, like `src/pages/writing/index.astro`. Add it to the top-right menu with `NAV` in `site.config.ts`.
- **Add a field to every post** (for example `tags`): add it to the list in `src/content.config.ts`, then use `post.data.tags` in `src/layouts/Post.astro`.
- **Add something posts can use** (like `Sidenote`): add a component in `src/components/`, then add it to the `components={{ … }}` list in `src/pages/writing/[...slug].astro`. Every post can then use it without importing it.
- **Change the opening art's behavior**: everything is in `src/art/frame.ts`. The art file format is defined in `src/art/port.ts`. If you change the format, change the generator's `artfile.py` to match.

How it's built: [Astro](https://docs.astro.build) turns these files into a static site. On every push to `main`, `.github/workflows/deploy.yml` builds it and publishes it to GitHub Pages.

---

## When something goes wrong

| Problem | Fix |
| --- | --- |
| `npm run dev` says another server is already running | One is already running; open http://localhost:4321. To restart: `npx astro dev stop`, then `npm run dev`. |
| A post doesn't show on the live site | It's probably still a draft: check for `draft: true` at the top. |
| A post shows locally but not live after pushing | Check the **Actions** tab on GitHub. A red ✗ means the build failed; click it to read why. |
| The build says a post "does not match collection schema" | A setting at the top of the post is mistyped. Check `date` (format `2026-12-16`) and `draft` (exactly `true`). |
| The opening art doesn't appear | Check that the file is named `art.json` and sits in the post's folder. The browser console says if the file was rejected. |
| The fonts look wrong after a change | Hard refresh: `Cmd+Shift+R`. |
