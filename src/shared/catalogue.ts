import type { Watch } from '../types';
import { buyingBrands, deliverySummary, founder, guides, policies, ukDelivery } from './content';
import { caseSizeLabel, compactReference, identity, known, listingCopy } from './watch-search';
import { CONTACT_EMAIL, CONTACT_PHONE_INTERNATIONAL } from '../lib/contact';
export { identity, money } from './watch-search';
export const DEFAULT_ORIGIN = 'https://ahwatches.com';
export const PAGE_SIZE = 24;
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export const watchUrl = (w: Pick<Watch, 'id'>) => `/watch/${w.id}`; // Keep existing indexed URLs.
export const brandUrl = (brand: string) => `/shop/${slug(brand)}`;
export function images(w: Pick<Watch, 'image' | 'images'>) {
  return [
    ...new Set(
      [...(w.images || []), w.image].filter(
        (s): s is string => Boolean(s) && /^https?:\/\//i.test(s) && !s.includes('images.unsplash.com'),
      ),
    ),
  ];
}
export const enquiryUrl = (kind: 'sell' | 'contact', w: Watch) =>
  `${kind === 'sell' ? '/sell-your-watch' : '/contact'}?${new URLSearchParams({ brand: w.brand, model: w.model, reference: w.reference, stock: w.id })}`;
// Editorial models have no stock IDs. A film never implies that a particular watch is available.
export const watchFilms = [
  { file: 'speedmaster', name: 'Omega Speedmaster', caption: '311.30.42.30.01.005' },
  // No photographed case size or reference number was supplied by the photographer.
  { file: 'conquest', name: 'Longines Conquest', caption: 'Blue sunray dial' },
  { file: 'formula-1', name: 'TAG Heuer Formula 1', caption: 'WAZ2011.BA0842' },
] as const;
// Keep the independent lifestyle edit outside the model comparison and product captions.
export const films = [
  watchFilms[0],
  { file: 'heading-out', name: 'Putting on a watch and heading out', caption: '' },
  watchFilms[1],
  watchFilms[2],
] as const;
export const budgets: { key: string; label: string; min: number; max?: number }[] = [
  { key: 'first', label: '£200 and up', min: 200 },
  { key: '200-500', label: '£200 – £500', min: 200, max: 500 },
  { key: '500-1000', label: '£500 – £1,000', min: 500, max: 1000 },
  { key: '1000-2000', label: '£1,000 – £2,000', min: 1000, max: 2000 },
  { key: '2000-plus', label: '£2,000+', min: 2000 },
];
export const careGuide = '/watch-guides/owning-a-watch';
export const firstGuide = '/watch-guides/your-first-watch';
export interface Route {
  budget?: string;
  sort?: string;
  available?: boolean;
  kind: string;
  path: string;
  key?: string;
  brand?: string;
  page: number;
  query: string;
  redirect?: string;
}
export function routeFor(input: string): Route {
  const u = new URL(input, DEFAULT_ORIGIN);
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const aliases: Record<string, string> = {
    '/watches': '/shop',
    '/valuation': '/sell-your-watch',
    '/sell': '/sell-your-watch',
    '/watch-valuation': '/sell-your-watch',
    '/source': '/shop',
    '/source-a-watch': '/shop',
    '/index.html': '/',
    '/sold': '/sold-watches',
    '/guides': '/watch-guides',
  };
  const page = Math.max(1, Math.min(100000, Number.parseInt(u.searchParams.get('page') || '1', 10) || 1));
  const base = { path, page, query: (u.searchParams.get('q') || '').trim().slice(0, 100) };
  if (aliases[path]) return { ...base, kind: 'redirect', redirect: aliases[path] + u.search };
  if (path === '/') return { ...base, page: 1, kind: 'home' };
  const filters = {
    budget: budgets.find((b) => b.key === u.searchParams.get('budget'))?.key,
    sort: ['low', 'high'].find((key) => key === u.searchParams.get('sort')),
    available: path !== '/sold-watches' && u.searchParams.get('available') === '1',
  };
  if (path === '/shop' || path === '/sold-watches') return { ...base, ...filters, kind: 'catalogue' };
  if (/^\/watch\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(path))
    return { ...base, kind: 'product', key: path.split('/')[2] };
  if (/^\/watch\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\/condition$/i.test(path))
    return { ...base, kind: 'condition', key: path.split('/')[2] };
  if (/^\/shop\/[a-z0-9-]+$/.test(path))
    return { ...base, ...filters, kind: 'catalogue', brand: path.split('/')[2] };
  if (path === '/sell-your-watch') return { ...base, kind: 'sell' };
  if (
    path.split('/').length === 3 &&
    path.startsWith('/sell-your-watch/') &&
    buyingBrands[path.split('/')[2]]
  )
    return { ...base, kind: 'sell', key: path.split('/')[2] };
  if (path === '/watch-guides') return { ...base, kind: 'guides' };
  if (path.split('/').length === 3 && path.startsWith('/watch-guides/') && guides[path.split('/')[2]])
    return { ...base, kind: 'guide', key: path.split('/')[2] };
  if (path.split('/').length === 3 && path.startsWith('/policies/') && policies[path.split('/')[2]])
    return { ...base, kind: 'policy', key: path.split('/')[2] };
  const kinds: Record<string, string> = {
    '/contact': 'contact',
    '/about': 'about',
    '/account': 'account',
    '/admin': 'admin',
  };
  return { ...base, kind: kinds[path] || 'notfound' };
}
export interface PageData {
  route: Route;
  origin: string;
  watches: Watch[];
  watch?: Watch;
  pastWatches?: Watch[];
  total: number;
  brands: string[];
  status: number;
  noindex?: boolean;
  business?: { name?: string; number?: string; address?: string };
}
export const emptyPage = (url: string): PageData => ({
  route: routeFor(url),
  origin: DEFAULT_ORIGIN,
  watches: [],
  total: 0,
  brands: [],
  status: 200,
});
export const jsonSafe = (x: unknown) =>
  JSON.stringify(x).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
