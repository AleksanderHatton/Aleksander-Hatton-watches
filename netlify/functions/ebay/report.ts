import { createHash } from 'node:crypto';
import { dimensions, fittings, timings, reportDate } from '../../../src/shared/condition';

const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const heading = 'Condition report — Aleksander Hatton Watches';
// Descriptions are actual recorded observations, not a gallery image or a
// download link. Do not publish website URLs, email addresses or contact info.
const clean = (value: unknown) => typeof value === 'string'
  ? value.trim().replace(/(?:https?:\/\/|www\.)[^\s<]+/gi, '').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '').trim()
  : '';
export function reportBlock(details: any): string {
  if (!details || typeof details !== 'object') return '';
  const rows: string[] = [];
  const row = (label: string, value: unknown, unit = '') => {
    const v = clean(value);
    if (v) rows.push('<p><strong>' + escape(label) + ':</strong> ' + escape(v + (unit ? ' ' + unit : '')).replace(/\r?\n/g, '<br>') + '</p>');
  };
  row('Condition summary', details.summary);
  row('Additional observations', details.observations);
  for (const [key, label, unit] of dimensions) row(label, details[key], unit);
  for (const [key, label] of fittings) row(label, details[key]);
  for (const [key, label, unit] of timings) row(label, details[key], unit);
  row('Test positions', details.positions);
  if (typeof details.inspectionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(details.inspectionDate) && Number.isFinite(Date.parse(details.inspectionDate))) row('Inspection date', reportDate(details.inspectionDate));
  row('Inspection status', details.inspectionStatus);
  if (!rows.length) return '';
  if (timings.some(([key]) => clean(details[key]))) rows.push('<p>Timing readings reflect the recorded test conditions; daily wear may give different results.</p>');
  return '<div id="ahw-condition-report"><h2>' + heading + '</h2>' + rows.join('') + '</div>';
}
export const reportHash = (block: string) => block ? createHash('sha256').update(block).digest('hex') : '';
export async function watchReport(db: any, id: string) {
  const { data, error } = await db.from('watch_condition_reports').select('details,video_path').eq('watch_id', id).maybeSingle();
  if (error) {
    if (['42P01', 'PGRST205'].includes(error.code)) return null;
    throw error;
  }
  return data;
}
// Only replace our own uniquely marked section; preserve the seller's other
// description. If eBay stripped our marker, require a review rather than
// accidentally inserting a second or contradictory condition report.
export function mergeReport(description: string, block: string) {
  const managed = /<div\b[^>]*\bid\s*=\s*["']ahw-condition-report["'][^>]*>[\s\S]*?<\/div>/i;
  if (managed.test(description)) return description.replace(managed, () => block);
  if (description.includes(heading)) throw new Error('Existing condition report marker could not be identified. Review the eBay description.');
  return description + block;
}
