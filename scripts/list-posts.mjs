#!/usr/bin/env node
// List every post:   npm run posts
//
// Shows each post's title, whether it's a draft, whether it has opening art,
// the file to edit, and its preview address.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = 'posts';
if (!existsSync(root)) {
  console.log('No posts/ folder yet. Start one with: npm run new "My post title"');
  process.exit(0);
}

const field = (text, key) => {
  const m = text.match(new RegExp(`^${key}:\\s*(.*)$`, 'm'));
  return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
};

const posts = [];
for (const name of readdirSync(root)) {
  const dir = join(root, name);
  if (!statSync(dir).isDirectory()) continue;
  const file = ['index.mdx', 'index.md'].map((f) => join(dir, f)).find(existsSync);
  if (!file) continue;
  const text = readFileSync(file, 'utf8');
  const front = text.split(/^---\s*$/m)[1] ?? '';
  posts.push({
    title: field(front, 'title') || name,
    date: field(front, 'date'),
    draft: /^draft:\s*true\s*$/m.test(front),
    art: existsSync(join(dir, 'art.json')),
    file,
    url: `http://localhost:4321/writing/${name}/`,
  });
}

if (!posts.length) {
  console.log('No posts yet. Start one with: npm run new "My post title"');
  process.exit(0);
}

posts.sort((a, b) => b.date.localeCompare(a.date));
console.log('');
for (const p of posts) {
  const tags = [p.draft ? 'draft' : 'published', p.art ? 'art' : null].filter(Boolean).join(', ');
  console.log(`  ${p.title}`);
  console.log(`    ${p.date}  ·  ${tags}`);
  console.log(`    edit:     ${p.file}`);
  console.log(`    preview:  ${p.url}\n`);
}
