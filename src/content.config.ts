import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Each post is a folder in posts/ (at the top of the project):
//   posts/my-post/index.mdx   the post         ->  /writing/my-post/
//   posts/my-post/art.json    optional opening art, from the art generator
//   posts/my-post/*.png       optional images used by the post
// Make a new one with:  npm run new "My post title"
const writing = defineCollection({
  loader: glob({ base: './posts', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    date: z.coerce.date(),
    // Drafts show while you preview with `npm run dev`, never on the live site.
    draft: z.boolean().default(false),
    // The contents list in the left margin. Set to false to hide it for this post.
    toc: z.boolean().default(true),
  }),
});

export const collections = { writing };
