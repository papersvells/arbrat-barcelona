const rawBase = import.meta.env.BASE_URL || '/';

export const BASE_URL = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

export function withBase(path: string): string {
  if (path.startsWith('#')) return `${BASE_URL}${path}`;
  const clean = path.replace(/^\/+/, '');
  return `${BASE_URL}${clean}`;
}

export function dataUrl(file: string): string {
  return withBase(`data/${file.replace(/^\/+/, '')}`);
}
