import type { Watch } from '../types';
import { watchUrl } from './catalogue';
import { caseSizeLabel } from './watch-search';

export const videoBucket = 'condition-videos';
// The editor can read a larger original locally. Only the approved copy goes to Storage.
export const sourceClipLimit = 350 * 1024 * 1024;
export const storedClipLimit = 50 * 1024 * 1024;
export const videoTypes = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' } as const;
export function needsCompression(file: Pick<File, 'size' | 'type'>) {
  if (!Object.hasOwn(videoTypes, file.type)) throw new Error('Choose an MP4, WebM or MOV video.');
  if (!file.size || file.size > sourceClipLimit) throw new Error('Choose a video up to 350 MB.');
  return file.size > storedClipLimit;
}
export const statuses = ['Inspected', 'Approved', 'Further checks required'] as const;
export const dimensions = [
  ['maxWrist', 'Max wrist size', 'mm'],
  ['thickness', 'Case thickness', 'mm'],
  ['lugToLug', 'Lug to lug', 'mm'],
  ['lugWidth', 'Lug width', 'mm'],
  ['weight', 'Weight', 'g'],
] as const;
export const fittings = [
  ['strapMaterial', 'Strap / bracelet material'],
  ['clasp', 'Clasp'],
  ['crystal', 'Crystal'],
  ['calibre', 'Calibre'],
  ['pressureTest', 'Pressure test'],
  ['scope', 'Accessories and spare links'],
  ['inspectedAt', 'Inspected at'],
] as const;
export const timings = [
  ['rate', 'Rate', 's/day'],
  ['beatError', 'Beat error', 'ms'],
  ['amplitude', 'Amplitude', '°'],
] as const;

type DetailKey =
  | (typeof dimensions)[number][0]
  | (typeof fittings)[number][0]
  | (typeof timings)[number][0]
  | 'inspectionDate'
  | 'inspectionStatus'
  | 'positions'
  | 'summary'
  | 'observations';
export type ConditionDetails = Partial<Record<DetailKey, string>>;
export type ReportData = { watch: Watch; videoUrl: string | null };
export const publicKeys = [
  ...dimensions.map(([k]) => k),
  ...fittings.map(([k]) => k),
  'inspectionDate',
  'inspectionStatus',
] as const;
export const reportUrl = (w: Pick<Watch, 'id'>) => watchUrl(w) + '/condition';
export const reportRef = (w: Watch) => w.stockNumber || 'AHW-' + w.id.slice(0, 8).toUpperCase();
export const reportDate = (date?: string) =>
  date
    ? new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '';
export const included = (v: string) => (v === 'Yes' ? 'Included' : v === 'No' ? 'Not included' : 'Unknown');
export function scope(w: Watch) {
  if (w.box === 'Yes' && w.papers === 'Yes') return 'Box and papers';
  if (w.box === 'No' && w.papers === 'No') return 'Watch only';
  if (w.box === 'Yes' && w.papers === 'No') return 'Box, no papers';
  if (w.box === 'No' && w.papers === 'Yes') return 'Papers, no box';
  return 'Box ' + w.box.toLowerCase() + ' / papers ' + w.papers.toLowerCase();
}
export function conditionText(w: Watch) {
  const section = w.description?.match(/(?:^|\n)\s*[•*-]?\s*condition\s*:\s*([\s\S]+?)(?=\n\s*•|$)/i);
  return (
    w.report?.summary || section?.[1]?.trim() || w.description || 'No additional condition notes recorded.'
  );
}
export function fitRows(w: Watch) {
  return [
    ['Case size', caseSizeLabel(w.caseSize)],
    ...dimensions.map(([key, label, unit]) => [label, w.report?.[key] ? w.report[key] + ' ' + unit : '']),
  ].filter(([, v]) => v);
}
export function timingLabel(key: (typeof timings)[number][0], value?: string) {
  return value ? (key === 'rate' && Number(value) > 0 ? '+' : '') + value : '—';
}
export function timingNote(r: ConditionDetails) {
  if (!timings.some(([k]) => r[k])) return 'No timing readings recorded for this watch.';
  return (
    (r.positions
      ? 'Measured in ' + r.positions + (r.positions === '1' ? ' position. ' : ' positions. ')
      : '') + 'Readings reflect the test conditions. Daily wear can give different results.'
  );
}
