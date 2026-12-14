import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import { remarkUploadPaths } from './src/lib/remark-upload-paths.mjs';
const repo = process.env.GITHUB_REPOSITORY;
const [owner, name] = (repo || '').split('/');
const base =
  process.env.BASE_PATH ||
  (name && name !== `${owner}.github.io` ? `/${name}` : '/');
export default defineConfig({
  markdown: {
    processor: unified({ remarkPlugins: [[remarkUploadPaths, { base, mediaBase: process.env.PUBLIC_API_URL || 'https://blog-api.1705021.xyz' }]] }),
  },
  site:
    process.env.SITE_URL ||
    (owner ? `https://${owner}.github.io` : 'https://example.invalid'),
  base,
  output: 'static',
  trailingSlash: 'always',
});
