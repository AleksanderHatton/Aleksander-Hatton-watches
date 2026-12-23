import test from 'node:test';
import assert from 'node:assert/strict';
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { renderDocument } from '../netlify/functions/page';
import { loadPage } from '../netlify/functions/_catalogue';
import { toWatch } from '../netlify/functions/_shared';
import { sitemapXml } from '../netlify/functions/sitemap';
import { feedItems } from '../netlify/functions/products-feed';
import { DEFAULT_ORIGIN, emptyPage, metadata, schema, staticPaths, watchUrl } from '../src/shared/catalogue';
import { compactReference, identity, listingCopy } from '../src/shared/watch-search';

const template = '<html><head><!--SEO_HEAD--></head><body><div id="root"></div></body></html>';
const row = {
  id: '10000000-1000-4000-8000-100000000001',
  brand: 'Example',
  model: 'Diver',
  reference: 'A1.234.5',
  year: '1998',
  price: 425,
  status: 'Available',
  condition: 'Excellent',
  image: 'https://example.com/a.webp?x=1&y=2',
  images: ['https://example.com/a.webp?x=1&y=2', 'https://example.com/b.jpg'],
  case_size: '38',
  dial_colour: 'Black',
  movement: 'Automatic',
  description: '• Watch Name: Diver\n• Condition: Checked & worn. ' + 'Watch details. '.repeat(25),
  updated_at: '2026-12-20T03:00:00+00:00',
};
const w = toWatch(row);
const page = () => ({ ...emptyPage(watchUrl(w)), watch: w });

test('each permanent editorial URL has its own title, description and canonical in the initial HTML', () => {
  const pages = staticPaths.map((path) => metadata(emptyPage(path)));
  for (const field of ['title', 'description', 'canonical'] as const) {
    assert.equal(new Set(pages.map((page) => page[field])).size, pages.length);
  }
  for (const path of staticPaths) {
    const data = emptyPage(path);
    const html = renderDocument(template, data);
    assert.equal(metadata(data).noindex, false);
    assert.equal(metadata(data).canonical, DEFAULT_ORIGIN + path);
    assert.equal(html.match(/<title>/g)?.length, 1);
    assert.equal(html.match(/<h1[ >]/g)?.length, 1);
    assert.equal(html.match(/<link rel="canonical"/g)?.length, 1);
    assert.equal(html.match(/name="description"/g)?.length, 1);
  }
  const about = renderDocument(template, emptyPage('/about'));
  assert.match(about, /property="og:image" content="https:\/\/ahwatches\.com\/media\/leo-hatton\.jpg"/);
  assert.match(about, /property="og:type" content="website"/);
  assert.match(about, /name="twitter:card" content="summary"/);
  assert.match(about, /<h1>Leo Hatton<\/h1>/);
  assert.doesNotMatch(about, /ProfilePage/);
  assert.doesNotMatch(about.split('</head>')[0], /Leo (Aleksander )?Hatton/);
  for (const path of [
    '/admin',
    '/account',
    watchUrl(w) + '/condition',
    '/shop?available=1',
    '/shop?sort=low',
    '/shop?q=test',
    '/shop?budget=first',
  ]) {
    assert(metadata(emptyPage(path)).noindex);
  }
});

