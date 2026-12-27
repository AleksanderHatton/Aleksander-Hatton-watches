import { reviewsEnabled } from './lib/checkout-return';
import { buyingBrands } from '../../src/shared/content';
import { compactReference, known } from '../../src/shared/watch-search';
import { getServiceSupabase, toWatch } from './_shared';
import { publicPhotos } from './lib/photos';
import { isWithdrawnSale, publicStockFilter } from './lib/withdrawn';
import {
  brandUrl,
  budgets,
  DEFAULT_ORIGIN,
  PAGE_SIZE,
  routeFor,
  slug,
  staticPaths,
  type PageData,
} from '../../src/shared/catalogue';
export const PUBLIC_FIELDS =
  'id,brand,model,reference,year,condition,box,papers,price,image,images,status,description,created_at,updated_at,sold_at,movement,case_size,dial_colour,material,service_notes,warranty_notes,mpn,gtin';
// Only for server queries. toWatch strips all private keys before serialization.
export const REPORT_FIELDS = `${PUBLIC_FIELDS},watch_condition_reports(details,video_path),watch_stock_numbers(stock_number)` as const;
export function origin() {
  return (process.env.SITE_URL || DEFAULT_ORIGIN).replace(/\/+$/, '');
}
export const robotsHeader = () =>
  process.env.CONTEXT && process.env.CONTEXT !== 'production' ? 'noindex, nofollow' : undefined;
