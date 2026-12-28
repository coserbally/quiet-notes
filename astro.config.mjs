import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import { remarkUploadPaths } from './src/lib/remark-upload-paths.mjs';
const repo = process.env.GITHUB_REPOSITORY;
const [owner, name] = (repo || '').split('/');
const base =
  process.env.BASE_PATH ||
  (name && name !== `${owner}.github.io` ? `/${name}` : '/');
export default defineConfig({
  // Use the same page components and content collections for both views.
  integrations: [{
    name: 'studio-pages',
    hooks: {
      'astro:config:setup'({ injectRoute }) {
        injectRoute({ pattern: '/studio/room', entrypoint: './src/views/RoomStudio.astro', prerender: true });
        for (const page of [
          'index', 'universe', 'moments', 'category/life', 'category/research', 'travel',
          'posts/[...id]', 'places/[place]',
        ]) {
          injectRoute({
            pattern: page === 'index' ? '/studio' : '/studio/' + page,
            entrypoint: './src/pages/' + page + '.astro',
            prerender: true,
          });
        }
      },
    },
  }],
  markdown: {
    processor: unified({ remarkPlugins: [[remarkUploadPaths, { base }]] }),
  },
  site:
    process.env.SITE_URL ||
    (owner ? `https://${owner}.github.io` : 'https://example.invalid'),
  base,
  output: 'static',
  build: { inlineStylesheets: 'always' },
  trailingSlash: 'always',
});
