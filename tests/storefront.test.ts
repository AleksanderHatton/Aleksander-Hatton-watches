import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  emptyPage,
  metadata,
  schema,
  routeFor,
  films,
  watchFilms,
  careGuide,
  firstGuide,
  staticPaths,
} from '../src/shared/catalogue';
import Storefront from '../src/components/Storefront';
import { allWatches, loadPage } from '../netlify/functions/_catalogue';
import { publicStockFilter } from '../netlify/functions/lib/withdrawn';

test('About us introduces the business and links to the shop without relying on live stock', () => {
  const data = emptyPage('/about');
  const html = renderToStaticMarkup(React.createElement(Storefront, { data }));
  const main = html.split('<main')[1].split('</main>')[0];
  assert.match(html.split('<footer')[1], /href="\/about" aria-current="page">About us<\/a>/);
  assert.match(main, /<p class="kicker">Founder &amp; CEO<\/p><h1>Leo Hatton<\/h1>/);
  assert.match(main, /I founded Aleksander Hatton Watches/);
  assert.match(main, /University of Sheffield/);
  assert.doesNotMatch(main, /I[’']m Leo|Leo Aleksander Hatton/);
  assert.match(main, /<img class="founder-photo" src="\/media\/leo-hatton\.jpg" alt="Our founder/);
  assert.match(main, /Marketing &amp; Photography/);
  assert.match(main, /Watch Buying &amp; Sales/);
  assert.match(main, /Canon EOS R with an RF 50mm/);
  assert.match(main, /Bergeon watchmaker’s screwdrivers/);
  const credits = renderToStaticMarkup(
    React.createElement(Storefront, { data: emptyPage('/policies/photography') }),
  );
  for (const credit of ['Anastassia Anufrieva', 'Whispyhistory', 'unsplash.com/license', 'CC0 1.0']) {
    assert(credits.includes(credit));
  }
  assert.doesNotMatch(main, /supabase\.co|href="\/watch\//);
  const photos = [...main.matchAll(/<img [^>]*src="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(photos.length, 4);
  for (const src of photos) assert(src.startsWith('/media/') && existsSync('public' + src));
  for (const url of ['/contact', '/shop', '/sold-watches', '/sell-your-watch', firstGuide]) {
    assert(main.includes(`href="${url}"`));
    assert.notEqual(routeFor(url).kind, 'notfound');
  }
  const graph = schema(data)['@graph'];
  const org = graph.find((entry) => entry['@type'] === 'OnlineStore');
  const about = graph.find((entry) => entry['@type'] === 'AboutPage');
  assert.equal(about.mainEntity['@id'], org['@id']);
  assert(!graph.some((entry) => entry['@type'] === 'ProfilePage'));
  assert.equal(about.primaryImageOfPage.contentUrl, data.origin + photos[0]);
  assert.equal(metadata(data).image, about.primaryImageOfPage.contentUrl);
  assert.equal(metadata(data).title, 'About us | Aleksander Hatton Watches');
  assert.match(metadata(data).description, /independent UK watch dealer/);
  assert.equal(metadata(data).canonical, data.origin + '/about');
});

test('the main navigation groups buying advice and aftercare under Guides', () => {
  const page = (path: string) =>
    renderToStaticMarkup(React.createElement(Storefront, { data: emptyPage(path) }));
  for (const path of ['/', '/shop', '/about', '/watch-guides', firstGuide, careGuide]) {
    const html = page(path);
    const nav = html.split('aria-label="Main navigation"')[1].split('</nav>')[0];
    const topLinks = nav.replace(/<div id="shop-drop"[\s\S]*<\/div>/, '');
    assert.deepEqual(
      [...topLinks.matchAll(/<a href="([^"]+)"/g)].map((link) => link[1]),
      ['/shop', '/sell-your-watch', '/watch-guides'],
    );
    assert(!nav.includes(careGuide) && !nav.includes(firstGuide));
    if (path === firstGuide || path === careGuide) {
      assert.match(nav, /href="\/watch-guides" aria-current="location"/);
    }
    const footer = html.split('<footer')[1];
    assert(footer.includes(careGuide));
    assert.match(footer, /href="\/about"[^>]*>About us<\/a>/);
  }
  const index = page('/watch-guides').split('<main')[1].split('</main>')[0];
  assert.deepEqual(
    [...index.matchAll(/<a href="([^"]+)"/g)].slice(0, 2).map((link) => link[1]),
    [firstGuide, careGuide],
  );
  assert.match(index, /<h2>First watch guide<\/h2>/);
  assert.match(index, /<h2>Aftercare<\/h2>/);
});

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
test('three watch films and one lifestyle edit work independently of stock and have no product links', () => {
  const html = renderToStaticMarkup(React.createElement(Storefront, { data: emptyPage('/') }));
  const hero = html.split('aria-label="Featured watches"')[1].split('</section>')[0];
  assert.equal(watchFilms.length, 3);
  assert.equal(films.length, 4);
  assert.equal(films.find((f) => f.file === 'heading-out')?.caption, '');
  for (const film of films) {
    assert(!('id' in film));
    assert(hero.includes('aria-label="Show ' + film.name + '"'));
    for (const ext of ['mp4', 'webp']) {
      const file = '/media/' + film.file + '.' + ext;
      assert(existsSync('public' + file));
      // Only the opening poster is loaded before interaction. All four
      // films retain their own controls and play without a product link.
      if (ext === 'mp4') assert(hero.includes(file));
      else assert.equal(hero.includes('poster="' + file + '"'), film === films[0]);
    }
  }
  assert.equal(hero.match(/<a /g)?.length, 2);
  assert(hero.includes(firstGuide));
  assert(hero.includes('/shop?budget=first'));
  assert(!hero.includes('href="/watch/'));
  assert(html.includes('£2,000+'));
});
test('the three photographed models have credits and only documented references are shown', () => {
  const page = (path: string) =>
    renderToStaticMarkup(React.createElement(Storefront, { data: emptyPage(path) }));
  const home = page('/');
  assert.match(home, /311\.30\.42\.30\.01\.005/);
  assert.match(home, /href="\/policies\/photography"/);
  const first = page(firstGuide);
  assert.match(first, /Longines Conquest/);
  assert.match(first, /Blue sunray dial/);
  assert.doesNotMatch(first, /L3\.720|heading-out\.mp4|WAZ101A|326\.30\.40/);
  const credits = page('/policies/photography');
  for (const value of [
    'Daniel Zimmermann',
    'EMore98',
    '사나운',
    'WAZ2011.BA0842',
    'by-sa/4.0',
    'by/2.0',
    'Pexels licence',
  ])
    assert(credits.includes(value));
});
test('homepage editorial photographs and inventory photographs come from separate sources', () => {
  const stockPhoto = 'https://example.supabase.co/storage/v1/object/public/watch-images/catalogue/watch.jpg';
  const data = emptyPage('/');
  data.watches = [
    {
      id: 'af28d477-ca8b-4fc6-86f9-689cc762443a',
      brand: 'TAG Heuer',
      model: 'Aquaracer',
      reference: 'CAF7010',
      year: 'Unknown',
      condition: 'Good',
      price: 795,
      box: 'No',
      papers: 'No',
      description: '',
      createdAt: '2026-12-14T10:00:00Z',
      image: stockPhoto,
      images: [stockPhoto],
      status: 'Available',
    },
  ];
  const page = renderToStaticMarkup(React.createElement(Storefront, { data }));
  const arrivals = page.split('class="arrivals-track"')[1].split('</section>')[0];
  assert(arrivals.includes(`src="${stockPhoto}"`));
  assert(!arrivals.includes('/media/'));
  const guide = page.split('class="editorial-image"')[1].split('</div>')[0];
  for (const file of ['oris-aquis-depth-gauge.webp', 'oris-aquis-depth-gauge-768.webp']) {
    assert(guide.includes('/media/' + file));
    assert(existsSync('public/media/' + file));
  }
  const reviews = page.split('id="feedback-cards"')[1].split('</ul>')[0];
  assert.doesNotMatch(reviews, /<img\b/);
  assert.match(reviews, /href="\/watch\//);
  const uploadedPhotos = [...page.matchAll(/<img [^>]*src="([^"]+)"/g)]
    .map((match) => match[1])
    .filter((url) => url.includes('/storage/v1/object/public/watch-images/'));
  assert.deepEqual(uploadedPhotos, [stockPhoto]);
  const credits = renderToStaticMarkup(
    React.createElement(Storefront, { data: emptyPage('/policies/photography') }),
  );
  assert.match(credits, /Olaf Köster/);
  assert.match(credits, /File:Oris_Aquis_Depth_Gauge\.jpeg/);
  assert.match(credits, /creativecommons\.org\/licenses\/by-sa\/3\.0\/de/);
});
test('sourcing is retired and both guides are discoverable before JavaScript loads', () => {
  for (const path of ['/source', '/source-a-watch']) assert.equal(routeFor(path).redirect, '/shop');
  assert(!staticPaths.includes('/source-a-watch'));
  for (const path of [firstGuide, careGuide]) {
    assert(staticPaths.includes(path));
    const html = renderToStaticMarkup(React.createElement(Storefront, { data: emptyPage(path) }));
    assert.doesNotMatch(html, /source-a-watch|ask us to find|source a watch/i);
    if (path === careGuide) {
      assert(html.includes('£4.17'));
      assert(html.includes('six to eight years'));
      assert(html.includes('Does it need polishing?'));
    } else {
      assert(html.includes('Quartz or automatic?'));
      assert(html.includes('Width across your wrist'));
      assert(html.includes(careGuide));
    }
  }
});
test('home, £200 and up, and £2,000+ have no upper limit and other bands stay bounded', async () => {
  const calls: unknown[][] = [];
  const query: any = {};
  for (const name of ['select', 'order', 'gte', 'lte', 'eq', 'in', 'or'])
    query[name] = (...args: unknown[]) => {
      calls.push([name, ...args]);
      return query;
    };
  query.range = async (_start: number, end: number) => ({
    data: end === 999 ? [{ brand: 'Longines', id: 'example', status: 'Sold' }] : [],
    count: 0,
  });
  const db = { from: () => query } as any;
  await loadPage('/', db);
  assert.deepEqual(
    calls.filter(([name]) => ['gte', 'lte', 'in'].includes(String(name))),
    [
      ['gte', 'price', 200],
      ['in', 'status', ['Available']],
    ],
  );
  for (const [queryString, min, max] of [
    ['first', 200, undefined],
    ['2000-plus', 2000, undefined],
    ['1000-2000', 1000, 2000],
    ['200-500', 200, 500],
  ] as const) {
    calls.length = 0;
    await loadPage('/shop?budget=' + queryString, db);
    assert.deepEqual(
      calls.find(([name]) => name === 'gte'),
      ['gte', 'price', min],
    );
    assert.deepEqual(
      calls.find(([name]) => name === 'lte'),
      max !== undefined ? ['lte', 'price', max] : undefined,
    );
  }
  calls.length = 0;
  await loadPage('/shop?sort=low&q=TAG+CV2014', db);
  assert.equal(calls.filter(([name, filter]) => name === 'or' && filter === publicStockFilter).length, 1);
  assert.equal(calls.filter(([name, filter]) => name === 'or' && filter !== publicStockFilter).length, 2);
  assert(!calls.some(([name]) => name === 'gte' || name === 'lte'));
  assert.deepEqual(
    calls.find(([name, key]) => name === 'order' && key === 'price'),
    ['order', 'price', { ascending: true }],
  );
});

test('withdrawn sales stay in dealer stock and disappear from public lists, links and report pages', async () => {
  const id = '2db122a3-37e4-47a1-a2da-489f0d3dc694';
  const sold = { id, status: 'Sold', brand: 'Breitling' };
  const filters: string[] = [];
  const db = {
    from() {
      let visible = true;
      const q: any = {};
      for (const name of ['select', 'eq', 'order']) q[name] = () => q;
      q.or = (filter: string) => {
        filters.push(filter);
        visible = !filter.includes(id);
        return q;
      };
      q.range = async () => ({ data: visible ? [sold] : [], count: visible ? 1 : 0 });
      q.maybeSingle = async () => ({ data: visible ? sold : null });
      return q;
    },
  } as any;
  assert.deepEqual(await allWatches(db, 'id', true), [sold]);
  assert.deepEqual(await allWatches(db, 'id'), []);
  assert.equal((await loadPage('/sold-watches', db)).total, 0);
  assert.equal((await loadPage('/watch/' + id, db)).status, 404);
  assert.equal((await loadPage('/watch/' + id + '/condition', db)).status, 404);
  assert.deepEqual(filters, [publicStockFilter, publicStockFilter, publicStockFilter]);
  assert.match(publicStockFilter, /^status\.neq\.Sold,id\.not\.in\.\(/);
  sold.status = 'Available';
  assert.equal((await loadPage('/watch/' + id + '/condition', db)).status, 200);
});
