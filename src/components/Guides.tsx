import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Plus } from 'lucide-react';
import { watchFilms, careGuide, firstGuide, slug } from '../shared/catalogue';
import { guides } from '../shared/content';
import { PriceLinks } from './ShopShell';

const choices = [
  {
    title: 'Chronograph',
    details: '42 mm · Hand-wound · Shown on a strap',
    copy: 'The Speedmaster Professional has a built-in stopwatch. The two pushers beside the crown start, stop and reset it. This Moonwatch needs winding by hand, so it suits someone who enjoys that morning ritual.',
  },
  {
    title: 'Everyday',
    details: 'Automatic · Steel bracelet · Date at six',
    copy: 'Three hands and a date window make the Conquest easy to read at a glance. The blue dial catches the light as you move. Try this style if you want one watch that works with a shirt or a sweatshirt.',
  },
  {
    title: 'Sport',
    details: '43 mm · Automatic · Steel bracelet',
    copy: 'The Formula 1 Calibre 5 has a bold minute scale around the dial and a red tip on the seconds hand. Its wide case and steel bracelet have more presence on the wrist. Check how the lugs sit before choosing a larger size.',
  },
];

function CompareModels() {
  const [idx, choose] = useState(1);
  const f = watchFilms[idx],
    choice = choices[idx];
  return (
    <div className="demo">
      <div className="options" role="group" aria-label="Compare watch styles">
        {choices.map((item, i) => (
          <button key={item.title} type="button" aria-pressed={i === idx} onClick={() => choose(i)}>
            {item.title}
          </button>
        ))}
      </div>
      <figure key={f.file} className="model-example">
        <video
          playsInline
          controls
          muted
          preload="none"
          aria-label={'Photographic close-up of the ' + f.name}
          src={'/media/' + f.file + '.mp4'}
          poster={'/media/' + f.file + '.webp'}
        />
        <figcaption aria-live="polite">
          <div className="model-title">
            <h3>{f.name}</h3>
            <span>{f.caption}</span>
          </div>
          <strong>{choice.details}</strong>
          <p>{choice.copy}</p>
          <small>Shown for comparison. Each listing has photos of the individual watch for sale.</small>
        </figcaption>
      </figure>
    </div>
  );
}

function WristFit() {
  const [diameter, size] = useState(38);
  const [width, measure] = useState(55);
  return (
    <div className="fit-demo demo">
      <svg
        className="fit-view"
        viewBox="0 0 132 84"
        role="img"
        aria-label={diameter + ' mm watch on a wrist ' + width + ' mm across'}
      >
        <defs>
          <linearGradient id="strap" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#636765" />
            <stop offset=".22" stopColor="#242725" />
            <stop offset=".83" stopColor="#232623" />
            <stop offset="1" stopColor="#575b59" />
          </linearGradient>
          <linearGradient id="steel" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#787870" />
            <stop offset=".32" stopColor="#fafaf7" />
            <stop offset=".6" stopColor="#97998f" />
            <stop offset="1" stopColor="#f8f8f6" />
          </linearGradient>
        </defs>
        <rect x="-8" y={42 - width / 2} width="148" height={width} fill="#d6b095" rx="8" />
        <g transform={'translate(66 42) scale(' + diameter / 38 + ')'}>
          <rect x="-10" y="-37" rx="4" width="20" height="74" fill="url(#strap)" />
          <path d="M-8.2 -35V35M8.2 -35V35" stroke="#aa9e8e" strokeWidth=".32" strokeDasharray="1 1" />
          <rect x="17" y="-2.5" width="4.6" height="5" fill="url(#steel)" rx=".8" />
          {[-1, 1].map((d) => (
            <g key={d} transform={'scale(' + d + ' 1)'}>
              <path d="M8.9 -22.8H11.5L15 -11V11L11.5 22.8H8.9Z" fill="url(#steel)" />
            </g>
          ))}
          <circle r="19" fill="url(#steel)" stroke="#62615c" strokeWidth=".22" />
          <circle r="17" fill="#242724" />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d="M0 -15.6V-13.2"
              transform={'rotate(' + i * 30 + ')'}
              stroke="#f5f5f1"
              strokeWidth={i % 3 === 0 ? 1 : 0.5}
            />
          ))}
          <path d="M-7 -4L0 0L10 -6" stroke="#f7f7f0" strokeLinecap="round" strokeWidth="1.65" fill="none" />
          <circle r="1.3" fill="#d3ad74" />
        </g>
        <path
          d={'M110 ' + (42 - width / 2) + 'h6m-3 0v' + width + 'm-3 0h6'}
          stroke="#60442b"
          strokeWidth=".46"
        />
      </svg>
      <label>
        Case diameter <output>{diameter} mm</output>
        <input
          type="range"
          min={28}
          max={46}
          value={diameter}
          aria-valuetext={diameter + ' millimetres'}
          onChange={(e) => size(Number(e.target.value))}
        />
      </label>
      <label>
        Width across your wrist <output>{width} mm</output>
        <input
          type="range"
          min={40}
          max={75}
          value={width}
          aria-valuetext={width + ' millimetres'}
          onChange={(e) => measure(Number(e.target.value))}
        />
      </label>
      <small>
        Measure straight across the flat top of your wrist with a ruler. This is a proportion guide. The ends
        of the case, called lugs, vary by model.
      </small>
    </div>
  );
}

