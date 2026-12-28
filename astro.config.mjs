import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

export default defineConfig({
  site: 'https://srivatsay3.github.io',

  integrations: [mdx()],

  // Fetches a page when the reader points at its link, so it opens right away.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },

  markdown: {
    // The remark/rehype pipeline, so we can add math:
    // $inline$ and $$display$$ are turned into HTML when the site builds.
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex],
    }),
    // Code highlighting, also done at build time.
    shikiConfig: { theme: 'github-light' },
  },
});
