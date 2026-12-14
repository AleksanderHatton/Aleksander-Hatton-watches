import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { films, firstGuide, watchUrl, type PageData } from '../shared/catalogue';
import { PriceLinks } from './ShopShell';
import CustomerReviews from './CustomerReviews';
import { WatchCard } from './Watches';

function FilmReel({ data }: { data: PageData }) {
  const [current, change] = useState(0);
  const [playing, play] = useState(false);
  const [inView, show] = useState(true);
  const [visible, visibleTab] = useState(true);
  const [blocked, block] = useState(false);
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const region = useRef<HTMLElement>(null);
  const progress = useRef<HTMLSpanElement>(null);
  const finger = useRef([0, 0]);
  const active = playing && inView && visible;
  const clip = films[current];
  const status = data.featuredStatus?.[clip.id] || data.watches.find((w) => w.id === clip.id)?.status;
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => play(!mq.matches && !(navigator as any).connection?.saveData);
    const tab = () => visibleTab(!document.hidden);
    motion();
    tab();
    mq.addEventListener('change', motion);
    document.addEventListener('visibilitychange', tab);
    const io = new IntersectionObserver(([entry]) => show(entry.isIntersecting));
    io.observe(region.current!);
    return () => {
      io.disconnect();
      mq.removeEventListener('change', motion);
      document.removeEventListener('visibilitychange', tab);
    };
  }, []);
  useEffect(() => {
    block(false);
    if (progress.current) progress.current.style.transform = 'scaleX(0)';
    const el = videos.current[current];
    if (el && el.readyState) el.currentTime = 0;
  }, [current]);
  useEffect(() => {
    const el = videos.current[current];
    if (!el || !active) return;
    let live = true,
      raf = 0;
    el.muted = true;
    const paint = () => {
      if (!live) return;
      if (progress.current && el.duration)
        progress.current.style.transform = 'scaleX(' + Math.min(1, el.currentTime / el.duration) + ')';
      raf = requestAnimationFrame(paint);
    };
    el.play()
      .then(paint)
      .catch(() => {
        if (live) {
          block(true);
          play(false);
        }
      });
    return () => {
      live = false;
      el.pause();
      cancelAnimationFrame(raf);
    };
  }, [active, current]);
  function advance(dir: number) {
    change((i) => (i + dir + films.length) % films.length);
  }
  return (
    <section
      className="feature"
      ref={region}
      aria-label="Featured watches"
      onTouchStart={(e) => {
        finger.current = [e.touches[0].clientX, e.touches[0].clientY];
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - finger.current[0],
          dy = e.changedTouches[0].clientY - finger.current[1];
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8) advance(dx > 0 ? -1 : 1);
      }}
    >
      {films.map((f, i) => (
        <div key={f.file} className={'film film-' + i + (current === i ? ' present' : '')} aria-hidden="true">
          <video
            ref={(el) => {
              videos.current[i] = el;
            }}
            poster={'/media/' + f.file + '.webp'}
            muted
            playsInline
            preload="none"
            disablePictureInPicture
            src={'/media/' + f.file + '.mp4'}
            onEnded={() => {
              if (i === current) advance(1);
            }}
            onError={() => {
              if (i === current) {
                block(true);
                play(false);
              }
            }}
          />
        </div>
      ))}
      <div className="feature-content wrap">
        <div className="hero-copy">
          <h1>
            Find your
            <br />
            first watch<span>.</span>
          </h1>
          <p>Pre-owned watches from £200 to £2,000.</p>
          <div className="actions">
            <a className="primary" href="/shop?budget=first&available=1">
              Shop watches <ArrowRight />
            </a>
            <a className="secondary" href={firstGuide}>
              First watch guide
            </a>
          </div>
        </div>
        <div className="reel-footer">
          <div className="film-controls" role="group" aria-label="Film controls">
            <button
              aria-label={playing ? 'Pause films' : 'Play films'}
              className="round playback"
              title={blocked ? 'Try playing again' : undefined}
              onClick={() => {
                if (blocked) videos.current[current]?.load();
                block(false);
                play(!playing);
              }}
            >
              {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <div className="segments">
              {films.map((f, i) => (
                <button
                  key={f.file}
                  aria-label={'Show ' + f.name}
                  aria-pressed={i === current}
                  onClick={() => change(i)}
                >
                  <span>{i === current && <span ref={progress} />}</span>
                </button>
              ))}
            </div>
          </div>
          <a key={clip.id} className="feature-link" href={watchUrl(clip)}>
            <span>
              {clip.name}
              <small>
                {status === 'Sold' ? 'Sold · ' : status === 'Reserved' ? 'Reserved · ' : ''}
                {clip.ref}
              </small>
            </span>
            <span className="round">
              <ArrowUpRight />
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}

