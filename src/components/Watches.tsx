import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Plus,
  Play,
  FileText,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import {
  budgets,
  brandUrl,
  enquiryUrl,
  firstGuide,
  identity,
  images,
  money,
  PAGE_SIZE,
  slug,
  watchUrl,
  type PageData,
} from '../shared/catalogue';
import type { Watch } from '../types';
import { RequestCard, RequestDialog } from './ConditionReport';
import { fitRows, reportDate, reportRef } from '../shared/condition';
import { caseSizeLabel, compactReference, known } from '../shared/watch-search';
import { buyingBrands, deliverySummary } from '../shared/content';
import { Modal, Save } from './ShopShell';

function photoDescription(w: Watch) {
  const dial = known(w.dialColour);
  const material = known(w.material);
  return [
    identity(w),
    dial && (/\bdial\b/i.test(dial) ? dial : dial + ' dial'),
    material && (/\bcase\b/i.test(material) ? material : material + ' case'),
  ].filter(Boolean).join(', ');
}

export function WatchCard({ watch: w, priority = false }: { watch: Watch; priority?: boolean }) {
  const photos = images(w);
  const [preview, enter] = useState(false);
  return (
    <article className="watch-card">
      <a href={watchUrl(w)} onPointerEnter={() => enter(true)} onFocus={() => enter(true)}>
        <div className="card-image">
          {photos[0] ? (
            <img
              src={photos[0]}
              alt={photoDescription(w)}
              width="600"
              height="600"
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : undefined}
            />
          ) : (
            <span>Photographs pending</span>
          )}
          {preview && photos[1] && (
            <img
              className="alternate"
              src={photos[1]}
              alt=""
              onLoad={(e) => e.currentTarget.classList.add('loaded')}
            />
          )}
          {w.status !== 'Available' && <span className="stock-badge">{w.status}</span>}
        </div>
        <div className="card-text">
          <div>
            <h3>{w.brand}<span className="sr-only"> {w.model}</span></h3>
            <p>{w.model}</p>
          </div>
          <strong>
            {w.status === 'Sold' && <small>Last advertised</small>}
            {money(w.price)}
          </strong>
        </div>
        <p className="card-details">
          {[known(w.reference), known(w.year), caseSizeLabel(w.caseSize)].filter(Boolean).join('   ·   ')}
        </p>
      </a>
      <Save watch={w} />
    </article>
  );
}
function Grid({ watches, primary = false }: { watches: Watch[]; primary?: boolean }) {
  return (
    <div className="watch-grid">
      {watches.map((w, i) => (
        <WatchCard watch={w} key={w.id} priority={primary && i === 0} />
      ))}
    </div>
  );
}

