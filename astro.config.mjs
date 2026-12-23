import { defineConfig } from 'astro/config';

const rawBase = process.env.BASE_PATH || '/';
const base = `/${rawBase.replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');

export default defineConfig({
  output: 'static',
  site: 'https://papersvells.github.io',
  base,
});
