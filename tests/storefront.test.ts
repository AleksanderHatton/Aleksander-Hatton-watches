import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  emptyPage,
  metadata,
  routeFor,
  films,
  watchUrl,
  firstGuide,
  staticPaths,
} from '../src/shared/catalogue';
import Storefront from '../src/components/Storefront';
import { loadPage } from '../netlify/functions/_catalogue';

test('catalogue links preserve only recognised budgets, availability and sort options', () => {
  const path = '/shop/tag-heuer?budget=200-500&available=1&sort=low&q=TAG+Heuer';
  const route = routeFor(path);
  assert.equal(route.brand, 'tag-heuer');
  assert.equal(route.budget, '200-500');
  assert.equal(route.available, true);
  assert.equal(route.sort, 'low');
  assert.equal(route.query, 'TAG Heuer');
  assert.equal(metadata(emptyPage(path)).noindex, true);
  const invalid = routeFor('/sold-watches?budget=-10&sort=bad&available=1');
  assert.equal(invalid.available, false);
  assert.equal(invalid.budget, undefined);
  assert.equal(invalid.sort, undefined);
});
test('home films use local media and link to the matching product without relying on autoplay', () => {
  const data = emptyPage('/');
  data.featuredStatus = { [films[0].id]: 'Sold' };
  const html = renderToStaticMarkup(React.createElement(Storefront, { data }));
  for (const film of films) {
    for (const ext of ['mp4', 'webp']) {
      const file = '/media/' + film.file + '.' + ext;
      assert(existsSync('public' + file));
      assert(html.includes(file));
    }
    assert.equal(routeFor(watchUrl(film)).key, film.id);
  }
  assert(html.includes('Sold · ' + films[0].ref));
  assert(html.includes('href="' + watchUrl(films[0]) + '"'));
  assert(html.includes('href="' + firstGuide + '"'));
  assert(staticPaths.includes(firstGuide));
  assert.equal(routeFor(firstGuide).kind, 'guide');
  assert(html.includes('£200 to £2,000'));
});
test('the latest arrivals query applies the first-watch price range and keeps the featured sold status separately', async () => {
  const calls: unknown[][] = [];
  const query: any = {};
  for (const name of ['select', 'order', 'gte', 'lte', 'eq', 'in', 'or'])
    query[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return query;
    };
  query.range = async (_start: number, end: number) => ({
    data: end === 999 ? [{ brand: 'Longines', id: films[2].id, status: 'Sold' }] : [],
    count: 0,
  });
  const db = { from: () => query } as any;
  const data = await loadPage('/', db);
  assert.equal(data.featuredStatus?.[films[2].id], 'Sold');
  assert.deepEqual(
    calls.filter(([name]) => ['gte', 'lte', 'in'].includes(String(name))),
    [
      ['gte', 'price', 200],
      ['lte', 'price', 2000],
      ['in', 'status', ['Available']],
    ],
  );
  calls.length = 0;
  await loadPage('/shop?sort=low&q=TAG+CV2014', db);
  assert.equal(calls.filter(([name]) => name === 'or').length, 2);
  assert(!calls.some(([name]) => name === 'gte' || name === 'lte'));
  assert.deepEqual(
    calls.find(([name, key]) => name === 'order' && key === 'price'),
    ['order', 'price', { ascending: true }],
  );
});
