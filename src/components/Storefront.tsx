import React from 'react';
import type { PageData } from '../shared/catalogue';
import { brandUrl } from '../shared/catalogue';
import { buyingBrands, policies } from '../shared/content';
import type { Watch } from '../types';
import { CONTACT_EMAIL, CONTACT_PHONE_DISPLAY, CONTACT_PHONE_TEL, WHATSAPP_URL } from '../lib/contact';
import { ArrowRight, ArrowUpRight, Plus } from 'lucide-react';
import Guides from './Guides';
import About from './About';
import ShopShell from './ShopShell';
import Home from './Home';
import { Catalogue, Product } from './Watches';

function PhotographyCredits() {
  const shareAlike = <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>;
  return (
    <div className="photo-rights">
      <section>
        <h2>First watch guide photograph</h2>
        <p>
          Olaf Köster photographed the{' '}
          <a href="https://commons.wikimedia.org/wiki/File:Oris_Aquis_Depth_Gauge.jpeg">Oris Aquis Depth Gauge</a>{' '}
          for Oris. The original and our resized WebP versions are available under{' '}
          <a href="https://creativecommons.org/licenses/by-sa/3.0/de/deed.en">CC BY-SA 3.0 DE</a>.
        </p>
      </section>
      <section>
        <h2>Behind the scenes</h2>
        <p>
          Anastassia Anufrieva photographed the{' '}
          <a href="https://unsplash.com/photos/ZYV7fSpeffI">Canon EOS R</a>. The photograph is available
          under the <a href="https://unsplash.com/license">Unsplash Licence</a>.
        </p>
        <p>
          Whispyhistory photographed the{' '}
          <a href="https://commons.wikimedia.org/wiki/File:Bergeon_rotating_screwdrivers_for_watches.jpg">
            Bergeon screwdriver set
          </a>{' '}
          and released the photograph under{' '}
          <a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>.
        </p>
      </section>
      <section>
        <h2>Omega Speedmaster Professional</h2>
        <p>
          Daniel Zimmermann photographed the same Moonwatch in{' '}
          <a href="https://commons.wikimedia.org/wiki/File:Classic_Speedy_(24067321725).jpg">
            Classic Speedy
          </a>
          , <a href="https://commons.wikimedia.org/wiki/File:Moonwatch_(24023224706).jpg">Moonwatch</a> and{' '}
          <a href="https://commons.wikimedia.org/wiki/File:Speedmaster_(23456608783).jpg">Speedmaster</a>. The
          photographs and our edit are available under{' '}
          <a href="https://creativecommons.org/licenses/by/2.0/">CC BY 2.0</a>.
        </p>
      </section>
      <section>
        <h2>Longines Conquest</h2>
        <p>
          EMore98 photographed{' '}
          <a href="https://commons.wikimedia.org/wiki/File:Longines_Conquest_2024.jpg">
            Longines Conquest 2024
          </a>
          . The photograph and our edit are available under {shareAlike}.
        </p>
      </section>
      <section>
        <h2>TAG Heuer Formula 1</h2>
        <p>
          사나운 photographed the{' '}
          <a href="https://commons.wikimedia.org/wiki/File:Tag_Heuer_Formula_1_Calibre_5_Automatic_(WAZ2011.BA0842).jpg">
            TAG Heuer Formula 1 Calibre 5 Automatic (WAZ2011.BA0842)
          </a>
          . The photograph and our edit are available under {shareAlike}.
        </p>
      </section>
      <section>
        <h2>Heading out</h2>
        <p>
          Our separate lifestyle film combines a watch strap close-up by{' '}
          <a href="https://www.pexels.com/video/person-removing-a-watch-on-the-wrist-6328385/">kaboompics</a>{' '}
          with street scenes by{' '}
          <a href="https://www.pexels.com/video/man-walking-while-looking-at-his-watch-5636185/">
            Ono Kosuki
          </a>{' '}
          and{' '}
          <a href="https://www.pexels.com/video/man-walking-outside-a-building-3206296/">cottonbro studio</a>.
          We edited and retimed the clips under the{' '}
          <a href="https://www.pexels.com/license/">Pexels licence</a>.
        </p>
        <p>
          Aleksander Hatton Watches is an independent dealer. No endorsement by the brands, photographers or
          people pictured is implied.
        </p>
      </section>
    </div>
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
  reportPage?: React.ReactNode;
};
function Content({ data, onBuy, form, account, contactForm, reportPage }: Props) {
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
  if (r.kind === 'condition') return reportPage || <p role="status">Opening the report…</p>;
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
        {data.googleCustomerReviews && r.key === 'privacy' && (
          <p>
            We use Google Customer Reviews to ask about your shopping experience. When we show the invitation
            after verifying payment, Google receives your order email, order reference, delivery country and
            estimated delivery date. This happens before you choose. We record when the invitation is offered
            to avoid showing it twice. If you opt in, Google may email you after the estimated delivery date.
            Taking part is optional and has no effect on your order or support.
            {' '}<a className="text-link" href="https://policies.google.com/privacy">Google’s privacy policy</a>
          </p>
        )}
        {data.googleCustomerReviews && r.key === 'cookie' && (
          <p>
            A secure first-party cookie lets us check that this browser started the Stripe payment before
            we show the confirmation. It holds a signed code for up to an hour. Google supplies the
            optional review invitation on the verified confirmation page.
          </p>
        )}
        {r.key === 'photography' && <PhotographyCredits />}
        <a href="/contact" className="inline-link">
          Contact us <ArrowRight />
        </a>
      </article>
    );
  }
  if (r.kind === 'account' || r.kind === 'admin')
    return <div className="account-page">{account || <p>Checking your account…</p>}</div>;
  if (r.kind === 'about') return <About />;
  if (['sell', 'contact'].includes(r.kind)) {
    const contact = r.kind === 'contact',
      sell = r.kind === 'sell';
    const title = contact ? 'Get in touch' : 'Sell your ' + (r.key ? buyingBrands[r.key].name : 'watch');
    return (
      <div className="enquiry-layout">
        <aside>
          <h1>{title}</h1>
          <p>
            {contact
              ? 'Choosing between two watches or wondering about the fit? Speak to us directly.'
              : 'Send a few details and photos for a free initial valuation. We’ll discuss an estimate with you before arranging an inspection.'}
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