test('same facts drive search preview, public page, watch identifiers and product feed', () => {
  const data = page();
  const meta = metadata(data);
  assert.equal(meta.description, listingCopy(w).description);
  assert.match(meta.title, /^Example Diver A1\.234\.5 \(1998\)/);
  assert.match(meta.description, /£425.*38 mm.*Automatic.*Black dial.*Excellent/);
  assert(meta.description.length <= 160);
  assert.doesNotMatch(meta.description, /•|Watch Name|Watch details/);
  const html = renderDocument(template, data);
  assert.match(html, /<h1>Example Diver A1\.234\.5<\/h1>/);
  assert.match(html, /A1\.234\.5 \(A12345\)/);
  const product = schema(data)['@graph'].find((n) => n['@type'] === 'Product');
  assert.equal(product.alternateName, 'Example Diver A12345');
  assert.equal(product.sku, w.id);
  assert.equal(product.offers.priceCurrency, 'GBP');
  assert.equal(product.offers.price, 425);
  assert.equal(product.offers.url, meta.canonical);
  assert.equal(product.offers.hasMerchantReturnPolicy.merchantReturnDays, 14);
  assert.equal(product.offers.hasMerchantReturnPolicy.applicableCountry, 'GB');
  assert.equal(product.additionalProperty[0].value, row.reference);
  for (const key of ['review', 'aggregateRating', 'mpn', 'gtin']) assert(!(key in product));
  const feed = feedItems([row], DEFAULT_ORIGIN);
  assert(feed.includes(meta.canonical));
  assert.match(feed, /<g:title>Example Diver A1\.234\.5.*38 mm/);
  assert.match(feed, /<g:attribute_value>A1\.234\.5/);
  assert.match(feed, /<g:price>425\.00 GBP/);
  assert.doesNotMatch(feed, /<g:mpn>|<g:gtin>/);
  assert.match(feedItems([{ ...row, mpn: 'M-123' }], DEFAULT_ORIGIN), /<g:mpn>M-123/);
});

test('online store policies match the individual watch and do not imply a showroom', () => {
  const retailer = (path: string) => schema(emptyPage(path))['@graph'].find(n => n['@type'] === 'OnlineStore');
  const store = retailer('/');
  assert.equal(store.image, DEFAULT_ORIGIN + '/brand/ahw.svg');
  assert.equal(store.contactPoint.url, DEFAULT_ORIGIN + '/contact');
  assert(!('address' in store || 'openingHours' in store));
  const offer = schema(page())['@graph'].find(n => n['@type'] === 'Product').offers;
  assert.equal(offer.seller['@id'], store['@id']);
  const service = retailer('/policies/shipping').hasShippingService;
  const terms = service.shippingConditions;
  const delivery = offer.shippingDetails;
  assert.deepEqual(terms.shippingDestination, delivery.shippingDestination);
  assert.deepEqual(terms.shippingRate, delivery.shippingRate);
  assert.deepEqual(service.handlingTime.duration, delivery.deliveryTime.handlingTime);
  assert.deepEqual(terms.transitTime.duration, delivery.deliveryTime.transitTime);
  assert.deepEqual(retailer('/policies/returns').hasMerchantReturnPolicy, offer.hasMerchantReturnPolicy);
  assert(!('hasShippingService' in store || 'hasMerchantReturnPolicy' in store));
});

test('reference handling preserves exact punctuation and does not invent missing data', () => {
  assert.equal(identity({ ...w, model: 'Example Diver a1.234.5' }), 'Example Diver A1.234.5');
  assert.equal(identity({ ...w, reference: '781', model: 'Classic 7810' }), 'Example Classic 7810 781');
  assert.equal(compactReference('J376/476'), 'J376476');
  assert.equal(compactReference('T0354101103100'), '');
  const unknown = listingCopy({
    ...w,
    reference: '',
    condition: 'Unsure',
    year: 'Unknown',
    movement: 'N/A',
    caseSize: '',
  });
  assert.doesNotMatch(unknown.description, /Unknown|N\/A|Unsure|mm/);
  const updated = page();
  updated.watch = { ...w, price: 525, description: '$& <script>not HTML</script>' };
  assert.match(metadata(updated).description, /£525/);
  const html = renderDocument(template, updated);
  assert(!html.includes('<!--SEO_HEAD-->'));
  assert(!html.includes('<script>not HTML'));
  assert.equal(html.match(/id="root"/g)?.length, 1);
});

