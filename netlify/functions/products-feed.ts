import { allWatches, origin, robotsHeader } from './_catalogue';
import { identity, images, watchUrl, xml } from '../../src/shared/catalogue';
import { caseSizeLabel, feedTitle, known } from '../../src/shared/watch-search';
import { toWatch } from './_shared';
import { publicPhotos } from './lib/photos';
import { ukDelivery } from '../../src/shared/content';

const field = (key: string, value: unknown) => '<g:' + key + '>' + xml(value) + '</g:' + key + '>';
const shipping = [
  '<g:shipping>',
  field('country', ukDelivery.country),
  field('price', ukDelivery.price.toFixed(2) + ' ' + ukDelivery.currency),
  field('min_handling_time', ukDelivery.dispatch.min),
  field('max_handling_time', ukDelivery.dispatch.max),
  field('min_transit_time', ukDelivery.transit.min),
  field('max_transit_time', ukDelivery.transit.max),
  '</g:shipping>',
].join('');
function detail(name: string, value?: string) {
  if (!known(value)) return '';
  return (
    '<g:product_detail>' +
    field('section_name', 'Watch specifications') +
    field('attribute_name', name) +
    field('attribute_value', known(value)) +
    '</g:product_detail>'
  );
}

export function feedItems(rows: any[], base: string) {
  return rows
    .map(toWatch)
    .map((w) => {
      const photos = images(publicPhotos(w, base));
      if (w.status === 'Sold' || !photos.length || !(w.price > 0)) return '';
      const description =
        w.description.trim() ||
        [
          identity(w),
          known(w.condition) && 'Condition: ' + w.condition,
          w.box !== 'Unsure' && 'Box: ' + w.box,
          w.papers !== 'Unsure' && 'Papers: ' + w.papers,
        ]
          .filter(Boolean)
          .join('. ');
      return [
        '<item>',
        field('id', w.id),
        field('title', feedTitle(w)),
        field('description', Array.from(description).slice(0, 5000).join('')),
        field('link', base + watchUrl(w)),
        field('image_link', photos[0]),
        ...photos.slice(1, 11).map((photo) => field('additional_image_link', photo)),
        field('price', w.price.toFixed(2) + ' GBP'),
        field('availability', w.status === 'Available' ? 'in_stock' : 'out_of_stock'),
        field('condition', 'used'),
        shipping,
        field('brand', w.brand),
        field('google_product_category', 201),
        field('product_type', 'Pre-owned watches > ' + w.brand + ' > ' + w.model),
        known(w.mpn) && field('mpn', known(w.mpn)),
        known(w.gtin) && field('gtin', known(w.gtin)),
        known(w.material) && field('material', w.material),
        detail('Model reference', w.reference),
        detail('Year', w.year),
        detail('Case size', caseSizeLabel(w.caseSize)),
        detail('Dial colour', w.dialColour),
        detail('Movement', w.movement),
        '</item>',
      ].join('');
    })
    .join('');
}

export const handler = async () => {
  if (robotsHeader()) return { statusCode: 404, body: 'Feed is available on production only.' };
  try {
    const base = origin();
    const body =
      '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>' +
      '<title>Aleksander Hatton Watches</title><link>' +
      xml(base) +
      '</link><description>Current pre-owned watches</description>' +
      feedItems(await allWatches(), base) +
      '</channel></rss>';
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
      body,
    };
  } catch (error) {
    console.error('Product feed unavailable', error);
    return {
      statusCode: 503,
      headers: { 'Retry-After': '60', 'Cache-Control': 'no-store' },
      body: 'Feed temporarily unavailable',
    };
  }
};