export const xml = (x: unknown) =>
  String(x ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
    );
export const staticPaths = [
  '/',
  '/shop',
  '/sold-watches',
  '/sell-your-watch',
  '/contact',
  '/about',
  '/watch-guides',
  ...Object.keys(buyingBrands).map((k) => `/sell-your-watch/${k}`),
  ...Object.keys(guides).map((k) => `/watch-guides/${k}`),
  ...Object.keys(policies).map((k) => `/policies/${k}`),
];

const siteName = 'Aleksander Hatton Watches';
const guideCopy: Record<string, [string, string]> = {
  'your-first-watch': [
    'How to Choose Your First Pre-Owned Watch',
    'Compare styles, try the wrist size tool and weigh up quartz and automatic movements. Learn what to check before buying your first pre-owned watch.',
  ],
  'owning-a-watch': [
    'Watch Aftercare, Servicing Costs and Maintenance',
    'Find out when to service a watch, what servicing can cost in the UK and how to look after the case, bracelet and movement.',
  ],
  'find-your-watch-reference': [
    'How to Find Your Watch Reference Number',
    'Learn where to look on a caseback, warranty card or invoice and how to tell a model reference from the serial number of an individual watch.',
  ],
  'pre-owned-watch-condition': [
    'How to Check the Condition of a Pre-Owned Watch',
    'Compare photos of the case, dial and bracelet, check what comes with the watch and learn which questions to ask about servicing and timekeeping.',
  ],
};
const policyDescriptions: Record<string, string> = {
  shipping: deliverySummary,
  returns:
    'How to tell us about a cancellation, return a watch bought online and request a refund from Aleksander Hatton Watches.',
  warranty:
    'Where to find warranty terms, service records and inspection notes for an individual watch, and how to ask about pressure testing.',
  privacy:
    'Read how Aleksander Hatton Watches handles your contact details, orders, valuation photos, account data and requests for condition reports.',
  terms:
    'Read the terms for buying a pre-owned watch online, requesting an estimate and selling a watch to Aleksander Hatton Watches.',
  cookie:
    'Learn how we use cookies and browser storage for sign-in, saved watches and time-limited access to condition reports.',
  photography:
    'Photo and film credits for our watch guides, homepage and About page, and how we show the individual watch in each listing.',
};
export function metadata(data: PageData) {
  const { route: r, watch: w, origin } = data;
  const brand = data.brands.find((b) => slug(b) === r.brand);
  const noindex =
    Boolean(data.noindex) ||
    data.status >= 400 ||
    ['account', 'admin', 'condition', 'notfound', 'redirect', 'unavailable'].includes(r.kind) ||
    (r.kind === 'catalogue' && Boolean(r.query || r.budget || r.sort || r.available));
  let title = 'Pre-Owned Watches UK | ' + siteName;
  let description =
    'Find your first pre-owned watch with an independent UK watch dealer. Compare prices, photos and condition notes, or get a valuation for your watch.';
  let image: string | undefined;
  let imageAlt: string | undefined;
  let type = 'website';
  if (r.kind === 'home') {
    image = origin + '/media/speedmaster.webp';
    imageAlt = 'Omega Speedmaster from the first watch guide';
  }
  if (r.kind === 'product' && w) {
    ({ title, description } = listingCopy(w));
    image = images(w)[0];
    imageAlt = identity(w);
    type = 'product';
  }
  if (r.kind === 'catalogue') {
    const archive = r.path === '/sold-watches';
    const pastOnly = !!brand && !data.total && !!data.pastWatches?.length;
    const heading = archive
      ? 'Sold Watch Archive'
      : 'Pre-Owned ' + (brand ? brand + ' ' : '') + 'Watches' + (pastOnly ? '' : ' for Sale');
    const page = r.page > 1 ? ' – Page ' + r.page : '';
    title = heading + page + ' | Aleksander Hatton';
    description = archive
      ? 'Explore previously sold watches by brand, model and reference. View original photos and condition notes, then compare watches currently available.'
      : pastOnly
        ? 'See previously sold ' +
          brand +
          ' watches and their original photos and references. No ' +
          brand +
          ' watches are currently listed for sale.'
        : 'Compare pre-owned ' +
          (brand ? brand + ' ' : '') +
          'watches from our UK collection. Check each reference, price, condition and what comes with the watch.';
    if (r.page > 1) description = 'Page ' + r.page + '. ' + description;
  }
  if (r.kind === 'sell') {
    const b = r.key && buyingBrands[r.key];
    title = 'Sell Your ' + (b ? b.name + ' Watch' : 'Watch') + ' | Free UK Valuation | Aleksander Hatton';
    description = b
      ? 'Get a free initial valuation for your ' +
        b.name +
        '. We consider ' +
        b.models +
        '. Send photos to start.'
      : 'Sell your watch to an independent UK dealer. Send photos, the model reference and condition for a free initial valuation before inspection.';
  }
  if (r.kind === 'guides') {
    title = 'Pre-Owned Watch Buying and Care Guides | Aleksander Hatton';
    description =
      'Choose your first watch, compare wrist sizes, find a model reference, check condition and plan for servicing with our practical watch guides.';
  }
  if (r.kind === 'guide') {
    const guide = guides[r.key!];
    const [heading, summary] = guideCopy[r.key!] || [guide.title, guide.summary];
    title = heading + ' | Aleksander Hatton';
    description = summary;
    type = 'article';
    if (r.path === firstGuide) {
      image = origin + '/media/conquest.webp';
      imageAlt = 'Longines Conquest with a blue dial';
    }
  }
  if (r.kind === 'about') {
    title = founder.shortName + ' | Founder & CEO of ' + siteName;
    description =
      'Meet Leo Hatton, founder of Aleksander Hatton Watches. Learn how he started trading watches at the University of Sheffield and how he selects each watch.';
    type = 'profile';
    image = origin + founder.portrait;
    imageAlt = founder.name + ', ' + founder.jobTitle + ' of ' + siteName;
  }
  if (r.kind === 'contact') {
    title = 'Contact Aleksander Hatton Watches | Sheffield, UK';
    description =
      'Contact our Sheffield team by phone, email or WhatsApp for help with a specific watch, sizing, a valuation or an existing order.';
  }
  const names: Record<string, string> = {
    account: 'Your Account',
    condition: 'Watch condition report',
    admin: 'Dealer Dashboard',
    notfound: 'Page Not Found',
    unavailable: 'Temporarily unavailable',
  };
  if (names[r.kind]) title = names[r.kind] + ' | Aleksander Hatton';
  if (r.kind === 'policy') {
    title = policies[r.key!].title + ' | ' + siteName;
    description = policyDescriptions[r.key!] || policies[r.key!].paragraphs[0];
  }
  const canonical =
    origin +
    (w && r.kind === 'product' ? watchUrl(w) : r.path) +
    (r.kind === 'catalogue' && r.page > 1 && !noindex ? '?page=' + r.page : '');
  return { title, description, canonical, noindex, image, imageAlt, type };
}

