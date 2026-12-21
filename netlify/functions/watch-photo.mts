import { photoSource } from './lib/photos';

// The storage service returns X-Robots-Tag: none. Deliver our own public
// photographs on the shop's domain, byte for byte. No auth or cookies go upstream.
export default async function watchPhoto(request: Request) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const file = new URL(request.url).pathname.split('/').at(-1) || '';
  const source = photoSource(file);
  if (!source) return new Response(null, { status: 404 });
  try {
    const response = await fetch(source, {
      method: request.method,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 400 || response.status === 404) return new Response(null, { status: 404 });
    if (response.status !== 200) throw new Error('Catalogue storage unavailable');
    if (response.headers.get('content-type')?.split(';')[0] !== 'image/jpeg')
      return new Response(null, { status: 404 });
    const headers = new Headers({
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=86400',
      'Netlify-CDN-Cache-Control': 'public, durable, max-age=604800, stale-while-revalidate=86400',
    });
    if (process.env.CONTEXT && process.env.CONTEXT !== 'production') headers.set('X-Robots-Tag', 'noindex');
    return new Response(request.method === 'HEAD' ? null : response.body, { headers });
  } catch {
    // Let the browser retrieve the same public JPEG directly on a transient cache miss.
    return new Response(null, { status: 302, headers: { Location: source, 'Cache-Control': 'no-store' } });
  }
}
