// eBay accepts larger files than our website. Keep each temporary upload
// below the private bucket's per-object limit until the worker joins the bytes.
export const ebayLimit = 150_000_000;
export const partBytes = 48 * 1024 * 1024;
export const staging = 'ebay-hd';
export const validKey = (key: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key);
export function clipKey(path: string) {
  const key = /^clips\/([^/]+)\.mp4$/.exec(path)?.[1] || '';
  return validKey(key) ? key : '';
}
export function videoParts(key: string, size: number) {
  if (!validKey(key) || !Number.isSafeInteger(size) || size < 1 || size > ebayLimit)
    throw new Error('Invalid eBay video transfer.');
  return Array.from({ length: Math.ceil(size / partBytes) }, (_, index) => ({
    path: staging + '/' + key + '-' + size + '-' + index + '.mp4',
    start: index * partBytes,
    end: Math.min(size, (index + 1) * partBytes),
  }));
}
