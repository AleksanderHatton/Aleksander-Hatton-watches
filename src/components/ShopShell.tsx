import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown, Heart, Menu, Search, UserRound, X } from 'lucide-react';
import {
  budgets,
  careGuide,
  firstGuide,
  identity,
  images,
  money,
  watchUrl,
  type PageData,
} from '../shared/catalogue';
import { policies } from '../shared/content';
import { CONTACT_EMAIL, CONTACT_PHONE_DISPLAY, CONTACT_PHONE_TEL, WHATSAPP_URL } from '../lib/contact';
import type { Watch } from '../types';

const key = 'ahw-saved-watches';
function readSaved(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(ids)
      ? ids.filter((id) => typeof id === 'string' && /^[a-f0-9-]{36}$/i.test(id))
      : [];
  } catch {
    return [];
  }
}
const Favourites = createContext<{ ids: string[]; toggle: (id: string) => void }>({
  ids: [],
  toggle: () => {},
});
export function Save({ watch }: { watch: Watch }) {
  const { ids, toggle } = useContext(Favourites);
  const saved = ids.includes(watch.id);
  const title = (saved ? 'Remove from saved watches' : 'Save watch') + ' · ' + identity(watch);
  return (
    <button
      type="button"
      className="icon-btn heart"
      aria-label={title}
      title={title}
      aria-pressed={saved}
      onClick={() => toggle(watch.id)}
    >
      <Heart fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
}

export function Modal({
  title,
  close,
  children,
  styleName = '',
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  styleName?: string;
}) {
  const el = useRef<HTMLDialogElement>(null);
  const end = useRef(close);
  end.current = close;
  useEffect(() => {
    const d = el.current!;
    const last = document.activeElement;
    d.showModal();
    d.querySelector<HTMLElement>('[data-focus]')?.focus();
    return () => {
      d.close();
      if (last instanceof HTMLElement) last.focus({ preventScroll: true });
    };
  }, []);
  function dismiss() {
    const d = el.current;
    if (!d || d.classList.contains('leaving')) return;
    d.classList.add('leaving');
    window.setTimeout(
      () => {
        if (el.current === d) end.current();
      },
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 175,
    );
  }
  return (
    <dialog
      ref={el}
      aria-label={title}
      className={'sheet ' + styleName}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onClick={(e) => {
        if (e.target === el.current) dismiss();
      }}
    >
      <div className="sheet-inner">
        <div className="sheet-title">
          <h2>{title}</h2>
          <button type="button" className="round" aria-label="Close" onClick={dismiss}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

async function lookup(path: string, signal: AbortSignal) {
  const res = await fetch('/.netlify/functions/catalogue-page?url=' + encodeURIComponent(path), { signal });
  if (!res.ok) throw Error('Could not refresh the catalogue.');
  return (await res.json()) as PageData;
}
function CompactWatch({ w }: { w: Watch }) {
  return (
    <div className="compact-product">
      <a href={watchUrl(w)}>
        <span className="compact-image">{images(w)[0] && <img src={images(w)[0]} alt="" />}</span>
        <span>
          <b>
            {w.brand} {w.model}
          </b>
          <small>
            {w.reference} · {w.status === 'Available' ? money(w.price) : w.status}
          </small>
        </span>
      </a>
      <Save watch={w} />
    </div>
  );
}

function DrawerContent({ saved }: { saved: boolean }) {
  const { ids, toggle } = useContext(Favourites);
  const [q, setQ] = useState('');
  const [list, setList] = useState<Watch[]>([]);
  const [state, setState] = useState('loading');
  const [retry, setRetry] = useState(0);
  // Saved examples are re-read for price and stock changes, including sold pieces.
  const selected = saved ? ids.join(',') : '';
  useEffect(() => {
    const abort = new AbortController();
    const handle = async () => {
      try {
        if (saved) {
          const results: Watch[] = [];
          const idsToRead = selected ? selected.split(',') : [];
          for (let i = 0; i < idsToRead.length; i += 4) {
            const pages = await Promise.all(
              idsToRead.slice(i, i + 4).map((id) => lookup('/watch/' + id, abort.signal)),
            );
            pages.forEach((d) => {
              if (d.watch) results.push(d.watch);
            });
          }
          if (!abort.signal.aborted) setList(results);
        } else {
          const data = await lookup('/shop?q=' + encodeURIComponent(q), abort.signal);
          if (!abort.signal.aborted) setList(data.watches.slice(0, 5));
        }
        if (!abort.signal.aborted) setState('done');
      } catch {
        if (!abort.signal.aborted) setState('error');
      }
    };
    setState('loading');
    const delay = setTimeout(handle, saved ? 0 : 200);
    return () => {
      clearTimeout(delay);
      abort.abort();
    };
  }, [selected, saved, q, retry]);
  return (
    <>
      {!saved && (
        <form className="search-input" action="/shop">
          <Search />
          <input
            data-focus
            name="q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={100}
            placeholder="Brand, model or reference"
            aria-label="Search by brand, model or reference"
            autoComplete="off"
          />
          {q && (
            <button type="button" className="icon-btn" aria-label="Clear search" onClick={() => setQ('')}>
              <X />
            </button>
          )}
          <button type="submit" aria-label="Show all results" className="icon-btn">
            <ArrowRight />
          </button>
        </form>
      )}
      {!saved && !q && (
        <>
          <h3 className="kicker">Shop by budget</h3>
          <PriceLinks />
        </>
      )}
      {saved && <p className="hint">Saved in this browser. Open a watch to check its latest availability.</p>}
      <div aria-live="polite">
        {!saved && <h3 className="kicker">{q ? 'Matching watches' : 'Latest arrivals'}</h3>}
        {state === 'error' ? (
          <p>
            We couldn’t load these watches.{' '}
            <button className="text-link" onClick={() => setRetry((n) => n + 1)}>
              Try again
            </button>
          </p>
        ) : state === 'loading' && !list.length ? (
          <p>Checking watches…</p>
        ) : (
          <div className="quick-list" aria-busy={state === 'loading'}>
            {list.map((w) => (
              <CompactWatch key={w.id} w={w} />
            ))}
            {saved &&
              state === 'done' &&
              ids
                .filter((id) => !list.some((w) => w.id === id))
                .map((id) => (
                  <div key={id} className="compact-product">
                    Listing unavailable{' '}
                    <button className="text-link" onClick={() => toggle(id)}>
                      Remove
                    </button>
                  </div>
                ))}
            {state === 'done' && !list.length && !(saved && ids.length) && (
              <div className="drawer-empty">
                {saved ? (
                  <>
                    <Heart />
                    <h3>Save a watch for later</h3>
                    <p>Tap the heart beside a watch to add it here.</p>
                  </>
                ) : (
                  <>
                    <h3>No matches in the shop</h3>
                    <a className="text-link" href={'/sold-watches?q=' + encodeURIComponent(q)}>
                      Search the sold archive
                    </a>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      <a
        className="primary wide"
        href={!saved && q && list.length ? '/shop?q=' + encodeURIComponent(q) : '/shop'}
      >
        {!saved && q && list.length ? 'View results' : 'Shop all watches'} <ArrowRight />
      </a>
    </>
  );
}
export function PriceLinks() {
  return (
    <div className="price-links">
      {budgets.slice(1).map((b) => (
        <a key={b.key} href={'/shop?budget=' + b.key + '&available=1'}>
          {b.label}
          <ArrowUpRight />
        </a>
      ))}
    </div>
  );
}
const shopLinks = [
  ['/shop', 'Shop watches'],
  ['/sell-your-watch', 'Sell your watch'],
];
const footerLinks = [
  ...shopLinks,
  [careGuide, 'Aftercare'],
  [firstGuide, 'First watch guide'],
  ['/watch-guides', 'All guides'],
  ['/sold-watches', 'Sold archive'],
];
const menuLinks = [
  ...shopLinks,
  ['/watch-guides', 'Guides'],
  ['/about', 'About us'],
  ['/sold-watches', 'Sold archive'],
  ['/contact', 'Contact'],
  ['/account', 'Account'],
];
function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <a className="ah-logo" href="/" aria-label="Aleksander Hatton Watches home">
      <img
        width="300"
        height="34"
        src={dark ? '/brand/ahw-light.svg' : '/brand/ahw.svg'}
        alt="Aleksander Hatton Watches"
      />
    </a>
  );
}
type Drawer = 'Search watches' | 'Saved watches' | 'Menu';
function Header({ data }: { data: PageData }) {
  const home = data.route.kind === 'home';
  const guideState =
    data.route.kind === 'guides' ? 'page' : data.route.kind === 'guide' ? 'location' : undefined;
  const [collapsed, setCollapsed] = useState(false);
  const [shop, setShop] = useState(false);
  const [drawer, open] = useState<Drawer | null>(null);
  const header = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { ids } = useContext(Favourites);
  useEffect(() => {
    const scroll = () => setCollapsed(window.scrollY > 40);
    scroll();
    function click(e: PointerEvent) {
      if (!header.current?.contains(e.target as Node)) setShop(false);
    }
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape' && shop) {
        setShop(false);
        trigger.current?.focus();
      }
    }
    window.addEventListener('scroll', scroll, { passive: true });
    document.addEventListener('pointerdown', click);
    document.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('scroll', scroll);
      document.removeEventListener('pointerdown', click);
      document.removeEventListener('keydown', keys);
    };
  }, [shop]);
  const isDark = home && !collapsed;
  const show = (name: Drawer) => {
    setShop(false);
    open(name);
  };
  return (
    <>
      <header
        ref={header}
        className={'mast' + (isDark ? ' over' : '') + (collapsed ? ' compact' : '')}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setShop(false);
        }}
      >
        <div className="mast-inner wrap">
          <Logo dark={isDark} />
          <nav className="navigation glass" aria-label="Main navigation">
            <a href="/shop" aria-current={data.route.kind === 'catalogue' ? 'page' : undefined}>
              Shop
            </a>
            <button
              className="shop-toggle"
              aria-label="Shop menu"
              aria-expanded={shop}
              aria-controls="shop-drop"
              ref={trigger}
              onClick={() => setShop((v) => !v)}
            >
              <ChevronDown />
            </button>
            <div id="shop-drop" inert={!shop} className={'shop-drop' + (shop ? ' expanded' : '')}>
              <div>
                <p className="kicker">Browse watches</p>
                <a href="/shop">
                  All watches <ArrowRight />
                </a>
                <a href="/shop?available=1">In stock</a>
                <a href="/sold-watches">Sold archive</a>
              </div>
              <div>
                <p className="kicker">Shop by budget</p>
                <PriceLinks />
              </div>
            </div>
            <a href="/sell-your-watch" aria-current={data.route.kind === 'sell' ? 'page' : undefined}>
              Sell
            </a>
            <a href="/watch-guides" aria-current={guideState}>
              Guides
            </a>
            <a href="/about" aria-current={data.route.kind === 'about' ? 'page' : undefined}>
              About
            </a>
          </nav>
          <div className="utilities glass">
            <button
              type="button"
              className="icon-btn"
              aria-label="Search watches"
              onClick={() => show('Search watches')}
            >
              <Search />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={'Saved watches' + (ids.length ? ' (' + ids.length + ')' : '')}
              onClick={() => show('Saved watches')}
            >
              <Heart />
              {ids.length > 0 && <i />}
            </button>
            <a className="icon-btn account-link" href="/account" aria-label="Account">
              <UserRound />
            </a>
            <button className="icon-btn hamburger" aria-label="Open menu" onClick={() => show('Menu')}>
              <Menu />
            </button>
          </div>
        </div>
      </header>
      {drawer && (
        <Modal title={drawer} close={() => open(null)}>
          {drawer === 'Menu' ? (
            <nav className="mobile-links">
              {menuLinks.map(([href, title]) => (
                <a
                  href={href}
                  key={href}
                  aria-current={
                    href === '/watch-guides' ? guideState : data.route.path === href ? 'page' : undefined
                  }
                >
                  {title}
                  <ArrowUpRight />
                </a>
              ))}
            </nav>
          ) : (
            <DrawerContent saved={drawer === 'Saved watches'} />
          )}
        </Modal>
      )}
    </>
  );
}
export default function ShopShell({ data, children }: { data: PageData; children: React.ReactNode }) {
  const [ids, set] = useState<string[]>([]);
  const [notice, notify] = useState('');
  useEffect(() => {
    function restore() {
      set(readSaved());
    }
    restore();
    window.addEventListener('storage', restore);
    return () => window.removeEventListener('storage', restore);
  }, []);
  const toggle = (id: string) => {
    const next = ids.includes(id) ? ids.filter((item) => item !== id) : [id, ...ids];
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      notify('Saved for this page only. Storage is disabled in your browser.');
    }
  };
  return (
    <Favourites.Provider value={{ ids, toggle }}>
      <div className="storefront">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Header data={data} />
        {notice && (
          <div role="status" className="notice">
            {notice}
          </div>
        )}
        <main id="main" className={data.route.kind === 'home' ? 'home' : 'inner wrap'}>
          {children}
        </main>
        <footer className="foot">
          <div className="wrap">
            <div className="foot-grid">
              <div>
                <Logo dark />
                <p>
                  Independent watch dealer
                  <br />
                  Sheffield, United Kingdom
                </p>
              </div>
              <div>
                <h3>Watches</h3>
                {footerLinks.map(([url, label]) => (
                  <a key={url} href={url}>
                    {label}
                  </a>
                ))}
              </div>
              <div>
                <h3>Help</h3>
                {Object.entries(policies).map(([key, p]) => (
                  <a key={key} href={'/policies/' + key}>
                    {p.title}
                  </a>
                ))}
              </div>
              <div>
                <h3>Talk to us</h3>
                <a href="/about">About us</a>
                <a href="/contact">Contact us</a>
                <a href={'mailto:' + CONTACT_EMAIL}>{CONTACT_EMAIL}</a>
                <a href={CONTACT_PHONE_TEL}>{CONTACT_PHONE_DISPLAY}</a>
                <a href={WHATSAPP_URL}>
                  WhatsApp <ArrowUpRight />
                </a>
              </div>
            </div>
            <div className="foot-end">
              <span>
                © {new Date().getFullYear()} {data.business?.name || 'Aleksander Hatton Watches'}
                {data.business?.number ? ' · Company ' + data.business.number : ''}
              </span>
              <span>{data.business?.address}</span>
            </div>
          </div>
        </footer>
      </div>
    </Favourites.Provider>
  );
}
