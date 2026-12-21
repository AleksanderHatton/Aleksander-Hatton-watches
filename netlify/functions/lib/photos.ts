// The uploader stores immutable JPEGs under random names. Only that public
// catalogue prefix is mapped. Contact forms, reports and signed URLs are unrelated.
const filename =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9]{13}-[a-z0-9]{1,10})\.jpg$/i;
function storageRoot() {
  const project = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  return project ? project + '/storage/v1/object/public/watch-images/catalogue/' : '';
}

export function photoSource(file: string) {
  const root = storageRoot();
  return root && filename.test(file) ? root + file : '';
}

export function publicPhoto(url: string, origin: string) {
  const root = storageRoot();
  if (!root || !url || !url.startsWith(root)) return url;
  const file = url.slice(root.length);
  return filename.test(file) ? origin + '/watch-photos/' + file : url;
}

export function publicPhotos<T extends { image: string; images: string[] }>(row: T, origin: string): T {
  return {
    ...row,
    image: publicPhoto(row.image, origin),
    images: (row.images || []).map((url) => publicPhoto(url, origin)),
  };
}
