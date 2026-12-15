import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Posts are .md or .mdx files in src/content/writing/.
// The file name becomes the URL: my-post.mdx -> /writing/my-post/
const writing = defineCollection({
  loader: glob({ base: './src/content/writing', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    date: z.coerce.date(),
    // Drafts show while you preview with `npm run dev`, never on the live site.
    draft: z.boolean().default(false),
  }),
});

export const collections = { writing };