export function Catalogue({ data }: { data: PageData }) {
  const r = data.route,
    sold = r.path === '/sold-watches',
    brand = data.brands.find((b) => slug(b) === r.brand);
  const path = (next: Record<string, string> = {}, base = r.path) => {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries({
      q: r.query,
      budget: r.budget,
      sort: r.sort,
      available: r.available ? '1' : '',
      ...next,
    }))
      if (value) params.set(name, value);
    return base + (params.size ? '?' + params.toString() : '');
  };
  const [navigating, start] = useState(false);
  const locked = typeof window === 'undefined' || navigating;
  useEffect(() => {
    const reset = () => start(false);
    window.addEventListener('pageshow', reset);
    return () => window.removeEventListener('pageshow', reset);
  }, []);
  const go = (href: string) => {
    start(true);
    window.location.assign(href);
  };
  const filtered = r.budget || r.query || r.brand || r.available || r.sort;
  return (
    <>
      <div className="catalogue-title">
        <h1>{sold ? 'Sold archive' : brand ? brand + ' watches' : 'Shop watches'}</h1>
        <a className="inline-link" href={sold ? '/shop' : '/sold-watches'}>
          {sold ? 'Shop current watches' : 'Sold archive'} <ArrowUpRight />
        </a>
      </div>
      {sold && (
        <p className="intro-text">
          These watches have sold. See the original photos and compare past listings.
        </p>
      )}
      <div className="tools">
        <form className="search-input" action={r.path}>
          <Search />
          <input
            type="search"
            name="q"
            defaultValue={r.query}
            placeholder="Brand, model or reference"
            aria-label="Search the collection"
            maxLength={100}
          />
          {r.budget && <input type="hidden" name="budget" value={r.budget} />}
          {r.sort && <input type="hidden" name="sort" value={r.sort} />}
          {r.available && <input type="hidden" name="available" value="1" />}
          <button className="icon-btn" aria-label="Search">
            <ArrowRight />
          </button>
        </form>
        {!sold && (
          <div className="select">
            <select
              disabled={locked}
              aria-label="Filter by brand"
              value={r.path}
              onChange={(e) => go(path({}, e.target.value))}
            >
              <option value="/shop">All brands</option>
              {data.brands.map((b) => (
                <option value={brandUrl(b)} key={b}>
                  {b}
                </option>
              ))}
            </select>
            <ChevronDown />
          </div>
        )}
        <div className="select">
          <select
            disabled={locked}
            aria-label="Filter by budget"
            value={r.budget || ''}
            onChange={(e) => go(path({ budget: e.target.value }))}
          >
            <option value="">All prices</option>
            {budgets.map((b) => (
              <option key={b.key} value={b.key}>
                {b.label}
              </option>
            ))}
          </select>
          <ChevronDown />
        </div>
        <div className="select">
          <select
            disabled={locked}
            aria-label="Sort watches"
            value={r.sort || ''}
            onChange={(e) => go(path({ sort: e.target.value }))}
          >
            <option value="">Newest first</option>
            <option value="low">Price, low to high</option>
            <option value="high">Price, high to low</option>
          </select>
          <ChevronDown />
        </div>
      </div>
      <div className="result-line">
        <span role="status">
          {navigating
            ? 'Updating…'
            : data.total +
              ' watch' +
              (data.total === 1 ? '' : 'es') +
              (r.query ? ' matching “' + r.query + '”' : '')}
        </span>
        {!sold && (
          <label>
            <input
              disabled={locked}
              type="checkbox"
              checked={Boolean(r.available)}
              onChange={(e) => go(path({ available: e.target.checked ? '1' : '' }))}
            />
            In stock only
          </label>
        )}
        {filtered && (
          <a className="text-link" href={sold ? '/sold-watches' : '/shop'}>
            Reset <X />
          </a>
        )}
      </div>
      {data.watches.length ? (
        <>
          <h2 className="sr-only">{sold ? 'Sold watches' : 'Watch listings'}</h2>
          <Grid watches={data.watches} primary />
        </>
      ) : brand && data.pastWatches?.length ? (
        <p className="intro-text">
          We have no {brand} watches for sale at the moment.{' '}
          <a className="text-link" href="/shop">
            Browse all current watches
          </a>
          .
        </p>
      ) : (
        <div className="empty-state">
          <h2>No matching watches</h2>
          <p>Try a different budget or clear your filters to see more watches.</p>
          <div className="actions">
            <a className="primary" href="/shop">
              Browse all watches
            </a>
            <a className="secondary" href={firstGuide}>
              First watch guide
            </a>
          </div>
        </div>
      )}
      {data.total > PAGE_SIZE && (
        <nav className="pagination" aria-label="Catalogue pages">
          {r.page > 1 && (
            <a rel="prev" href={path({ page: r.page === 2 ? '' : String(r.page - 1) })}>
              <ArrowLeft /> Previous
            </a>
          )}
          <span>
            Page {r.page} of {Math.ceil(data.total / PAGE_SIZE)}
          </span>
          {r.page * PAGE_SIZE < data.total && (
            <a rel="next" href={path({ page: String(r.page + 1) })}>
              Next <ArrowRight />
            </a>
          )}
        </nav>
      )}
      {brand && !!data.pastWatches?.length && (
        <section className="block-space related">
          <div className="title-row">
            <h2>Previously sold {brand} watches</h2>
            <a className="inline-link" href="/sold-watches">
              Sold archive <ArrowRight />
            </a>
          </div>
          <Grid watches={data.pastWatches} primary={!data.watches.length} />
        </section>
      )}
      {!sold && data.brands.length > 0 && (
        <nav className="brand-links" aria-label="Shop by brand">
          <h2>Shop by brand</h2>
          <div className="policy-links">
            {data.brands.map((name) => (
              <a key={name} href={brandUrl(name)} aria-current={brand === name ? 'page' : undefined}>
                {name}
              </a>
            ))}
            {r.brand && buyingBrands[r.brand] && (
              <a href={'/sell-your-watch/' + r.brand}>Sell your {brand}</a>
            )}
          </div>
        </nav>
      )}
      <div className="end-note">
        <h2>Need a hand choosing?</h2>
        <a className="inline-link" href={firstGuide}>
          First watch guide <ArrowRight />
        </a>
      </div>
    </>
  );
}