test('the live sitemap reads new stock, keeps sold watches and photos and never includes private media', () => {
  const other = {
    ...row,
    brand: 'EXAMPLE',
    id: '20000000-1000-4000-8000-100000000002',
    status: 'Sold',
    image: '',
    images: ['https://images.unsplash.com/a.jpg'],
    video_path: 'private.mp4',
  };
  const xml = sitemapXml([row, other], DEFAULT_ORIGIN)!;
  assert.equal(XMLValidator.validate(xml), true);
  assert.equal(xml.match(/\/shop\/example</g)?.length, 1);
  assert.equal(xml.match(/<image:image>/g)?.length, 3);
  assert.equal(xml.match(/<lastmod>/g)?.length, 2);
  assert.match(xml, /x=1&amp;y=2/);
  assert.doesNotMatch(xml, /unsplash|private|\/condition<|\/admin|\/account/);
  for (const item of [row, other]) assert(xml.includes(DEFAULT_ORIGIN + watchUrl(item)));
  const index = sitemapXml([row, other], DEFAULT_ORIGIN, 0, 880)!;
  const parts = new XMLParser().parse(index).sitemapindex.sitemap;
  assert(parts.length > 1);
  const all = parts.flatMap((_: unknown, i: number) => {
    const part = sitemapXml([row, other], DEFAULT_ORIGIN, i + 1, 880)!;
    assert.equal(XMLValidator.validate(part), true);
    return Array.from(part.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1]);
  });
  assert.deepEqual(
    all,
    Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), (m) => m[1]),
  );
  assert.equal(sitemapXml([row, other], DEFAULT_ORIGIN, parts.length + 1, 880), null);
});

test('brand archive has real links and a sold watch points to a matching replacement', async () => {
  const old = { ...row, id: '30000000-1000-4000-8000-100000000003', status: 'Sold' };
  const calls: string[] = [];
  const db = {
    from() {
      const query: any = {};
      const filters: Record<string, string> = {};
      for (const name of ['order', 'select', 'in', 'neq', 'ilike']) query[name] = () => query;
      query.eq = (key: string, value: string) => {
        filters[key] = value;
        return query;
      };
      query.or = (value: string) => {
        calls.push(value);
        return query;
      };
      query.range = async (_: number, end: number) =>
        end === 999 ? { data: [old] } : { data: [], count: 0 };
      query.maybeSingle = async () => ({ data: old });
      query.limit = async () => ({
        data: filters.status === 'Sold' ? [old] : filters.reference ? [row] : [],
      });
      return query;
    },
  } as any;
  const brand = await loadPage('/shop/example', db);
  assert.doesNotMatch(metadata(brand).title, /for Sale/);
  const html = renderDocument(template, brand);
  assert.match(html, /Previously sold .*Example/);
  assert(html.includes('href="' + watchUrl(old) + '"'));
  const shop = await loadPage('/shop?q=Example+A12345', db);
  assert(calls.some((s) => s.includes('reference.eq."A1.234.5"')));
  assert(renderDocument(template, shop).includes('href="/shop/example"'));
  const sold = await loadPage(watchUrl(old), db);
  assert.equal(sold.watches[0].id, row.id);
  assert.match(renderDocument(template, sold), /View another .*Example Diver A1\.234\.5/);
  assert.match(metadata(sold).description, /has sold/);
  assert.equal(feedItems([old], DEFAULT_ORIGIN), '');
});

test('UK delivery is consistent in the listing, delivery policy, structured data and Merchant Center', () => {
  const data = page();
  for (const d of [data, emptyPage('/policies/shipping')]) {
    const html = renderDocument(template, d).split('<main')[1].split('</main>')[0];
    assert.match(html, /Free UK delivery\. We dispatch in 0–2 working days\. Allow another 1–3 working days for delivery\./);
  }
  const product = schema(data)['@graph'].find(n => n['@type'] === 'Product');
  const delivery = product.offers.shippingDetails;
  assert.equal(delivery.shippingDestination.addressCountry, 'GB');
  assert.equal(delivery.shippingRate.value, 0);
  assert.equal(delivery.shippingRate.currency, 'GBP');
  const { handlingTime, transitTime } = delivery.deliveryTime;
  assert.deepEqual([handlingTime.minValue, handlingTime.maxValue, handlingTime.unitCode], [0, 2, 'DAY']);
  assert.deepEqual([transitTime.minValue, transitTime.maxValue, transitTime.unitCode], [1, 3, 'DAY']);
  const feed = new XMLParser().parse(feedItems([row], DEFAULT_ORIGIN)).item;
  assert.equal(feed['g:price'], '425.00 GBP');
  assert.deepEqual(feed['g:shipping'], {
    'g:country': 'GB', 'g:price': '0.00 GBP',
    'g:min_handling_time': 0, 'g:max_handling_time': 2,
    'g:min_transit_time': 1, 'g:max_transit_time': 3,
  });
});
