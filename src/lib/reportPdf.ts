import {
  PDFDocument,
  PageSizes,
  StandardFonts,
  rgb,
  degrees,
  LineCapStyle,
  type PDFPage,
  type PDFFont,
  type PDFImage,
} from 'pdf-lib';
import QRCode from 'qrcode';
import type { Watch } from '../types';
import { images, identity } from '../shared/catalogue';
import {
  conditionText,
  reportDate,
  reportRef,
  reportUrl,
  scope,
  timings,
  timingLabel,
  timingNote,
} from '../shared/condition';
import { CONTACT_EMAIL, CONTACT_PHONE_DISPLAY } from './contact';

// Render the existing vector brand assets and resize the actual catalogue photos
// locally. No third-party document or QR service receives watch or buyer data.
async function asset(doc: PDFDocument, src: string, logo = false): Promise<PDFImage | null> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  let timer: number;
  try {
    await Promise.race([
      img.decode(),
      new Promise((_, reject) => {
        timer = window.setTimeout(reject, 9500);
      }),
    ]);
    const factor = Math.min(1, (logo ? 1550 : 880) / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * factor));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * factor));
    const ctx = canvas.getContext('2d')!;
    if (!logo) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return logo
      ? await doc.embedPng(canvas.toDataURL())
      : await doc.embedJpg(canvas.toDataURL('image/jpeg', 0.91));
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer!);
  }
}

const tint = (r: number, g: number, b: number) => rgb(r / 255, g / 255, b / 255);
const ink = tint(36, 38, 36),
  brass = tint(145, 101, 44),
  quiet = tint(90, 93, 88),
  line = tint(210, 207, 197);
const white = tint(252, 250, 246),
  wash = tint(242, 239, 232);
const [W, H] = PageSizes.A4,
  L = 44,
  R = W - L,
  span = R - L;
const clean = (s: string) =>
  s
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[−‐‑]/g, '-')
    .replace(/[^\u0020-\u007e\u00a0-\u00ff‘’“”–—…•€]/gu, '?');

