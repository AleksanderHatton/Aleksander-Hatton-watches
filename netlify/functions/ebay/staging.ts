import { videoBucket } from '../../../src/shared/condition';
import { staging, validKey, videoParts, ebayLimit } from '../../../src/shared/ebayVideo';
import { HttpError } from '../_shared';

export type Transfer = { key: string; size: number };
type PartInfo = { name: string; metadata?: { size?: number }; created_at?: string };
const incomplete = () => new HttpError(409, 'Incomplete eBay video upload. The current video is unchanged.');

export function manifest(key: string, files: PartInfo[], expected?: number): Transfer | null {
  if (!validKey(key)) throw incomplete();
  if (!files.length && expected === undefined) return null;
  const size = Number(files[0]?.name.slice(key.length + 1).split('-')[0]);
  if (!Number.isSafeInteger(size) || size <= 0 || size > ebayLimit || (expected !== undefined && size !== expected))
    throw incomplete();
  const parts = videoParts(key, size);
  if (parts.length !== files.length || !parts.every(({ path, start, end }) => files.some(file =>
    staging + '/' + file.name === path && Number(file.metadata?.size) === end - start))) throw incomplete();
  return { key, size };
}

export async function stagedVideo(db: any, key: string, expected?: number) {
  if (!validKey(key)) throw incomplete();
  const { data, error } = await db.storage.from(videoBucket).list(staging, { search: key + '-', limit: 4 });
  if (error || !data) throw new HttpError(502, 'Could not verify the high-quality video. Retrying.');
  return manifest(key, data, expected);
}

export async function readParts(db: any, transfer: Transfer) {
  const parts: Blob[] = [];
  for (const {path, start, end} of videoParts(transfer.key, transfer.size)) {
    const { data, error } = await db.storage.from(videoBucket).download(path);
    if (error || !data || data.size !== end - start) throw incomplete();
    parts.push(data);
  }
  return new Blob(parts, { type: 'video/mp4' });
}

export async function discardParts(db: any, transfer: Transfer) {
  try {
    const paths = videoParts(transfer.key, transfer.size).map(p => p.path);
    const { error } = await db.storage.from(videoBucket).remove(paths);
    if (error) console.warn('Temporary eBay video pending cleanup.');
  } catch { console.warn('Temporary eBay video pending cleanup.'); }
}

// Expire abandoned uploads, including interrupted saves. Never delete a web clip.
export async function expireParts(db: any, now: number) {
  try {
    const bucket = db.storage.from(videoBucket);
    const { data, error } = await bucket.list(staging, { limit: 100, sortBy: { column: 'created_at', order: 'asc' } });
    if (error || !data) return;
    const paths = data.filter((part: PartInfo) => validKey(part.name.slice(0, 36)) &&
      /^-\d{1,9}-[0-2]\.mp4$/.test(part.name.slice(36)) &&
      Date.parse(part.created_at || '') < now - 48 * 60 * 60 * 1000)
      .map((part: PartInfo) => staging + '/' + part.name);
    if (paths.length) await bucket.remove(paths);
  } catch { console.warn('Temporary eBay video cleanup deferred.'); }
}
