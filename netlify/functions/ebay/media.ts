import { randomUUID } from 'node:crypto';
import { BlobSource, Input, MP4 } from 'mediabunny';
import { clipKey } from '../../../src/shared/ebayVideo';
import { stagedVideo, readParts, discardParts, expireParts, type Transfer } from './staging';
import { HttpError } from '../_shared';
import { accessToken, config, environment, list, readRemote, trading, xml } from './client';
import { acquire, checked, release } from './sync';
import { mergeReport, reportBlock, reportHash, watchReport } from './report';

type VideoState = {
  path?: string; id?: string; attachedId?: string; status?: string;
  error?: string; retryAt?: number; failures?: number;
  transfer?: Transfer; uploadBytes?: number;
};
const videoId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
const pathValid = (path: string) => /^clips\/[a-f0-9-]{36}\.mp4$/.test(path);
// Media uses its own production host and beta-version path (not the Trading/OAuth host).
function mediaRoot() {
  config(); // Keep production operations disabled in deploy previews.
  if (environment() !== 'production') throw new HttpError(400, 'eBay video upload is only supported in production.');
  return 'https://apim.ebay.com/commerce/media/v1_beta/video';
}
function mediaProblem(status: number, operation: string) {
  if (status === 401 || status === 403) return new HttpError(403, 'eBay video access needs authorisation. Reconnect your seller account.');
  return new HttpError(502, 'eBay video API (' + operation + ') returned HTTP ' + status + '.');
}
export async function createVideo(token: string, title: string, size: number) {
  const r = await fetch(mediaRoot(), { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: title.slice(0, 80), size, classification: ['ITEM'] }) });
  if (r.status !== 201) throw mediaProblem(r.status, 'create');
  const loc = r.headers.get('Location') || '';
  const id = loc.split('?')[0].replace(/\/$/, '').split('/').pop();
  if (!videoId(id)) throw new HttpError(502, 'eBay did not return a video ID.');
  return id;
}
export async function getVideo(token: string, id: string) {
  if (!videoId(id)) throw new HttpError(400, 'Invalid eBay video ID.');
  const r = await fetch(mediaRoot() + '/' + id, { redirect: 'error', headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw mediaProblem(r.status, 'status check');
  return await r.json();
}
export async function uploadVideo(token: string, id: string, clip: Blob) {
  if (!videoId(id)) throw new HttpError(400, 'Invalid eBay video ID.');
  let offset = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    const remaining = clip.slice(offset);
    const headers: Record<string,string> = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream', 'Content-Length': String(remaining.size) };
    if (offset) headers['Content-Range'] = 'bytes ' + offset + '-' + (clip.size - 1) + '/' + clip.size;
    const r = await fetch(mediaRoot() + '/' + id + '/upload', { method: 'POST', redirect: 'error', headers, body: remaining, signal: AbortSignal.timeout(180000) });
    if (r.ok) return;
    // A partially received upload can return the next expected byte range.
    const range = (r.headers.get('Content-Range') || '').match(/^bytes (\d+)-(\d+)\/(\d+)$/);
    const start = range ? Number(range[1]) : 0;
    if (range && start > offset && Number(range[2]) === clip.size - 1 && Number(range[3]) === clip.size) { offset = start; continue; }
    throw mediaProblem(r.status, 'upload');
  }
  throw new HttpError(502, 'The eBay video upload was interrupted.');
}
export const videoCompatible = (format: string, codec: string | null, width: number, height: number) =>
  format === 'mp4' && codec === 'avc' && Number.isFinite(width) && Number.isFinite(height) &&
  Math.max(width,height) <= 1920 && Math.min(width,height) <= 1080 && Math.min(width,height) > 0;
async function downloadClip(db: any, path: string, transfer?: Transfer) {
  if (!pathValid(path)) throw new HttpError(400, 'Replace this clip with a silent H.264 MP4 (up to 1080p).');
  const { data, error } = transfer
    ? { data: await readParts(db, transfer), error: null }
    : await db.storage.from('condition-videos').download(path);
  if (error || !data || data.size <= 0 || data.size > (transfer?.size || 50 * 1024 * 1024))
    throw new HttpError(502, 'The condition clip could not be downloaded from storage.');
  const input = new Input({ source: new BlobSource(data), formats: [MP4] });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !videoCompatible('mp4', await track.getCodec(), await track.getCodedWidth(), await track.getCodedHeight()) || (await input.getAudioTracks()).length) {
      throw new HttpError(400, 'Replace this clip with a silent H.264 MP4 (up to 1080p).');
    }
    return data as Blob;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'The clip could not be read. Replace it with a silent H.264 MP4 (up to 1080p).');
  } finally { input.dispose(); }
}
const errorText = (err: unknown) => err instanceof HttpError ? err.message : 'The eBay media check failed; it will retry.';
const samePath = (state: VideoState, path: string) => (state.path || '') === path;
export function videoDue(state: VideoState, path: string, now: number) {
  if (!samePath(state, path)) return Boolean(path || state.attachedId);
  if (!path && !state.attachedId) return false;
  if (['live','rejected','incompatible','review'].includes(state.status || '')) return false;
  return (state.retryAt || 0) <= now;
}
// An upload is never done while holding the stock lease. Acquire it only for a
// narrow description/video revision. Re-read the current watch and linked item
// under the lease; do not change stock, photos, price, postage or return terms.
async function withLiveItem(db: any, watchId: string, auth: any, expectedItem: string, fn: (item: any, report: any, link: any) => Promise<void>) {
  const { watch, listing, owner } = await acquire(db, watchId);
  try {
    const settings = await checked(db.from('ebay_settings').select('enabled').eq('id', 1).single());
    if (!settings.enabled || watch.status !== 'Available' || !listing.enabled || listing.state !== 'live' ||
        listing.environment !== environment() || listing.item_id !== expectedItem || listing.needs_revision) return false;
    const r = await trading(auth.token, 'GetItem', '<ItemID>' + xml(expectedItem) + '</ItemID>');
    const stock = readRemote(r.Item, auth.seller);
    if (stock.sold || stock.ended || stock.available !== 1 || String(r.Item.ItemID) !== expectedItem) return false;
    await fn(r.Item, await watchReport(db, watchId), listing);
    return true;
  } finally { await release(db, watchId, owner); }
}
export function videoRevision(itemId: string, id: string) {
  if (!/^\d{8,20}$/.test(itemId) || !videoId(id)) throw new HttpError(400, 'Invalid video or listing ID.');
  return '<Item><ItemID>' + xml(itemId) + '</ItemID><VideoDetails><VideoID>' + xml(id) + '</VideoID></VideoDetails></Item>';
}
async function syncVideo(db: any, row: any, report: any, auth: any, write: (patch: any) => Promise<void>) {
  const path = String(report?.video_path || '');
  let state: VideoState = row.media_video || {};
  if (!samePath(state, path)) {
    state = { path, attachedId: state.attachedId, status: 'queued' };
    await write({ media_video: state });
  }
  const update = async (patch: Partial<VideoState>) => { state = { ...state, ...patch }; await write({ media_video: state }); };
  try {
    if (!path && state.attachedId) {
      const done = await withLiveItem(db, row.watch_id, auth, row.item_id, async (item, latest) => {
        if (latest?.video_path) throw new HttpError(409, 'The condition clip changed while syncing.');
        const current = list(item.VideoDetails?.VideoID).map(String);
        if (current.includes(state.attachedId!)) {
          if (current.length !== 1) throw new HttpError(409, 'Review the listing videos in Seller Hub.');
          await trading(auth.token, 'ReviseFixedPriceItem', '<Item><ItemID>' + xml(row.item_id) + '</ItemID></Item><DeletedField>Item.VideoDetails.VideoID</DeletedField>');
        }
      });
      if (done) await write({ media_video: {} });
      return;
    }
    if (!path) return;
    if (!auth.mediaAuthorized) { await update({ status: 'reconnect', error: 'Reconnect the eBay seller to grant video access.', retryAt: Date.now() + 120000 }); return; }
    if (!pathValid(path)) { await update({ status: 'incompatible', error: 'Replace with a silent H.264 MP4 up to 1080p.' }); return; }
    let clip: Blob | undefined;
    if (!state.id) {
      // A manually requested upgrade already specifies its own transfer.
      // New stock uses the UUID of the web copy. Never transcode the web file again.
      const key = clipKey(path);
      if (!state.transfer && key) {
        const transfer = await stagedVideo(db, key);
        if (transfer) await update({ transfer });
      }
      clip = await downloadClip(db, path, state.transfer);
      const id = await createVideo(auth.token, 'Condition video — ' + String(row.title || 'watch'), clip.size);
      await update({ id, uploadBytes: clip.size, status: 'queued', error: '' }); // Save ID before transferring bytes.
    }
    const id = state.id!;
    const remote = await getVideo(auth.token, id);
    if (remote.status === 'PENDING_UPLOAD') {
      clip ||= await downloadClip(db, path, state.transfer);
      if (state.uploadBytes && clip.size !== state.uploadBytes)
        throw new HttpError(409, 'The video size changed during upload.');
      await uploadVideo(auth.token, id, clip);
      await update({ status: 'processing', error: '', failures: 0, retryAt: Date.now() + 120000 });
      return;
    }
    // Keep the bytes until eBay confirms receipt, including after a lost response.
    if (state.transfer && ['PROCESSING', 'LIVE', 'BLOCKED', 'PROCESSING_FAILED'].includes(remote.status)) {
      await discardParts(db, state.transfer);
      await update({ transfer: undefined });
    }
    if (remote.status === 'PROCESSING') {
      await update({ status: 'processing', error: '', failures: 0, retryAt: Date.now() + 120000 });
      return;
    }
    if (remote.status === 'BLOCKED' || remote.status === 'PROCESSING_FAILED') {
      await update({ status: 'rejected', error: 'eBay rejected this video. Review it in Seller Hub or upload a new clip.' });
      return;
    }
    if (remote.status !== 'LIVE') throw new HttpError(502, 'eBay has not confirmed the video status.');
    const done = await withLiveItem(db, row.watch_id, auth, row.item_id, async (item, latest) => {
      if (latest?.video_path !== path) throw new HttpError(409, 'The condition clip changed while syncing.');
      const current = list(item.VideoDetails?.VideoID).map(String);
      if (current.length && !current.includes(id) && (current.length !== 1 || current[0] !== state.attachedId)) {
        throw new HttpError(409, 'A different video is already on eBay. Review it in Seller Hub.');
      }
      if (!current.includes(id)) {
        await trading(auth.token, 'ReviseFixedPriceItem', videoRevision(row.item_id, id));
        const confirmation = await trading(auth.token, 'GetItem', '<ItemID>' + xml(row.item_id) + '</ItemID>');
        if (!list(confirmation.Item?.VideoDetails?.VideoID).map(String).includes(id)) throw new HttpError(502, 'eBay has not confirmed the video attachment.');
      }
    });
    if (done) await update({ attachedId: id, status: 'live', error: '', failures: 0, retryAt: 0 });
  } catch (err) {
    const failures = (state.failures || 0) + 1;
    const msg = errorText(err);
    const incompatible = msg.includes('Replace this clip') || msg.includes('Replace it with');
    const review = msg.includes('Review it in Seller Hub') || msg.includes('Review the listing videos');
    const reconnect = msg.includes('Reconnect your seller');
    await update({ status: incompatible ? 'incompatible' : review || failures >= 5 && !reconnect ? 'review' : reconnect ? 'reconnect' : 'retry',
      error: msg, failures, retryAt: Date.now() + (reconnect ? 2 : Math.min(60, 2 ** failures)) * 60000 });
  }
}
export async function runMediaSync(db: any) {
  if (process.env.CONTEXT === 'production' && environment() === 'production' && new Date().getUTCMinutes() < 3) await expireParts(db, Date.now());
  const settings = await checked(db.from('ebay_settings').select('enabled').eq('id', 1).single());
  if (!settings.enabled) return;
  const rows = await checked(db.from('ebay_listings').select('watch_id,item_id,title,media_report_hash,media_report_retry,media_video,media_lock_until')
    .eq('environment', environment()).eq('enabled', true).eq('state', 'live').not('item_id', 'is', null).eq('needs_revision', false).limit(1000));
  if (!rows.length) return;
  const ids = rows.map((r: any) => r.watch_id);
  const watches = await checked(db.from('watches').select('id,status').in('id', ids).eq('status', 'Available'));
  const available = new Set(watches.map((w: any) => w.id));
  const reports = await checked(db.from('watch_condition_reports').select('watch_id,details,video_path').in('watch_id', ids));
  const byWatch = new Map<string, any>(reports.map((r: any) => [r.watch_id,r]));
  const now = Date.now();
  const pending = rows.filter((r: any) => {
    if (!available.has(r.watch_id) || Date.parse(r.media_lock_until || '') > now) return false;
    const report = byWatch.get(r.watch_id);
    const needReport = reportHash(reportBlock(report?.details)) !== r.media_report_hash &&
      (!r.media_report_retry || Date.parse(r.media_report_retry) <= now);
    return needReport || videoDue(r.media_video || {}, report?.video_path || '', now);
  }).slice(0, 4);
  if (!pending.length) return;
  const auth = await accessToken(db);
  for (const row of pending) {
    const lock = randomUUID();
    const claimed = await checked(db.from('ebay_listings').update({ media_lock_token: lock, media_lock_until: new Date(Date.now() + 16 * 60000).toISOString() })
      .eq('watch_id', row.watch_id).eq('item_id', row.item_id).eq('state', 'live')
      .or('media_lock_until.is.null,media_lock_until.lt.' + new Date().toISOString()).select('*'));
    if (!claimed.length) continue;
    const current = claimed[0];
    const write = async (patch: any) => {
      const saved = await checked(db.from('ebay_listings').update(patch).eq('watch_id', row.watch_id).eq('media_lock_token', lock).select('watch_id'));
      if (!saved.length) throw new Error('Media worker lease changed.');
    };
    try {
      const report = await watchReport(db, row.watch_id);
      const block = reportBlock(report?.details), digest = reportHash(block);
      if (digest !== current.media_report_hash && (!current.media_report_retry || Date.parse(current.media_report_retry) <= now)) {
        try {
          await withLiveItem(db, row.watch_id, auth, row.item_id, async (item, latest, link) => {
            const newBlock = reportBlock(latest?.details), newDigest = reportHash(newBlock);
            if (newDigest === link.media_report_hash) return;
            const existing = String(item.Description || '');
            if (!existing.trim()) throw new HttpError(502, 'eBay did not return the original description; report update postponed.');
            const merged = mergeReport(existing, newBlock);
            if (merged !== existing) await trading(auth.token, 'ReviseFixedPriceItem', '<Item><ItemID>' + xml(row.item_id) + '</ItemID><Description>' + xml(merged) + '</Description></Item>');
            await write({ media_report_hash: newDigest, media_report_error: '', media_report_retry: null });
          });
        } catch (error) {
          await write({ media_report_error: error instanceof HttpError ? error.message : 'Condition report could not be updated safely. Review eBay description.', media_report_retry: new Date(Date.now() + 30 * 60000).toISOString() });
        }
      }
      if (videoDue(current.media_video || {}, report?.video_path || '', now)) await syncVideo(db, current, report, auth, write);
    } finally { await write({ media_lock_token: null, media_lock_until: null }); }
  }
}
