import type { APIRoute } from 'astro';

export const GET: APIRoute = ({ site }) => {
  const origin = (site ?? new URL('https://papersvells.github.io')).origin;
  const base = import.meta.env.BASE_URL || '/';
  const sitemapUrl = new URL(`${base.replace(/\/?$/, '/')}sitemap.xml`, origin).href;
  const body = `User-agent: *\nAllow: /\n\nSitemap: ${sitemapUrl}\n`;
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