export async function allWatches(db = getServiceSupabase(), fields = PUBLIC_FIELDS, includeWithdrawn = false) {
  const rows: any[] = [];
  // Ordered by UUID. A repeated range must not keep the function running,
  // and a partial catalogue must never be published as a complete feed.
  const pageSize = 1000;
  const maxPages = 100;
  for (let page = 0; page < maxPages; page++) {
    const offset = page * pageSize;
    const stock = db.from('watches').select(fields);
    const query = includeWithdrawn ? stock : stock.or(publicStockFilter);
    const { data, error } = await query.order('id').range(offset, offset + pageSize - 1);
    if (error) throw error;
    if (!data?.length) return rows;
    if (offset && (!('id' in data[0]) || String(data[0].id) <= rows[rows.length - 1].id))
      throw new Error('Catalogue pagination did not advance.');
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
  throw new Error('Catalogue exceeded the full export page limit.');
}
export async function loadPage(input: string, db = getServiceSupabase()): Promise<PageData> {
  const route = routeFor(input);
  const data: PageData = {
    route,
    origin: origin(),
    watches: [],
    total: 0,
    brands: [],
    status: route.kind === 'notfound' ? 404 : 200,
    noindex: Boolean(robotsHeader()),
    googleCustomerReviews: reviewsEnabled(),
    business: {
      name: process.env.BUSINESS_LEGAL_NAME || '',
      number: process.env.BUSINESS_COMPANY_NUMBER || '',
      address: process.env.BUSINESS_CORRESPONDENCE_ADDRESS || '',
    },
  };
  const publicWatch = (row: any) => publicPhotos(toWatch(row), data.origin);
  // Neither individual watches nor the homepage need a full inventory scan.
  const words = route.kind === 'catalogue' ? route.query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) || [] : [];
  const findReference = words.some((word) => /\d/.test(word) && word.length >= 4);
  const aliases = new Map<string, Set<string>>();
  if (route.kind === 'catalogue' && (route.path !== '/sold-watches' || findReference)) {
    const brandRows = await allWatches(db, findReference ? 'id,brand,reference' : 'id,brand');
    data.brands = [
      ...new Map(
        brandRows.filter((x) => slug(x.brand)).map((x) => [slug(x.brand), x.brand as string]),
      ).values(),
    ].sort();
    // Reuse the existing brand lookup for exact, punctuation-free reference searches.
    // Only letters, digits, spaces and reference separators can enter the quoted filter.
    if (findReference)
      for (const row of brandRows) {
        const ref = row.reference || '';
        if (!/^[a-z0-9. /-]{4,80}$/i.test(ref)) continue;
        const short = compactReference(ref).toLowerCase();
        if (!short) continue;
        if (!aliases.has(short)) aliases.set(short, new Set());
        aliases.get(short)!.add(ref);
      }
  }
  if (route.brand && !data.brands.some((b) => slug(b) === route.brand)) {
    if (Object.hasOwn(buyingBrands, route.brand)) {
      data.brands.push(buyingBrands[route.brand].name);
      data.noindex = true;
    } else {
      data.route.kind = 'notfound';
      data.status = 404;
      return data;
    }
  }
  if (route.kind === 'condition' && route.key && (await isWithdrawnSale(db, route.key))) {
    data.route.kind = 'notfound';
    data.status = 404;
    return data;
  }
  if (route.kind === 'product') {
    const { data: row, error } = await db
      .from('watches')
      .select(REPORT_FIELDS)
      .eq('id', route.key)
      .or(publicStockFilter)
      .maybeSingle();
    if (error) throw error;
    if (!row) {
      data.route.kind = 'notfound';
      data.status = 404;
      return data;
    }
    data.watch = publicWatch(row);
    const available = () =>
      db
        .from('watches')
        .select(PUBLIC_FIELDS)
        .eq('brand', row.brand)
        .eq('status', 'Available')
        .neq('id', row.id)
        .order('created_at', { ascending: false });
    // A replacement may be older than the four newest watches from this brand.
    const [related, replacement] = await Promise.all([
      available().limit(4),
      row.status !== 'Available' && known(row.reference)
        ? available().eq('reference', row.reference).limit(1)
        : null,
    ]);
    if (related.error) throw related.error;
    if (replacement?.error) throw replacement.error;
    const match = replacement?.data?.[0];
    const others = related.data || [];
    data.watches = (match ? [match, ...others.filter((w) => w.id !== match.id)] : others)
      .slice(0, 4)
      .map(publicWatch);
  } else if (['home', 'catalogue'].includes(route.kind)) {
    let q = db.from('watches').select(PUBLIC_FIELDS, { count: 'exact' });
    if (route.sort) q = q.order('price', { ascending: route.sort === 'low' });
    q = q.order('created_at', { ascending: false }).order('id');
    const budget = budgets.find((b) => b.key === (route.kind === 'home' ? 'first' : route.budget));
    if (budget) {
      q = q.gte('price', budget.min);
      if (budget.max !== undefined) q = q.lte('price', budget.max);
    }
    q =
      route.path === '/sold-watches'
        ? q.eq('status', 'Sold').or(publicStockFilter)
        : q.in(
            'status',
            route.kind === 'home' || route.available ? ['Available'] : ['Available', 'Reserved'],
          );
    if (route.brand)
      q = q.ilike(
        'brand',
        data.brands.find((b) => slug(b) === route.brand),
      );
    // Apply separate groups so e.g. "Tudor 7995" can span brand and reference.
    for (const word of words) {
      const forms = Array.from(aliases.get(word.toLowerCase()) || []).map(
        (ref) => 'reference.eq."' + ref + '"',
      );
      q = q.or(
        [`brand.ilike.%${word}%`, `model.ilike.%${word}%`, `reference.ilike.%${word}%`, ...forms].join(','),
      );
    }
    const size = route.kind === 'home' ? 12 : PAGE_SIZE;
    const start = (route.page - 1) * size;
    const brand = data.brands.find((b) => slug(b) === route.brand);
    const showPast =
      brand && route.page === 1 && !route.query && !route.budget && !route.available && !route.sort;
    const [{ data: rows, error, count }, past] = await Promise.all([
      q.range(start, start + size - 1),
      showPast
        ? db
            .from('watches')
            .select(PUBLIC_FIELDS)
            .eq('status', 'Sold')
            .or(publicStockFilter)
            .ilike('brand', brand)
            .order('created_at', { ascending: false })
            .limit(4)
        : null,
    ]);
    if (error) throw error;
    if (past?.error) throw past.error;
    if (past?.data?.length) data.pastWatches = past.data.map(publicWatch);
    data.watches = (rows || []).map(publicWatch);
    data.total = count || 0;
    if (route.page > 1 && start >= data.total) {
      data.route.kind = 'notfound';
      data.status = 404;
    }
  }
  return data;
}
export function sitemapPaths(rows: any[]) {
  return [
    ...staticPaths,
    ...new Set(rows.filter((r) => slug(r.brand)).map((r) => brandUrl(r.brand))),
    ...rows.map((r) => `/watch/${r.id}`),
  ];
}
