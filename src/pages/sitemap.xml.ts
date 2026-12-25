import type { APIRoute } from 'astro';
import { loadSpeciesBuildData } from '../lib/species-build';
import { withBase } from '../config/paths';

const FIXED_PATHS = [
  '',
  'arbres-notables/',
  'especies/',
  'origen/',
  'ombra/',
  'proximitat/',
  'aire/',
  'sequera/',
  'diversitat/',
  'substitucions/',
  'que-es/',
  'metodologia/',
  'credits/',
];

export const GET: APIRoute = ({ site }) => {
  const origin = (site ?? new URL('https://papersvells.github.io')).origin;
  const absolute = (route: string) => new URL(withBase(route), origin).href;
  const speciesData = loadSpeciesBuildData();
  const urls = [
    ...FIXED_PATHS.map(absolute),
    ...(speciesData?.pages.map((species) => absolute(`especies/${species.slug}/`)) ?? []),
  ];
  const escapeXml = (value: string) =>
    value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');
  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
