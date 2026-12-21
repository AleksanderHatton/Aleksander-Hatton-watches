import type { Watch } from '../types';

type Name = Pick<Watch, 'brand' | 'model' | 'reference'>;
type Listing = Name &
  Pick<
    Watch,
    'year' | 'status' | 'condition' | 'caseSize' | 'dialColour' | 'movement' | 'box' | 'papers' | 'price'
  >;

const clean = (value?: string) => (value || '').replace(/\s+/g, ' ').trim();
export function known(value?: string) {
  const s = clean(value);
  return /^(?:unknown|unsure|not (?:known|confirmed|available|specified)|n\/?a|tbc|[-?]+)$/i.test(s) ? '' : s;
}

export const money = (n: number) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);

export const caseSizeLabel = (value?: string) => {
  const size = known(value);
  return /^\d+(?:\.\d+)?(?:\s*mm)?$/i.test(size) ? size.replace(/\s*mm$/i, '') + ' mm' : size;
};

// Keep punctuation in the public reference. Only derive a second spelling for
// searches such as "L46352" where the manufacturer uses "L4.635.2".
export function compactReference(value?: string) {
  const ref = known(value);
  if (!/^[\da-z][\da-z.\s/-]*$/i.test(ref) || !/\d/.test(ref)) return '';
  const short = ref.replace(/[.\s/-]/g, '');
  return short !== ref && short.length >= 4 ? short : '';
}

export function identity(w: Name) {
  const brand = clean(w.brand);
  const model = clean(w.model);
  const ref = known(w.reference);
  const label = model.toLowerCase().startsWith(brand.toLowerCase() + ' ')
    ? model
    : [brand, model].filter(Boolean).join(' ');
  if (!ref) return label;
  const escaped = ref.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp('(?:^|[^a-z0-9])(' + escaped + ')(?=$|[^a-z0-9])', 'i');
  // A reference like 781 must not be lost just because the model contains 7810.
  return match.test(label)
    ? label.replace(match, (s, value) => s.slice(0, -value.length) + ref)
    : [label, ref].filter(Boolean).join(' ');
}

function withYear(w: Listing) {
  const label = identity(w);
  const year = known(w.year);
  return year && !label.includes(year) ? label + ' (' + year + ')' : label;
}

// Use the same copy in the dealer preview, the server HTML and the browser.
// Add whole facts, never a truncated slice of a free-text condition report.
export function listingCopy(w: Listing) {
  const name = withYear(w);
  const sold = w.status === 'Sold';
  const reserved = w.status === 'Reserved';
  const state = sold ? 'Sold' : reserved ? 'Reserved' : 'Pre-Owned';
  const title = name + ' | ' + state + ' | Aleksander Hatton';
  const price = w.price > 0 ? ' for ' + money(w.price) : '';
  let description = sold
    ? name + ' has sold.'
    : reserved
      ? name + ' is reserved.'
      : 'Pre-owned ' + name + price + '.';
  const facts = [
    caseSizeLabel(w.caseSize),
    known(w.movement),
    known(w.dialColour) && known(w.dialColour).replace(/\s+dial$/i, '') + ' dial',
  ];
  const condition = known(w.condition);
  const parts = [
    facts.filter(Boolean).join(' · '),
    condition &&
      (/^(fair|good|very good|great|excellent|mint|like new)$/i.test(condition)
        ? condition + ' condition'
        : condition),
    w.box === 'Yes' && w.papers === 'Yes' ? 'Box and papers included' : '',
    sold || reserved
      ? 'See photos of this watch and browse current stock'
      : 'View photos and condition notes',
  ];
  for (const part of parts) {
    if (part && description.length + part.length + 2 <= 160)
      description += ' ' + part + (/[.!?]$/.test(part) ? '' : '.');
  }
  return { title, description };
}

export function feedTitle(w: Listing) {
  const parts = [withYear(w), caseSizeLabel(w.caseSize), known(w.movement), 'Pre-Owned'];
  let result = parts[0];
  for (const part of parts.slice(1)) {
    if (part && result.length + part.length + 3 <= 150) result += ' – ' + part;
  }
  if (result.length <= 150) return result;
  // An unusually long dealer-entered model must not push the reference off the end.
  const ref = known(w.reference);
  const prefix = clean(w.brand + ' ' + w.model)
    .slice(0, Math.max(0, 149 - ref.length))
    .trim();
  return [prefix, ref].filter(Boolean).join(' ').slice(0, 150);
}