function Gallery({ watch: w, request }: { watch: Watch; request: () => void }) {
  const photos = images(w);
  const [index, set] = useState(0);
  const [large, open] = useState(false);
  const [zoomed, zoom] = useState(false);
  const [origin, focus] = useState('50% 50%');
  const finger = useRef([0, 0]);
  const thumbs = useRef<HTMLDivElement>(null);
  const galleryStage = useRef<HTMLDivElement>(null);
  const focusStage = useRef<HTMLDivElement | null>(null);
  const count = photos.length + 1;
  const current = index < count ? index : 0;
  const teaser = current === photos.length;
  function move(delta: number) {
    set((i) => (i + delta + count) % count);
    zoom(false);
  }
  useEffect(() => {
    // The report preview replaces the photo button. Keep keyboard focus
    // in the same gallery, including when navigating in the lightbox.
    if (focusStage.current) {
      focusStage.current.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
      focusStage.current = null;
    }
    const strip = thumbs.current,
      btn = strip?.children[current] as HTMLElement | undefined;
    if (!strip || !btn) return;
    strip.scrollTo({ left: btn.offsetLeft + btn.offsetWidth / 2 - strip.clientWidth / 2 });
  }, [current, large]);
  if (!photos.length) return <p className="empty-state">Contact us for photographs of this watch.</p>;
  function stage(full: boolean) {
    const magnify = full && zoomed && !teaser;
    const description = photoDescription(w) + ' – photograph ' + (current + 1) + ' of ' + photos.length;
    const action = full ? (magnify ? 'Zoom out' : 'Zoom in') : 'Enlarge photograph';
    return (
      <div
        ref={full ? undefined : galleryStage}
        className={'stage' + (magnify ? ' magnify' : '')}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            if ((e.target as HTMLElement).closest('[data-focus]')) focusStage.current = e.currentTarget;
            move(e.key === 'ArrowRight' ? 1 : -1);
          }
        }}
        onTouchStart={(e) => {
          finger.current = [e.touches[0].clientX, e.touches[0].clientY];
        }}
        onTouchEnd={(e) => {
          const dx = e.changedTouches[0].clientX - finger.current[0],
            dy = e.changedTouches[0].clientY - finger.current[1];
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8) move(dx > 0 ? -1 : 1);
        }}
      >
        {teaser ? (
          <div className="report-slide">
            <img src={photos[0]} alt="" />
            <RequestCard watch={w} open={request} teaser />
          </div>
        ) : (
          <button
            className="main-image"
            aria-label={action + ' · ' + description}
            data-focus
            onClick={(e) => {
              if (!full) {
                open(true);
                return;
              }
              const box = e.currentTarget.getBoundingClientRect();
              focus(
                e.detail
                  ? (100 * (e.clientX - box.left)) / box.width +
                      '% ' +
                      (100 * (e.clientY - box.top)) / box.height +
                      '%'
                  : '50% 50%',
              );
              zoom(!zoomed);
            }}
          >
            <img
              key={photos[current]}
              style={{ transformOrigin: magnify ? origin : undefined }}
              src={photos[current]}
              alt={description}
              width="1200"
              height="1200"
              fetchPriority="high"
            />
            <span className="round">{magnify ? <ZoomOut /> : <ZoomIn />}</span>
          </button>
        )}
        {count > 1 && (
          <>
            <button className="round prev" aria-label="Previous photo" onClick={() => move(-1)}>
              <ChevronLeft />
            </button>
            <button className="round next" aria-label="Next photo" onClick={() => move(1)}>
              <ChevronRight />
            </button>
            <span aria-live="polite" aria-atomic="true" className="count">
              <span aria-hidden="true">{current + 1} / {count}</span>
              <span className="sr-only">{teaser ? 'Condition report preview' : description}</span>
            </span>
          </>
        )}
      </div>
    );
  }
  return (
    <section className="gallery" aria-label="Watch photographs">
      {stage(false)}
      <div className="thumbs" ref={thumbs}>
        {photos.map((url, i) => (
          <button
            key={url}
            aria-label={'Show photograph ' + (i + 1)}
            aria-pressed={i === current}
            onClick={() => set(i)}
          >
            <img src={url} alt="" loading="lazy" />
          </button>
        ))}
        <button
          className="report-thumb"
          aria-label="Show condition report preview"
          aria-pressed={teaser}
          onClick={() => {
            set(photos.length);
            zoom(false);
          }}
        >
          {w.hasVideo ? <Play fill="currentColor" /> : <FileText />}
        </button>
      </div>
      {large && (
        <Modal
          styleName="lightbox"
          title={w.brand + ' ' + w.model}
          close={() => {
            focusStage.current = galleryStage.current;
            open(false);
            zoom(false);
          }}
        >
          {stage(true)}
        </Modal>
      )}
    </section>
  );
}
function WatchNotes({ text }: { text: string }) {
  if (!text) return <p>Ask us for more information about this watch.</p>;
  return (
    <>
      {text
        .split(/(?:^|\n)\s*•\s*/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((part, i) => {
          const pair = part.match(/^([^:\n]{2,30}):\s*([\s\S]*)$/);
          return (
            <p key={i} className="preserve-lines">
              {pair ? (
                <>
                  <strong>{pair[1]}</strong>
                  {pair[2]}
                </>
              ) : (
                part
              )}
            </p>
          );
        })}
    </>
  );
}
export function Product({ data, onBuy }: { data: PageData; onBuy?: (w: Watch) => void }) {
  const [requesting, request] = useState(false);
  const w = data.watch!,
    r = w.report || {},
    sold = w.status === 'Sold',
    available = w.status === 'Available';
  const included = (v: string) => (v === 'Yes' ? 'Included' : v === 'No' ? 'Not included' : 'Not confirmed');
  const replacement =
    !available &&
    known(w.reference) &&
    data.watches.find(
      (item) =>
        item.status === 'Available' &&
        item.brand === w.brand &&
        item.reference === w.reference &&
        item.id !== w.id,
    );
  const shortRef = compactReference(w.reference);
  return (
    <>
      <nav className="crumb" aria-label="Breadcrumb">
        <a href={sold ? '/sold-watches' : '/shop'}>{sold ? 'Sold archive' : 'Shop watches'}</a> /{' '}
        <a href={brandUrl(w.brand)}>{w.brand}</a> / <span>{w.reference || w.model}</span>
      </nav>
      <div className="product-layout">
        <Gallery watch={w} request={() => request(true)} />
        <section className="product-info">
          <div className="status-line">
            <span className={'status ' + (available ? 'available' : '')}>
              {available ? 'Available to buy' : sold ? 'This example has sold' : 'This example is reserved'}
            </span>
            <Save watch={w} />
          </div>
          <h1>{identity(w)}</h1>
          <p className="hint">
            {[
              known(w.year),
              caseSizeLabel(w.caseSize),
              known(w.movement),
              known(w.condition) && w.condition + ' condition',
            ]
              .filter(Boolean)
              .join('  ·  ')}
          </p>
          <div className="price">
            {sold && <span>Last advertised at </span>}
            {money(w.price)}
          </div>
          <div className="stack">
            {replacement && (
              <a className="inline-link" href={watchUrl(replacement)}>
                View another {identity(replacement)} in stock <ArrowRight />
              </a>
            )}
            {available ? (
              <button className="primary" onClick={() => onBuy?.(w)}>
                Buy this watch <ArrowRight />
              </button>
            ) : (
              <a className="primary" href="/shop?available=1">
                Browse available watches <ArrowRight />
              </a>
            )}
            <a className="secondary" href={enquiryUrl('contact', w)}>
              Ask about this watch
            </a>
          </div>
          <RequestCard watch={w} open={() => request(true)} />
          {requesting && <RequestDialog watch={w} close={() => request(false)} />}
          {!sold && <p className="delivery-note">{deliverySummary}</p>}
          <div className="policy-links">
            <a href="/policies/shipping">Delivery</a>
            <a href="/policies/returns">Returns</a>
            <a href="/policies/warranty">Warranty</a>
            <a href="/watch-guides/owning-a-watch">Aftercare</a>
          </div>
          <noscript>Enable JavaScript to buy or use the enquiry link above.</noscript>
          <details open>
            <summary>
              Watch details <Plus />
            </summary>
            <dl className="specs">
              {[
                ['Stock number', reportRef(w)],
                ['Brand', w.brand],
                ['Reference', shortRef ? w.reference + ' (' + shortRef + ')' : w.reference],
                ['Year', w.year],
                ['Condition', w.condition],
                ['Box', included(w.box)],
                ['Papers', included(w.papers)],
                ['Movement', w.movement],
                ['Calibre', r.calibre],
                ['Dial', w.dialColour],
                ['Case material', w.material],
                ['Strap / bracelet', r.strapMaterial],
                ['Clasp', r.clasp],
                ['Crystal', r.crystal],
                ['Accessories', r.scope],
                ['Pressure test', r.pressureTest],
                ['Inspection date', reportDate(r.inspectionDate)],
                ['Inspected at', r.inspectedAt],
                ['Inspection status', r.inspectionStatus],
                ['Serial number', '•••••••'],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
          </details>
          <details open>
            <summary>
              Measurements and fit <Plus />
            </summary>
            <dl className="specs">
              {fitRows(w).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              {!r.maxWrist && (
                <div>
                  <dt>Max wrist size</dt>
                  <dd>
                    <a className="text-link" href={enquiryUrl('contact', w)}>
                      Ask us to measure
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </details>
          <details open>
            <summary>
              Description and condition <Plus />
            </summary>
            <WatchNotes text={w.description} />
          </details>
          {w.serviceNotes && (
            <details open>
              <summary>
                Service and inspection <Plus />
              </summary>
              <p>{w.serviceNotes}</p>
            </details>
          )}
          {w.warrantyNotes && (
            <details open>
              <summary>
                Warranty <Plus />
              </summary>
              <p>{w.warrantyNotes}</p>
            </details>
          )}
          <details>
            <summary>
              Will it fit my wrist? <Plus />
            </summary>
            <p>
              {r.maxWrist && (
                <>
                  This watch fits a wrist up to {r.maxWrist} mm ({(Number(r.maxWrist) / 25.4).toFixed(1)}{' '}
                  inches) as supplied.{' '}
                </>
              )}
              Measure around your wrist with a strip of paper and a ruler.{' '}
              <a className="text-link" href={enquiryUrl('contact', w)}>
                Send us your measurement
              </a>{' '}
              and we can check the strap or bracelet on this watch.
            </p>
          </details>
          <details>
            <summary>
              What will it cost to look after? <Plus />
            </summary>
            <p>
              Most watches can go several years between full services. Start with the last service date,
              especially on a pre-owned watch. A battery change is a smaller job, and polishing is optional.
            </p>
            <a className="text-link" href="/watch-guides/owning-a-watch">
              See typical costs and timings
            </a>
          </details>
          <p className="stock-id">Stock ID {w.stockNumber || w.id}</p>
          <a className="inline-link" href={enquiryUrl('sell', w)}>
            Sell a similar watch <ArrowRight />
          </a>
        </section>
      </div>
      <section className="block-space related">
        <div className="title-row">
          <h2>More from {w.brand}</h2>
          <a className="inline-link" href={brandUrl(w.brand)}>
            Browse brand <ArrowRight />
          </a>
        </div>
        {data.watches.length ? (
          <Grid watches={data.watches} />
        ) : (
          <a className="text-link" href="/shop?available=1">
            See all available watches
          </a>
        )}
      </section>
    </>
  );
}