export async function createReport(w: Watch) {
  const doc = await PDFDocument.create();
  const r = w.report || {},
    ref = reportRef(w);
  doc.setTitle('Condition report | ' + identity(w) + ' | ' + ref);
  doc.setAuthor('Aleksander Hatton Watches');
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const selected = images(w).slice(0, 3);
  const [logo, mark, qr, ...pictures] = await Promise.all([
    asset(doc, '/brand/ahw.svg', true),
    asset(doc, '/brand/watch.svg', true),
    QRCode.toDataURL('https://ahwatches.com' + reportUrl(w), {
      width: 410,
      margin: 3,
      errorCorrectionLevel: 'M',
      color: { dark: '#242624' },
    }).then((uri) => doc.embedPng(uri)),
    ...selected.map((src) => asset(doc, src)),
  ]);
  const photos = pictures.filter((p): p is PDFImage => Boolean(p));
  let page: PDFPage;
  function text(
    value: string,
    x: number,
    y: number,
    size = 10,
    font = sans,
    color = ink,
    align: 'left' | 'right' | 'centre' = 'left',
    max = span,
  ) {
    let s = clean(value);
    if (font.widthOfTextAtSize(s, size) > max) {
      size = Math.max(Math.min(size, 8), (size * max) / font.widthOfTextAtSize(s, size));
      if (font.widthOfTextAtSize(s, size) > max) {
        s = s.slice(0, Math.ceil((max / size) * 5));
        while (s.length && font.widthOfTextAtSize(s + '…', size) > max) s = s.slice(0, -1);
        s += '…';
      }
    }
    const width = font.widthOfTextAtSize(s, size);
    page.drawText(s, {
      x: x - (align === 'right' ? width : align === 'centre' ? width / 2 : 0),
      y: H - y,
      size,
      font,
      color,
    });
  }
  function rule(y: number, x = L, end = R, color = line) {
    page.drawLine({ start: { x, y: H - y }, end: { x: end, y: H - y }, thickness: 0.6, color });
  }
  function box(x: number, y: number, width: number, height: number, color = wash) {
    page.drawRectangle({ x, y: H - y - height, width, height, color });
  }
  function image(img: PDFImage, x: number, top: number, width: number, height: number) {
    const scaled = img.scaleToFit(width, height);
    page.drawImage(img, {
      x: x + (width - scaled.width) / 2,
      y: H - top - height + (height - scaled.height) / 2,
      ...scaled,
    });
  }
  function start(n: number) {
    page = doc.addPage(PageSizes.A4);
    box(0, 0, W, H, white);
    if (logo) image(logo, W / 2 - 103, 33, 206, 24);
    else text('Aleksander Hatton Watches', W / 2, 52, 16, bold, brass, 'centre');
    text('AHWATCHES.COM', L, 806, 8, bold, brass);
    text(CONTACT_EMAIL + '    /    ' + CONTACT_PHONE_DISPLAY, W / 2, 806, 8.8, sans, quiet, 'centre');
    text('0' + n + '   /   02', R, 806, 8.5, bold, quiet, 'right');
    rule(784);
  }
  function heading(title: string, top: number) {
    text(title, L, top, 20, serif);
    rule(top + 11, L, R, ink);
  }
  function table(title: string, rows: string[][], x: number, end: number, top: number, step: number) {
    text(title, x, top, 10.5, bold);
    rule(top + 9, x, end);
    rows.forEach(([key, val], i) => {
      const y = top + 28 + i * step;
      text(key, x, y, 9.7, sans, quiet);
      text(
        val || '—',
        end,
        y,
        10,
        sans,
        key === 'Status' && val === 'Approved' ? brass : ink,
        'right',
        end - x - sans.widthOfTextAtSize(key, 9.7) - 10,
      );
    });
  }
  function wrapped(s: string, font: PDFFont, size: number, width: number) {
    const lines: string[] = [];
    let current = '';
    for (let word of clean(s.slice(0, 5000)).split(' ')) {
      if (current && font.widthOfTextAtSize(current + ' ' + word, size) > width) {
        lines.push(current);
        current = '';
      }
      while (font.widthOfTextAtSize(word, size) > width) {
        let cut = Math.min(word.length - 1, Math.floor(width / (size * 0.35)));
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > width) cut--;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      current += (current ? ' ' : '') + word;
    }
    if (current) lines.push(current);
    return lines;
  }
  function para(s: string, x: number, y: number, width: number, height: number) {
    let size = 10.6,
      rows = wrapped(s, sans, size, width);
    while (rows.length * size * 1.37 > height && size > 8.6) {
      size -= 0.25;
      rows = wrapped(s, sans, size, width);
    }
    const max = Math.max(1, Math.floor(height / (size * 1.37)));
    rows.slice(0, max).forEach((str, i) => {
      let v = str;
      if (i === max - 1 && rows.length > max) v = str.slice(0, -26).trimEnd() + '… See full details online.';
      text(v, x, y + i * size * 1.37, size, sans, ink, 'left', width);
    });
  }
  function seal(cx: number, cy: number) {
    for (const radius of [38, 29])
      page.drawCircle({ x: cx, y: H - cy, size: radius, borderColor: brass, borderWidth: 0.75 });
    function arc(str: string, base: number, delta: number) {
      [...str].forEach((ch, i) => {
        const a = base + (i - (str.length - 1) / 2) * delta,
          rad = (a * Math.PI) / 180;
        const radius = delta > 0 ? 31.5 : 35;
        const offset = (bold.widthOfTextAtSize(ch, 5.6) / 2) * (delta > 0 ? 1 : -1);
        page.drawText(ch, {
          x: cx + radius * Math.sin(rad) - offset * Math.cos(rad),
          y: H - cy + radius * Math.cos(rad) + offset * Math.sin(rad),
          size: 5.6,
          font: bold,
          color: brass,
          rotate: degrees((delta > 0 ? 0 : 180) - a),
        });
      });
    }
    arc('ALEKSANDER HATTON', 0, 8.6);
    arc(r.inspectionStatus === 'Approved' ? 'APPROVED' : 'WATCHES', 180, -10);
    if (mark) image(mark, cx - 22, cy - 22, 44, 44);
    for (const x of [cx - 33.5, cx + 33.5]) page.drawCircle({ x, y: H - cy, size: 1.2, color: brass });
    // Original flowing AHW house flourish. It never asserts an inspection result.
    const strokes = [
      'M2 48 C24 36 69 -6 64 3 C57 14 18 58 27 51 C41 40 69 27 61 35 C58 40 53 44 57 43 C68 41 76 27 72 34 C69 41 68 45 81 36 C89 31 92 28 86 36 C81 46 76 50 71 48 C66 46 93 26 121 10 C135 2 124 14 101 38 C87 53 99 39 112 32 C127 24 96 60 108 52 C121 43 134 27 134 32 C133 37 128 45 140 37 C145 34 151 27 148 34 C139 50 156 34 163 32 C176 27 180 30 191 24',
      'M40 61 C47 54 110 27 164 19 C174 18 168 20 164 21',
      'M92 57 C109 42 130 23 151 8',
    ];
    strokes.forEach((d, i) =>
      page.drawSvgPath(d, {
        x: cx - 147,
        y: H - cy + 30,
        scale: 0.9,
        borderColor: ink,
        borderLineCap: LineCapStyle.Round,
        borderWidth: [1.28, 0.78, 0.87][i],
      }),
    );
  }

  start(1);
  text('Watch report', W / 2, 106, 31, serif, ink, 'centre');
  text(
    [identity(w), w.year].filter(Boolean).join('   /   ').toUpperCase(),
    W / 2,
    132,
    10.7,
    bold,
    quiet,
    'centre',
    span - 12,
  );
  rule(151, W / 2 - 30, W / 2 + 30, brass);
  heading('Overview', 186);
  table(
    'Report details',
    [
      ['AHW reference', ref],
      ['Inspection date', reportDate(r.inspectionDate) || 'Not recorded'],
      ['Inspected at', r.inspectedAt || 'Not recorded'],
      ['Status', r.inspectionStatus || 'Listing record'],
      ['Serial number', '•••••••'],
    ],
    L,
    273,
    221,
    22,
  );
  seal(207, 412);
  text('Aleksander Hatton Watches', L, 477, 10, bold);
  text('Independent watch dealer', L, 492, 9.3, sans, quiet);
  table(
    'Watch details',
    [
      ['Brand', w.brand],
      ['Model', w.model],
      ['Reference', w.reference],
      ['Year', w.year],
      ['Case material', w.material],
      ['Strap / bracelet', r.strapMaterial],
      ['Movement', w.movement],
      ['Case size', w.caseSize],
      ['Max wrist size', r.maxWrist && r.maxWrist + ' mm'],
      ['Pressure test', r.pressureTest || 'Not recorded'],
      ['Warranty', w.warrantyNotes ? 'See page 2' : 'Not specified'],
      ['Condition', w.condition],
      ['Scope', scope(w)],
    ],
    302,
    R,
    221,
    20.2,
  );
  heading('Photographs', 540);
  const count = Math.min(photos.length, 3),
    gap = 9,
    cell = (span - 2 * gap) / 3;
  if (count) {
    const left = L + (span - (count * cell + (count - 1) * gap)) / 2;
    photos.forEach((photo, i) => {
      const x = left + i * (cell + gap);
      box(x, 570, cell, cell, rgb(1, 1, 1));
      image(photo, x, 570, cell, cell);
    });
  } else {
    box(L, 570, span, cell);
    text('See the listing for current photographs.', W / 2, 652, 11, sans, quiet, 'centre');
  }
  text('A dash indicates a detail that has not been recorded.', L, 757, 8.8, sans, quiet);

  start(2);
  heading('Condition', 106);
  text(ref, R, 105, 9, bold, brass, 'right');
  text('Overall grade', L, 144, 10, bold);
  text(w.condition || 'Not graded', 170, 144, 11, bold, brass, 'left', R - 170);
  text('Condition notes', L, 170, 10, bold);
  para(conditionText(w), 170, 170, R - 170, 108);
  heading('Timekeeping', 300);
  box(L, 329, span - 111, 75);
  timings.forEach(([key, label, unit], i) => {
    const x = L + 14 + (i * (span - 111)) / 3;
    text(label.toUpperCase(), x, 351, 8.2, bold, quiet);
    const val = timingLabel(key, r[key]);
    text(val, x, 385, 22, sans, ink, 'left', 81);
    if (r[key]) text(unit, x + Math.min(sans.widthOfTextAtSize(val, 22), 81) + 4, 385, 10, sans, quiet);
  });
  if (qr) image(qr, R - 89, 323, 86, 86);
  text(w.hasVideo ? 'Scan for video' : 'Scan for report', R - 46, 422, 8.6, sans, ink, 'centre');
  text(timingNote(r), L, 424, 8.5, sans, quiet, 'left', span - 105);
  heading('Observations and history', 468);
  const facts = [
    r.thickness && 'Thickness ' + r.thickness + ' mm',
    r.lugToLug && 'Lug to lug ' + r.lugToLug + ' mm',
    r.lugWidth && 'Lug width ' + r.lugWidth + ' mm',
    r.weight && 'Weight ' + r.weight + ' g',
    w.dialColour && w.dialColour + ' dial',
    r.crystal && r.crystal + ' crystal',
    r.clasp,
    r.calibre,
  ]
    .filter(Boolean)
    .join('  /  ');
  const sections = [
    ['Observations', r.observations || 'No additional observations recorded.'],
    ['Further details', facts],
    ['Included', scope(w) + (r.scope ? '. ' + r.scope : '')],
    ['Service history', w.serviceNotes || 'No service history recorded for this listing.'],
    ['Warranty', w.warrantyNotes || 'No additional warranty specified in the listing.'],
  ].filter(([, s]) => s);
  const lengths = sections.map(([, s]) => wrapped(s, sans, 9.5, R - 170).length);
  let y = 506,
    remaining = 242;
  const allowance = lengths.map(() => 1);
  for (let i = 0; i < 20; i++) {
    const j = lengths.map((n, k) => n / allowance[k]).reduce((best, n, k, a) => (n > a[best] ? k : best), 0);
    if (
      lengths[j] <= allowance[j] ||
      (allowance.reduce((a, b) => a + b, 0) + 1) * 12 + sections.length * 10 > remaining
    )
      break;
    allowance[j]++;
  }
  const scale = Math.min(15, (remaining - 10 * sections.length) / allowance.reduce((a, b) => a + b, 0));
  const pad = Math.min(22, (remaining - scale * allowance.reduce((a, b) => a + b, 0)) / sections.length);
  sections.forEach(([title, value], i) => {
    text(title, L, y, 10, bold);
    para(value, 170, y, R - 170, allowance[i] * scale);
    y += allowance[i] * scale + pad;
    if (i < sections.length - 1) rule(y - 14);
  });
  text(
    'This report reflects the listing at the time of download. Full details and terms are available at ahwatches.com.',
    L,
    766,
    8.7,
    sans,
    quiet,
  );
  return new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
}
