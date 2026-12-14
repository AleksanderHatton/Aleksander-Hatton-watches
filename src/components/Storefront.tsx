import React from 'react';
import type { PageData } from '../shared/catalogue';
import { brandUrl, films, watchUrl, firstGuide } from '../shared/catalogue';
import { buyingBrands, guides, policies } from '../shared/content';
import type { Watch } from '../types';
import { CONTACT_EMAIL, CONTACT_PHONE_DISPLAY, CONTACT_PHONE_TEL, WHATSAPP_URL } from '../lib/contact';
import { ArrowLeft, ArrowRight, ArrowUpRight, Plus } from 'lucide-react';
import ShopShell, { PriceLinks } from './ShopShell';
import Home from './Home';
import { Catalogue, Product } from './Watches';

function Guides({ article }: { article?: string }) {
  if (!article)
    return (
      <>
        <div className="intro">
          <h1>Watch guides</h1>
          <p>Start with fit, price and the details that matter when you buy pre-owned.</p>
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
  const example = films[1];
  return (
    <article className="reading">
      <a className="inline-link" href="/watch-guides">
        <ArrowLeft /> Watch guides
      </a>
      <h1>{g.title}</h1>
      <p className="standfirst">{g.summary}</p>
      {g.sections.map(([title, text], i) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{text}</p>
          {firstGuide.endsWith('/' + article) && i === 0 && <PriceLinks />}
          {firstGuide.endsWith('/' + article) && i === 3 && (
            <figure className="inline-film">
              <video
                playsInline
                controls
                muted
                preload="none"
                aria-label={example.name + ' dial details'}
                src={'/media/' + example.file + '.mp4'}
                poster={'/media/' + example.file + '.webp'}
              />
              <figcaption>
                <a className="inline-link" href={watchUrl(example)}>
                  {example.name} · {example.ref} <ArrowUpRight />
                </a>
              </figcaption>
            </figure>
          )}
        </section>
      ))}
      <div className="actions">
        <a className="primary" href="/shop">
          Shop watches <ArrowRight />
        </a>
        <a className="secondary" href="/contact">
          Ask a question
        </a>
      </div>
    </article>
  );
}

