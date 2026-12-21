import { allWatches, origin, robotsHeader, sitemapPaths } from './_catalogue';
import { images, watchUrl, xml } from '../../src/shared/catalogue';
import { founder } from '../../src/shared/content';
import { publicPhotos } from './lib/photos';

type Row = {
  id: string;
  brand: string;
  updated_at?: string;
  created_at?: string;
  image: string;
  images: string[];
};
const xmlHeader = '<?xml version="1.0" encoding="UTF-8"?>';
const namespace = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const open =
  xmlHeader +
  '<urlset xmlns="' +
  namespace +
  '" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">';
const close = '</urlset>';

// Size the response by UTF-8 bytes too. With up to 12 photographs per watch a
// sitemap reaches the Netlify response limit well before Google's URL limit.
export function sitemapXml(rows: Row[], base: string, part = 0, maxBytes = 4_500_000) {
  const byPath = new Map(rows.map((row) => [watchUrl(row), row]));
  const paths = sitemapPaths(rows);
  let block = 1;
  let count = 0;
  const overhead = Buffer.byteLength(open + close);
  let size = overhead;
  const selected: string[] = [];
  for (const path of paths) {
    const row = byPath.get(path);
    const updated = row?.updated_at || row?.created_at;
    const photos = row ? images(publicPhotos(row, base)) : path === '/about' ? [base + founder.portrait] : [];
    const entry =
      '<url><loc>' +
      xml(base + path) +
      '</loc>' +
      (updated && Number.isFinite(Date.parse(updated))
        ? '<lastmod>' + new Date(updated).toISOString() + '</lastmod>'
        : '') +
      photos.map((photo) => '<image:image><image:loc>' + xml(photo) + '</image:loc></image:image>').join('') +
      '</url>';
    const bytes = Buffer.byteLength(entry);
    if (count && (size + bytes > maxBytes || count >= 40000)) {
      block++;
      size = overhead;
      count = 0;
    }
    if (block === (part || 1)) selected.push(entry);
    size += bytes;
    count++;
  }
  if (part > block) return null;
  if (!part && block > 1) {
    return (
      xmlHeader +
      '<sitemapindex xmlns="' +
      namespace +
      '">' +
      Array.from(
        { length: block },
        (_, i) => '<sitemap><loc>' + xml(base + '/sitemap.xml?part=' + (i + 1)) + '</loc></sitemap>',
      ).join('') +
      '</sitemapindex>'
    );
  }
  return open + selected.join('') + close;
}

export const handler = async (event: any = {}) => {
  const value = event.queryStringParameters?.part;
  if (value != null && !/^[1-9]\d*$/.test(value)) return { statusCode: 404, body: '' };
  try {
    // Select public catalogue images only. Never fetch report files, video paths or customer data.
    const rows = await allWatches(undefined, 'id,brand,updated_at,created_at,image,images');
    const body = sitemapXml(rows, origin(), Number(value || 0));
    if (!body) return { statusCode: 404, body: '' };
    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(robotsHeader() ? { 'X-Robots-Tag': robotsHeader()! } : {}),
      },
      body,
    };
  } catch (error) {
    console.error('Sitemap unavailable', error);
    return {
      statusCode: 503,
      headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' },
      body: 'Sitemap temporarily unavailable',
    };
  }
};
