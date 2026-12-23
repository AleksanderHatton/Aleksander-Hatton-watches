import { createHash, randomBytes } from 'node:crypto';
import {
  dimensions,
  fittings,
  statuses,
  timings,
  videoBucket,
  type ConditionDetails,
} from '../../src/shared/condition';
import { REPORT_FIELDS } from './_catalogue';
import { isWithdrawnSale } from './lib/withdrawn';
import {
  checkRateLimit,
  clampText,
  fromWatch,
  HttpError,
  isHoneypotTripped,
  isValidEmail,
  json,
  requireBody,
  toWatch,
} from './_shared';

const idFormat = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const sessionSeconds = 3600;
const hash = (ticket: string) => createHash('sha256').update(ticket).digest('hex');

export function parseDetails(raw: unknown): ConditionDetails {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'Invalid report.');
  const source = raw as Record<string, unknown>;
  const result: ConditionDetails = {};
  for (const [key, label] of [...dimensions, ...timings, ['positions', 'Test positions'] as const]) {
    const value = String(source[key] ?? '').trim();
    if (!value) continue;
    const n = Number(value);
    const min = key === 'rate' ? -9999 : key === 'beatError' ? 0 : 0.01;
    const max = key === 'positions' ? 6 : key === 'amplitude' ? 360 : 9999;
    if (
      !/^[+-]?\d{1,4}(\.\d{1,2})?$/.test(value) ||
      n < min ||
      n > max ||
      (key === 'positions' && !Number.isInteger(n))
    )
      throw new HttpError(400, 'Check ' + label.toLowerCase() + '.');
    result[key] = String(n);
  }
  for (const [key] of fittings) {
    if (source[key]) result[key] = clampText(source[key], key === 'scope' ? 300 : 100);
  }
  for (const key of ['summary', 'observations'] as const) {
    if (source[key]) result[key] = clampText(source[key], 700);
  }
  if (source.inspectionDate) {
    const iso = String(source.inspectionDate);
    const d = new Date(iso + 'T00:00:00Z');
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(iso) ||
      !Number.isFinite(d.getTime()) ||
      d.toISOString().slice(0, 10) !== iso ||
      iso > new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/London' })
    )
      throw new HttpError(400, 'Enter a valid inspection date.');
    result.inspectionDate = iso;
  }
  if (source.inspectionStatus) {
    const status = statuses.find((s) => s === source.inspectionStatus);
    if (!status || !result.inspectionDate || !result.inspectedAt)
      throw new HttpError(400, 'Add the inspection date and location before setting a status.');
    result.inspectionStatus = status;
  }
  return result;
}
export async function removeClip(db: any, path?: string) {
  if (!path) return;
  try {
    const { error } = await db.storage.from(videoBucket).remove([path]);
    if (error) console.warn('A detached condition clip needs removal.');
  } catch {
    console.warn('Could not clean up a detached condition clip.');
  }
}
export async function saveStock(db: any, body: any, id: string | null) {
  const stock = fromWatch(body);
  const details = body.report === undefined ? null : parseDetails(body.report);
  const path = body.videoPath || null;
  if (path !== null) {
    if (typeof path !== 'string' || !/^clips\/[a-f0-9-]{36}\.(mp4|mov|webm)$/.test(path) || !details)
      throw new HttpError(400, 'Invalid video. Choose the file again.');
    const exists = await db.storage.from(videoBucket).exists(path);
    if (!exists.data || exists.error)
      throw new HttpError(400, 'The video upload could not be verified. Please retry.');
  }
  const res = await db.rpc('save_watch_with_report', {
    p_id: id,
    p_stock: stock,
    p_details: details,
    p_video: path,
  });
  if (!res.error) await removeClip(db, res.data?.removed_video);
  return res;
}
export function fullWatch(row: any, dealer = false) {
  const r = row.watch_condition_reports;
  return {
    ...toWatch(row),
    report: { ...(r?.details || {}) },
    ...(dealer ? { videoPath: r?.video_path || '' } : {}),
  };
}
export async function conditionRoute(event: any, db: any, id: string, admin: boolean) {
  if (!idFormat.test(id) || (!admin && (await isWithdrawnSale(db, id))))
    return json(404, { error: 'Watch not found.' });
  if (event.httpMethod === 'POST') {
    checkRateLimit(event, 'condition-request', 8);
    const body = requireBody(event);
    if (
      isHoneypotTripped(body) ||
      typeof body.email !== 'string' ||
      !isValidEmail(body.email) ||
      /[<>,;:"\\\x00-\x1f]/.test(body.email)
    )
      return json(400, { error: 'Enter a valid email address.' });
    const ticket = randomBytes(32).toString('hex');
    const { error } = await db.from('condition_report_requests').insert({
      watch_id: id,
      email: body.email.trim().toLowerCase(),
      ticket_hash: hash(ticket),
    });
    if (error?.code === '23503') return json(404, { error: 'Watch not found.' });
    if (error) throw new HttpError(503, 'We could not open this report. Please try again shortly.');
    const secure = process.env.NETLIFY_DEV === 'true' ? '' : '; Secure';
    const response = json(201, { ok: true });
    return {
      ...response,
      headers: {
        ...response.headers,
        'Set-Cookie':
          'ahw_report=' +
          ticket +
          '; Max-Age=' +
          sessionSeconds +
          '; Path=/api/condition/' +
          id +
          '; HttpOnly; SameSite=Lax' +
          secure,
      },
    };
  }
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed.' });
  if (!admin) {
    const token = (event.headers?.cookie || event.headers?.Cookie || '').match(
      /(?:^|;\s*)ahw_report=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
    const locked = () => json(401, { error: 'Enter your email to open this report.' });
    if (!token) return locked();
    const access = await db
      .from('condition_report_requests')
      .select('id')
      .eq('watch_id', id)
      .eq('ticket_hash', hash(token))
      .gt('created_at', new Date(Date.now() - sessionSeconds * 1000).toISOString())
      .maybeSingle();
    if (access.error) throw new HttpError(503, 'Unable to check report access. Please retry.');
    if (!access.data) return locked();
  }
  const { data, error } = await db.from('watches').select(REPORT_FIELDS).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return json(404, { error: 'Watch not found.' });
  const path = data.watch_condition_reports?.video_path;
  let videoUrl: string | null = null;
  if (path) {
    const signed = await db.storage.from(videoBucket).createSignedUrl(path, 1800);
    if (!signed.error) videoUrl = signed.data?.signedUrl || null;
  }
  return json(200, { watch: fullWatch(data), videoUrl });
}
