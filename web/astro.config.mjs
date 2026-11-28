import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

const repoName = process.env.GITHUB_REPOSITORY?.split('/')[1];
const isCI = process.env.GITHUB_ACTIONS === 'true';
const base = process.env.BASE_PATH ?? (isCI && repoName ? `/${repoName}` : '/');
const site = process.env.SITE_URL ?? (isCI && process.env.GITHUB_REPOSITORY_OWNER
  ? `https://${process.env.GITHUB_REPOSITORY_OWNER}.github.io`
  : 'https://example.github.io');

export default defineConfig({
  output: 'static',
  site,
  base,
  trailingSlash: 'ignore',
  vite: {
    plugins: [tailwindcss()],
  },
});
