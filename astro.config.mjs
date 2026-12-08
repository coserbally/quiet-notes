import { defineConfig } from 'astro/config';
const repo = process.env.GITHUB_REPOSITORY;
const [owner, name] = (repo || '').split('/');
export default defineConfig({
  site: process.env.SITE_URL || (owner ? `https://${owner}.github.io` : 'https://example.invalid'),
  base: process.env.BASE_PATH || (name && name !== `${owner}.github.io` ? `/${name}` : '/'),
  output: 'static', trailingSlash: 'always',
});
