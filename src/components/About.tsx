import React from 'react';
import { ArrowRight } from 'lucide-react';
import { firstGuide } from '../shared/catalogue';
import { founder } from '../shared/content';

export default function About() {
  return (
    <article className="about">
      <header className="founder">
        <div className="founder-name">
          <p className="kicker">{founder.jobTitle}</p>
          <h1>{founder.name}</h1>
        </div>
        <div className="founder-story">
          <p>
            Leo began buying and selling watches while studying at the University of Sheffield. He founded
            Aleksander Hatton Watches to help first-time buyers find a pre‑owned watch at a fair price,
            without the uncertainty of an online auction.
          </p>
          <p>
            Today, Leo oversees the selection, inspection and pricing of each watch. He works directly with
            buyers to compare models, explain differences in condition and advise on fit and servicing.
          </p>
          <div className="actions">
            <a className="primary" href="/contact">
              Get in touch <ArrowRight aria-hidden="true" />
            </a>
            <a className="secondary" href="/shop">
              Shop watches
            </a>
          </div>
        </div>
      </header>

      <section className="behind-scenes" aria-labelledby="behind-title">
        <h2 id="behind-title">Behind the scenes</h2>
        <div className="about-work">
          <section>
            <div className="work-photo">
              <img
                src="/media/camera-desk.webp"
                alt="Canon EOS R with an RF 50mm F1.8 STM lens"
                width="1600"
                height="1200"
                loading="lazy"
              />
            </div>
            <h3>Marketing &amp; Photography</h3>
            <p>
              A blue dial can look almost black indoors. From the first photo you see on social media to the
              close-ups in each listing, we show you how the light catches the dial and where the watch shows
              signs of wear.
            </p>
            <a className="inline-link" href="/sold-watches">
              Explore the sold archive <ArrowRight aria-hidden="true" />
            </a>
          </section>
          <section>
            <div className="work-photo">
              <img
                className="tool-stand"
                src="/media/watch-bench.webp"
                alt="Bergeon watchmaker’s screwdrivers on a rotating stand"
                width="1500"
                height="2000"
                loading="lazy"
              />
            </div>
            <h3>Watch Buying &amp; Sales</h3>
            <p>
              Two watches with the same model number can be worth different amounts. We look at the condition,
              service history and what comes with each one, then explain how those details affect the price.
            </p>
            <a className="inline-link" href="/sell-your-watch">
              Sell your watch <ArrowRight aria-hidden="true" />
            </a>
          </section>
        </div>
      </section>

      <aside className="about-guide" aria-labelledby="about-guide-title">
        <img src="/media/speedmaster.webp" alt="" width="1728" height="864" loading="lazy" />
        <div>
          <h2 id="about-guide-title">Choosing your first watch?</h2>
          <p>Compare styles, check the fit and see what it costs to look after a watch.</p>
          <a className="primary" href={firstGuide}>
            First watch guide <ArrowRight aria-hidden="true" />
          </a>
        </div>
      </aside>
    </article>
  );
}
