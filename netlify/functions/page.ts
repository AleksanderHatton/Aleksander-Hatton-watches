import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import Storefront from '../../src/components/Storefront';
import { emptyPage, jsonSafe, metadata, routeFor, schema, xml } from '../../src/shared/catalogue';
import { loadPage, origin, robotsHeader } from './_catalogue';
import { checkoutReturn, reviewsEnabled, validReturn } from './lib/checkout-return';
let templatePromise: Promise<string>;

// Netlify static header rules do not apply to function responses.
export const storefrontHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data: blob:", "media-src 'self' blob: https://*.supabase.co",
    "connect-src 'self' blob: data: https://api.pwnedpasswords.com https://*.supabase.co https://*.stripe.com",
    "worker-src 'self' blob:", "frame-src https://*.stripe.com https://*.link.com",
    "object-src 'none'", "base-uri 'none'", "form-action 'self' https://*.stripe.com", "frame-ancestors 'none'",
  ].join('; '),
};

export function confirmationHeaders() {
  // Netlify's static header rules do not cover server-rendered pages.
  return {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'Strict-Transport-Security': storefrontHeaders['Strict-Transport-Security'],
    'Permissions-Policy': storefrontHeaders['Permissions-Policy'],
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': [
      "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'",
      "script-src 'self' https://apis.google.com", "style-src 'self' 'unsafe-inline'",
      "font-src 'self'", "img-src 'self' data: https://www.google.com https://www.gstatic.com",
      "connect-src 'self' https://apis.google.com https://www.google.com",
      "frame-src https://www.google.com https://apis.google.com",
    ].join('; '),
  };
}

export function renderDocument(template: string, data: ReturnType<typeof emptyPage>) {
  const meta = metadata(data);
  const robots =
    robotsHeader() || (meta.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large');
  const tags = [
    ['name', 'description', meta.description],
    ['name', 'robots', robots],
    ['property', 'og:title', meta.title],
    ['property', 'og:description', meta.description],
    ['property', 'og:url', meta.canonical],
    ['property', 'og:type', meta.type],
    ['property', 'og:locale', 'en_GB'],
    ['property', 'og:site_name', 'Aleksander Hatton Watches'],
    ['name', 'twitter:card', meta.image && data.route.kind !== 'about' ? 'summary_large_image' : 'summary'],
    ['name', 'twitter:title', meta.title],
    ['name', 'twitter:description', meta.description],
    ['property', 'og:image', meta.image],
    ['property', 'og:image:alt', meta.image && meta.imageAlt],
    ['name', 'twitter:image', meta.image],
    ['name', 'twitter:image:alt', meta.image && meta.imageAlt],
  ];
  const head = [
    data.route.kind === 'home'
      ? '<link rel="preload" as="image" href="/media/speedmaster.webp" fetchpriority="high">'
      : '',
    '<title>' + xml(meta.title) + '</title>',
    '<link rel="canonical" href="' + xml(meta.canonical) + '">',
    ...tags
      .filter(([, , value]) => !!value)
      .map(([attr, name, value]) => '<meta ' + attr + '="' + name + '" content="' + xml(value) + '">'),
    '<script id="site-schema" type="application/ld+json">' + jsonSafe(schema(data)) + '</script>',
  ].join('');
  return template
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace('<!--SEO_HEAD-->', () => head)
    .replace(
      '<div id="root"></div>',
      () =>
        `<div id="root">${renderToString(React.createElement(Storefront, { data }))}</div><script id="page-data" type="application/json">${jsonSafe(data)}</script>`,
    );
}
export const handler = async (event: any) => {
  if (!['GET', 'HEAD'].includes(event.httpMethod))
    return { statusCode: 405, headers: { Allow: 'GET, HEAD' }, body: '' };
  const path = event.path || '/';
  const query = event.rawQuery || new URLSearchParams(event.queryStringParameters || {}).toString();
  const input = path + (query ? '?' + query : '');
  const r = routeFor(input);
  if (r.redirect) return { statusCode: 301, headers: { Location: r.redirect }, body: '' };
  // Canonicalise trailing slashes without dropping enquiry / attribution parameters.
  if (path !== '/' && path.endsWith('/'))
    return { statusCode: 301, headers: { Location: r.path + (query ? '?' + query : '') }, body: '' };
  try {
    const params = new URLSearchParams(query);
    if (path === '/account' && params.has('session_id')) {
      const headers = confirmationHeaders();
      const id = params.get('session_id') || '';
      if (params.getAll('payment').length !== 1 || params.get('payment') !== 'success' ||
          params.getAll('session_id').length !== 1 || !reviewsEnabled() ||
          !validReturn(id, event.headers?.cookie || '')) {
        const location = params.get('payment') === 'success' ? checkoutReturn : '/account';
        return { statusCode: 303, headers: { ...headers, Location: location }, body: '' };
      }
      // No session ID, customer fields, dashboard or Supabase auth client in the HTML.
      return {
        statusCode: 200, headers,
        body: event.httpMethod === 'HEAD' ? '' : await readFile(resolve('dist/order-confirmation.html'), 'utf8'),
      };
    }
    let data;
    try {
      data = await loadPage(input);
    } catch {
      console.error('Public catalogue unavailable.');
      data = emptyPage(input);
      data.origin = origin();
      data.status = 503;
      data.route.kind = 'unavailable';
    }
    templatePromise ??= readFile(resolve('dist/index.html'), 'utf8');
    const body = renderDocument(await templatePromise, data);
    return {
      statusCode: data.status,
      headers: {
        ...storefrontHeaders,
        ...(data.status === 503 ? { 'Retry-After': '60' } : {}),
        ...(robotsHeader() ? { 'X-Robots-Tag': robotsHeader()! } : {}),
      },
      body: event.httpMethod === 'HEAD' ? '' : body,
    };
  } catch {
    console.error('Storefront rendering unavailable.');
    return {
      statusCode: 503,
      headers: {
        ...storefrontHeaders,
        'Retry-After': '60',
      },
      body: '<h1>Temporarily unavailable</h1><p>Please try again shortly.</p>',
    };
  }
};