function ServiceExample() {
  const [years, setYears] = useState(7);
  const [cost, setCost] = useState(350);
  return (
    <div className="demo cost-demo">
      <span className="kicker">A Longines example</span>
      <div aria-live="polite" className="per-month">
        £{(cost / (years * 12)).toFixed(2)} <span>a month</span>
      </div>
      <p>
        Putting this aside for {years} years would cover about £{cost} for one full service.
      </p>
      <label>
        Type of mechanical watch
        <select value={cost} onChange={(e) => setCost(Number(e.target.value))}>
          <option value={350}>Two or three hands · £350</option>
          <option value={460}>Chronograph · £460</option>
        </select>
      </label>
      <label>
        Time to save <output>{years} years</output>
        <input
          type="range"
          min={6}
          max={8}
          value={years}
          aria-valuetext={years + ' years'}
          onChange={(e) => setYears(Number(e.target.value))}
        />
      </label>
      <small>
        This is a savings example using{' '}
        <a
          href="https://www.longines.com/en-gb/customer-service/services/maintenance-prices"
          target="_blank"
          rel="noopener noreferrer"
        >
          Longines UK prices
        </a>{' '}
        checked in December 2026. There’s no monthly fee. Estimates vary by model. Prices can change and
        shipping or extra parts may cost more.
      </small>
    </div>
  );
}

