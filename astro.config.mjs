import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://apanda-xu.github.io',
  output: 'static',
  trailingSlash: 'always',
  markdown: { shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false } },
  vite: { build: { sourcemap: false } },
});