function Arrivals({ data }: { data: PageData }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, set] = useState({ left: false, right: false });
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const check = () =>
      set({ left: el.scrollLeft > 2, right: el.scrollWidth > el.scrollLeft + el.clientWidth + 2 });
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    el.addEventListener('scroll', check, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', check);
    };
  }, [data.watches]);
  function scroll(by: number) {
    const el = track.current!;
    if (el.children.length < 2) return;
    el.scrollBy({
      left: by * (el.children[1].getBoundingClientRect().left - el.children[0].getBoundingClientRect().left),
    });
  }
  return (
    <section className="wrap block-space arrivals" aria-labelledby="arrival-title">
      <div className="title-row">
        <h2 id="arrival-title">Latest arrivals</h2>
        <div className="row-buttons">
          <a className="inline-link" href="/shop">
            View all watches <ArrowRight />
          </a>
          {(edges.left || edges.right) && (
            <>
              <button
                className="round"
                onClick={() => scroll(-1)}
                disabled={!edges.left}
                aria-label="Previous watches"
              >
                <ChevronLeft />
              </button>
              <button
                className="round"
                onClick={() => scroll(1)}
                disabled={!edges.right}
                aria-label="Next watches"
              >
                <ChevronRight />
              </button>
            </>
          )}
        </div>
      </div>
      {data.watches.length ? (
        <div className="arrivals-track" ref={track} aria-label="Latest watches" tabIndex={0}>
          {data.watches.map((w) => (
            <WatchCard key={w.id} watch={w} />
          ))}
        </div>
      ) : (
        <p>
          Looking for something specific?{' '}
          <a className="text-link" href="/source-a-watch">
            Tell us what you have in mind.
          </a>
        </p>
      )}
    </section>
  );
}
export default function Home({ data }: { data: PageData }) {
  return (
    <>
      <FilmReel data={data} />
      <Arrivals data={data} />
      <section className="budget-band">
        <div className="wrap">
          <h2>Shop by budget</h2>
          <PriceLinks />
        </div>
      </section>
      <section className="split-feature wrap block-space">
        <div className="editorial-image">
          <img
            loading="lazy"
            src="https://ixbkkswkemwvrukqfdaf.supabase.co/storage/v1/object/public/watch-images/catalogue/006c502e-b0df-4ee0-a274-6e3a64b84793.jpg"
            alt="TAG Heuer Aquaracer CAF7010 held in a white glove"
          />
        </div>
        <div className="split-copy">
          <p className="kicker">First watch guide</p>
          <h2>What makes a watch right for you?</h2>
          <p>
            Find a size that sits comfortably on your wrist, decide between quartz and automatic, and learn
            what to look for in the photos.
          </p>
          <a className="primary" href={firstGuide}>
            Read the guide <ArrowRight />
          </a>
        </div>
      </section>
      <div className="wrap">
        <CustomerReviews />
      </div>
      <section className="service-pair wrap">
        <a href="/sell-your-watch">
          <h2>
            Sell your watch <ArrowUpRight />
          </h2>
          <p>Send us a few photos for an initial valuation.</p>
        </a>
        <a href="/source-a-watch">
          <h2>
            Looking for a specific watch? <ArrowUpRight />
          </h2>
          <p>Give us your budget and the details you have in mind.</p>
        </a>
      </section>
    </>
  );
}
