#!/usr/bin/env node
// Start a new post:   npm run new "My post title"
//
// Makes posts/my-post-title/index.mdx as a draft dated today,
// and tells you where it is and where to preview it.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const title = process.argv.slice(2).join(' ').trim();
if (!title) {
  console.log('Usage: npm run new "My post title"');
  process.exit(1);
}

const slug = title
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 60)
  .replace(/-+$/, '');

if (!slug) {
  console.log('That title has no letters or numbers to make an address from. Try another.');
  process.exit(1);
}

const dir = join('posts', slug);
const file = join(dir, 'index.mdx');
if (existsSync(dir)) {
  console.log(`There's already a post at ${dir}/ — pick another title, or open that one.`);
  process.exit(1);
}

const d = new Date();
const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const quoted = JSON.stringify(title);

mkdirSync(dir, { recursive: true });
writeFileSync(
  file,
  `---
title: ${quoted}
description: ""   # one line for search results and link previews (optional)
date: ${today}
draft: true
---

{/* Write the post below. Delete "draft: true" above when it's ready to publish.
    For opening art, put an art.json from the art generator in this folder. */}

`,
);

console.log(`
  New post:  ${file}
  Preview:   http://localhost:4321/writing/${slug}/   (with npm run dev running)

  It's a draft, so it only shows on your computer. To publish, delete "draft: true"
  from the top of the file, then commit and push.
`);