const days = ({ min, max }: { min: number; max: number }) => ({
  '@type': 'QuantitativeValue', minValue: min, maxValue: max, unitCode: 'DAY',
});
const deliveryTerms = {
  shippingDestination: { '@type': 'DefinedRegion', addressCountry: ukDelivery.country },
  shippingRate: { '@type': 'MonetaryAmount', value: ukDelivery.price, currency: ukDelivery.currency },
};
const ukShippingService = {
  '@type': 'ShippingService',
  name: 'Free UK delivery',
  description: deliverySummary,
  fulfillmentType: 'https://schema.org/FulfillmentTypeDelivery',
  handlingTime: { '@type': 'ServicePeriod', duration: days(ukDelivery.dispatch) },
  shippingConditions: {
    '@type': 'ShippingConditions',
    ...deliveryTerms,
    transitTime: { '@type': 'ServicePeriod', duration: days(ukDelivery.transit) },
  },
};
const returnPolicy = (origin: string) => ({
  '@type': 'MerchantReturnPolicy',
  applicableCountry: 'GB',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
  merchantReturnDays: 14,
  merchantReturnLink: origin + '/policies/returns',
});

function watchSchema(w: Watch, url: string, seller: string, origin: string) {
  const reference = known(w.reference);
  const short = compactReference(reference);
  const details = [
    ['Model reference', reference],
    ['Year', known(w.year)],
    ['Movement', known(w.movement)],
    ['Calibre', known(w.report?.calibre)],
    ['Case size', caseSizeLabel(w.caseSize)],
    ['Dial colour', known(w.dialColour)],
    ['Condition', known(w.condition)],
  ]
    .filter(([, value]) => value)
    .map(([name, value]) => ({ '@type': 'PropertyValue', name, value }));
  return {
    '@type': 'Product',
    '@id': url + '#product',
    url,
    name: identity(w),
    ...(short ? { alternateName: identity(w).replace(reference, short) } : {}),
    description: w.description || listingCopy(w).description,
    image: images(w),
    brand: { '@type': 'Brand', name: w.brand },
    model: w.model,
    sku: w.id,
    ...(known(w.material) ? { material: w.material } : {}),
    ...(details.length ? { additionalProperty: details } : {}),
    // The case reference, stock ID and manufacturer identifiers are distinct.
    ...(known(w.mpn) ? { mpn: known(w.mpn) } : {}),
    ...(known(w.gtin) ? { gtin: known(w.gtin) } : {}),
    itemCondition: 'https://schema.org/UsedCondition',
    offers: {
      '@type': 'Offer',
      url,
      price: w.price,
      priceCurrency: 'GBP',
      itemCondition: 'https://schema.org/UsedCondition',
      availability:
        'https://schema.org/' +
        (w.status === 'Available' ? 'InStock' : w.status === 'Reserved' ? 'OutOfStock' : 'SoldOut'),
      seller: { '@id': seller },
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        ...deliveryTerms,
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: days(ukDelivery.dispatch),
          transitTime: days(ukDelivery.transit),
        },
      },
      hasMerchantReturnPolicy: returnPolicy(origin),
    },
  };
}