function Extra({ section }: { section: string }) {
  switch (section) {
    case 'Pick a style you’ll wear':
      return <CompareModels />;
    case 'Quartz or automatic?':
      return (
        <div className="movement-compare">
          <div>
            <h3>Quartz</h3>
            <strong>Best for occasional wear</strong>
            <p>
              Usually battery powered. Leave it in a drawer for a week and it should still show the right
              time. A good choice if you rotate watches or want minimal upkeep.
            </p>
          </div>
          <div>
            <h3>Automatic</h3>
            <strong>Best if you enjoy the mechanics</strong>
            <p>
              Your wrist winds a spring as you move. Wear it most days and it can keep going. After a few days
              off, you may need to wind it and set the time again.
            </p>
          </div>
        </div>
      );
    case 'Find a comfortable size':
      return (
        <>
          <WristFit />
          <p>
            For bracelet fit, wrap a strip of paper around your wrist, mark where the ends meet and measure
            the length. Send us that number and we can check the bracelet and spare links.
          </p>
        </>
      );
    case 'Decide what you want to spend':
      return <PriceLinks />;
    case 'Compare two listings':
      return (
        <>
          <ul className="guide-checks">
            <li>
              <b>Reference.</b> Check the exact version, including dial colour and size.{' '}
              <a href="/watch-guides/find-your-watch-reference">Find the reference</a>
            </li>
            <li>
              <b>Condition.</b> Zoom in on the glass, edges and clasp. A hairline on a clasp matters less than
              a chip in the glass. <a href="/watch-guides/pre-owned-watch-condition">Compare condition</a>
            </li>
            <li>
              <b>Extras.</b> Papers usually means the original guarantee card or booklet. Ask separately about
              spare links and service receipts.
            </li>
          </ul>
          <a className="next-reading" href={careGuide}>
            How much will it cost to own? <ArrowUpRight />
          </a>
        </>
      );
    case 'Will it need a service every year?':
      return (
        <aside className="tip">
          <b>Start with the last service date.</b> If a watch was serviced two years ago, those two years
          count. If the history is unclear, ask us what’s known before you decide. It may need attention
          sooner.
        </aside>
      );
    case 'What does a service cost?':
      return (
        <>
          <ServiceExample />
          <p>
            For comparison, Longines UK lists £90 for a partial service on a standard two or three hand quartz
            watch with a calendar. That includes a battery replacement. If you only need a battery, ask for a
            price for that job and a seal check.
          </p>
        </>
      );
    case 'When to ask for help':
      return (
        <div className="care-references">
          <h3>Manufacturer guidance</h3>
          <a
            href="https://www.longines.com/en-gb/customer-service/services"
            target="_blank"
            rel="noopener noreferrer"
          >
            Longines servicing <ArrowUpRight />
          </a>
          <a
            href="https://www.tagheuer.com/gb/en/service/complete-service.html"
            target="_blank"
            rel="noopener noreferrer"
          >
            TAG Heuer servicing <ArrowUpRight />
          </a>
          <a
            href="https://faq.tagheuer.com/articles/en_US/FAQ/When-should-I-have-my-watch-polished/"
            target="_blank"
            rel="noopener noreferrer"
          >
            TAG Heuer on polishing <ArrowUpRight />
          </a>
        </div>
      );
    default:
      return null;
  }
}

export default function Guides({ article }: { article?: string }) {
  if (!article)
    return (
      <>
        <div className="intro">
          <h1>Watch guides</h1>
          <p>Choose your first watch and learn how to look after it.</p>
        </div>
        <div className="guide-list">
          {Object.entries(guides).map(([key, g]) => (
            <a href={'/watch-guides/' + key} key={key}>
              <span>
                <h2>{g.title}</h2>
                <p>{g.summary}</p>
              </span>
              <ArrowUpRight />
            </a>
          ))}
        </div>
      </>
    );
  const g = guides[article];
  const main = article === 'owning-a-watch' || article === 'your-first-watch';
  const jumps = g.sections.map(([heading]) => (
    <a key={heading} href={'#' + slug(heading)}>
      {heading}
    </a>
  ));
  return (
    <div className={main ? 'guide-layout' : ''}>
      {main && (
        <aside className="guide-aside">
          <a href="/watch-guides" className="inline-link">
            <ArrowLeft />
            Watch guides
          </a>
          <nav aria-label="In this guide">{jumps}</nav>
        </aside>
      )}
      <article className="reading story">
        <a href="/watch-guides" className="inline-link back">
          <ArrowLeft /> Watch guides
        </a>
        <h1>{g.title}</h1>
        <p className="standfirst">{g.summary}</p>
        {main && (
          <details className="jump-list">
            <summary>
              In this guide <Plus />
            </summary>
            <nav>{jumps}</nav>
          </details>
        )}
        {g.sections.map(([title, text]) => (
          <section id={slug(title)} key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
            {main && <Extra section={title} />}
          </section>
        ))}
        <div className="actions">
          <a className="primary" href="/shop">
            Shop watches <ArrowRight />
          </a>
          <a className="secondary" href="/contact">
            Ask a question
          </a>
          {article !== 'your-first-watch' && (
            <a className="inline-link" href={firstGuide}>
              First watch guide <ArrowUpRight />
            </a>
          )}
        </div>
      </article>
    </div>
  );
}