function SellInfo({ type }: { type?: string }) {
  const brand = type && buyingBrands[type];
  return (
    <div className="after-form">
      {brand && (
        <>
          <h2>Selling a {brand.name}</h2>
          <p>
            We consider {brand.models}. {brand.detail}
          </p>
          <a className="inline-link" href={brandUrl(brand.name)}>
            Browse {brand.name} <ArrowRight />
          </a>
        </>
      )}
      <details>
        <summary>
          What affects the offer? <Plus />
        </summary>
        <p>
          We look at the model, condition, originality, bracelet length, included items, service history and
          demand. Tell us about known faults, repairs and replacement parts. We can consider non-running
          watches too. We may not be able to make an offer on every watch.
        </p>
      </details>
      <details>
        <summary>
          What if I don’t know the reference? <Plus />
        </summary>
        <p>
          Leave it blank and include clear photos. Our{' '}
          <a className="text-link" href="/watch-guides/find-your-watch-reference">
            reference guide
          </a>{' '}
          explains where to look.
        </p>
      </details>
      <details>
        <summary>
          When should I send my watch? <Plus />
        </summary>
        <p>
          Wait for us to agree transport and inspection with you. An estimate from photographs is provisional.
          We confirm any final offer with you after inspection and agree how you’ll be paid.
        </p>
      </details>
      <div className="policy-links">
        {Object.entries(buyingBrands).map(([key, b]) => (
          <a href={'/sell-your-watch/' + key} key={key}>
            Sell your {b.name}
          </a>
        ))}
      </div>
    </div>
  );
}
type Props = {
  data: PageData;
  onBuy?: (w: Watch) => void;
  form?: React.ReactNode;
  account?: React.ReactNode;
  contactForm?: React.ReactNode;
};
function Content({ data, onBuy, form, account, contactForm }: Props) {
  const r = data.route;
  if (data.status === 503)
    return (
      <div className="intro">
        <h1>Our catalogue is temporarily unavailable</h1>
        <p>
          Please refresh in a moment, or{' '}
          <a className="text-link" href={'mailto:' + CONTACT_EMAIL}>
            email us
          </a>{' '}
          about a watch.
        </p>
      </div>
    );
  if (r.kind === 'home') return <Home data={data} />;
  if (r.kind === 'catalogue') return <Catalogue data={data} />;
  if (r.kind === 'product' && data.watch) return <Product key={data.watch.id} data={data} onBuy={onBuy} />;
  if (r.kind === 'guides' || r.kind === 'guide') return <Guides article={r.key} />;
  if (r.kind === 'policy') {
    const policy = policies[r.key!];
    return (
      <article className="reading">
        <h1>{policy.title}</h1>
        {policy.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <a href="/contact" className="inline-link">
          Contact us <ArrowRight />
        </a>
      </article>
    );
  }
  if (r.kind === 'account' || r.kind === 'admin')
    return <div className="account-page">{account || <p>Checking your account…</p>}</div>;
  if (r.kind === 'about')
    return (
      <section className="split-feature about">
        <div className="split-copy">
          <p className="kicker">About us</p>
          <h1>Aleksander Hatton Watches</h1>
          <p>
            We’re an independent watch dealer in Sheffield. We buy, sell and source pre-owned watches, with a
            focus on pieces between £200 and £2,000.
          </p>
          <p>
            You can start with a budget and a wrist measurement. We’ll help you work out what fits, explain
            the condition and show you exactly what comes with each watch.
          </p>
          <div className="actions">
            <a className="primary" href="/contact">
              Talk to us <ArrowRight />
            </a>
            <a className="secondary" href="/sold-watches">
              Sold archive
            </a>
          </div>
        </div>
        <div className="editorial-image">
          <img
            src="https://ixbkkswkemwvrukqfdaf.supabase.co/storage/v1/object/public/watch-images/catalogue/b0bffa7a-b9d2-4b78-9ce3-02ab552bbe39.jpg"
            alt="TAG Heuer Carrera CV2014 held in a white glove"
          />
        </div>
      </section>
    );
  if (['sell', 'source', 'contact'].includes(r.kind)) {
    const contact = r.kind === 'contact',
      sell = r.kind === 'sell';
    const title = contact
      ? 'Get in touch'
      : sell
        ? 'Sell your ' + (r.key ? buyingBrands[r.key].name : 'watch')
        : 'Source a watch';
    return (
      <div className="enquiry-layout">
        <aside>
          <h1>{title}</h1>
          <p>
            {contact
              ? 'Choosing between two watches or wondering about the fit? Speak to us directly.'
              : sell
                ? 'Send a few details and photos for a free initial valuation. We’ll discuss an estimate with you before arranging an inspection.'
                : 'Tell us which watch you’re looking for and what you’d like to spend. We’ll discuss your options before you commit to anything.'}
          </p>
          <div className="contact-options">
            <a href={WHATSAPP_URL}>
              WhatsApp <ArrowUpRight />
            </a>
            <a href={'mailto:' + CONTACT_EMAIL}>
              {CONTACT_EMAIL} <ArrowUpRight />
            </a>
            <a href={CONTACT_PHONE_TEL}>
              {CONTACT_PHONE_DISPLAY} <ArrowUpRight />
            </a>
          </div>
          {contact && (
            <>
              <p className="hint">
                Based in Sheffield. Please arrange any collection or delivery with us first.
              </p>
              {data.business?.address && (
                <p className="hint preserve-lines">
                  Business correspondence
                  <br />
                  {data.business.address}
                </p>
              )}
            </>
          )}
        </aside>
        <div className="enquiry-form">
          {(contact ? contactForm : form) || (
            <p>
              Enable JavaScript to use this form or email{' '}
              <a href={'mailto:' + CONTACT_EMAIL}>{CONTACT_EMAIL}</a>.
            </p>
          )}
          {sell && <SellInfo type={r.key} />}
        </div>
      </div>
    );
  }
  return (
    <div className="intro">
      <h1>Page not found</h1>
      <p>That link doesn’t match an available page.</p>
      <a className="primary" href="/shop">
        Browse watches <ArrowRight />
      </a>
    </div>
  );
}
export default function Storefront(props: Props) {
  return (
    <ShopShell data={props.data}>
      <Content {...props} />
    </ShopShell>
  );
}