export function schema(data: PageData) {
  const { route: r, origin, watch: w } = data;
  const m = metadata(data);
  const organisation = origin + '/#organisation';
  const person = origin + '/about#leo-hatton';
  const site = origin + '/#website';
  const org = {
    '@type': 'OnlineStore',
    '@id': organisation,
    name: siteName,
    url: origin + '/',
    logo: origin + '/favicon.png',
    image: origin + '/brand/ahw.svg',
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer service',
      url: origin + '/contact',
      telephone: CONTACT_PHONE_INTERNATIONAL,
      email: CONTACT_EMAIL,
    },
    ...(r.kind === 'policy' && r.key === 'shipping' && { hasShippingService: ukShippingService }),
    ...(r.kind === 'policy' && r.key === 'returns' && { hasMerchantReturnPolicy: returnPolicy(origin) }),
    ...(data.business?.name && { legalName: data.business.name }),
    ...((r.kind === 'about' || r.kind === 'home') && {
      founder: {
        '@type': 'Person',
        '@id': person,
        name: founder.name,
        alternateName: founder.shortName,
        jobTitle: founder.jobTitle,
        url: origin + '/about',
        image: origin + founder.portrait,
      },
    }),
  };
  const graph: any[] = [
    org,
    {
      '@type': 'WebSite',
      '@id': site,
      url: origin + '/',
      name: siteName,
      inLanguage: 'en-GB',
      publisher: { '@id': organisation },
    },
  ];
  const page = {
    '@id': m.canonical + '#webpage',
    url: m.canonical,
    name: m.title,
    description: m.description,
    inLanguage: 'en-GB',
    isPartOf: { '@id': site },
  };
  if (r.kind === 'about') {
    graph.push({
      '@type': 'ProfilePage',
      ...page,
      mainEntity: {
        ...org.founder,
        worksFor: { '@id': organisation },
        mainEntityOfPage: { '@id': page['@id'] },
      },
      primaryImageOfPage: { '@type': 'ImageObject', contentUrl: m.image },
    });
  } else if (r.kind === 'product' && w && images(w).length && w.price > 0) {
    const product = watchSchema(w, m.canonical, organisation, origin);
    graph.push(product, { '@type': 'ItemPage', ...page, mainEntity: { '@id': product['@id'] } });
  } else if (r.kind === 'catalogue' && !m.noindex) {
    const watches = data.watches.length ? data.watches : data.pastWatches || [];
    graph.push({
      '@type': 'CollectionPage',
      ...page,
      ...(watches.length && {
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: watches.map((watch, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            url: origin + watchUrl(watch),
            name: identity(watch),
          })),
        },
      }),
    });
  } else if (r.kind === 'guide') {
    graph.push({
      '@type': 'Article',
      '@id': m.canonical + '#article',
      url: m.canonical,
      headline: guides[r.key!].title,
      description: m.description,
      publisher: { '@id': organisation },
      inLanguage: 'en-GB',
      ...(m.image && { image: m.image }),
    });
  } else if (!m.noindex) {
    graph.push({
      '@type': r.kind === 'contact' ? 'ContactPage' : r.kind === 'guides' ? 'CollectionPage' : 'WebPage',
      ...page,
    });
  }
  if (r.path !== '/' && !m.noindex) {
    const crumbs = [{ name: 'Home', url: origin + '/' }];
    if (w || r.brand) crumbs.push({ name: 'Shop watches', url: origin + '/shop' });
    if (w) crumbs.push({ name: w.brand, url: origin + brandUrl(w.brand) });
    if (r.kind === 'guide') crumbs.push({ name: 'Watch guides', url: origin + '/watch-guides' });
    if (r.kind === 'sell' && r.key)
      crumbs.push({ name: 'Sell your watch', url: origin + '/sell-your-watch' });
    crumbs.push({ name: w ? identity(w) : m.title.split(' | ')[0], url: m.canonical });
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: c.url,
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
