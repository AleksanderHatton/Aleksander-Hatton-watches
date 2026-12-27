import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Download, Film } from 'lucide-react';
import { images, identity, watchUrl, enquiryUrl } from '../shared/catalogue';
import {
  conditionText,
  fitRows,
  reportDate,
  reportRef,
  scope,
  timingLabel,
  timingNote,
  timings,
  type ReportData,
} from '../shared/condition';
import type { Watch } from '../types';
import { RequestForm } from './ConditionReport';
import { supabase } from '../lib/supabase';

function PdfActions({ watch }: { watch: Watch }) {
  const [url, setUrl] = useState('');
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let alive = true,
      objectURL = '';
    setUrl('');
    fail(false);
    import('../lib/reportPdf')
      .then(async ({ createReport }) => {
        if (!alive) return;
        const pdf = await createReport(watch);
        if (alive) {
          objectURL = URL.createObjectURL(pdf);
          setUrl(objectURL);
        }
      })
      .catch(() => {
        if (alive) fail(true);
      });
    return () => {
      alive = false;
      if (objectURL) URL.revokeObjectURL(objectURL);
    };
  }, [watch, attempt]);
  if (failed)
    return (
      <button className="secondary wide" onClick={() => retry((n) => n + 1)}>
        Retry PDF
      </button>
    );
  if (!url) return <p role="status">Preparing your PDF…</p>;
  return (
    <div className="report-actions">
      <a className="primary wide" href={url} target="_blank" rel="noopener noreferrer">
        Open condition report <ArrowUpRight />
      </a>
      <a className="inline-link" href={url} download={'condition-report-' + reportRef(watch) + '.pdf'}>
        <Download /> Download PDF · 2 pages
      </a>
    </div>
  );
}

function Media({ data, refresh }: { data: ReportData; refresh: () => void }) {
  const { watch, videoUrl } = data,
    photos = images(watch);
  const [selected, select] = useState(videoUrl ? -1 : 0);
  const [failed, fail] = useState(false);
  return (
    <div className="report-media">
      <div className={'report-frame' + (selected === -1 ? ' showing-clip' : '')}>
        {selected === -1 && videoUrl ? (
          <video src={videoUrl} aria-label={identity(watch) + " condition video"} controls playsInline preload="metadata" onError={() => fail(true)} />
        ) : photos[selected] ? (
          <img src={photos[selected]} alt={identity(watch) + ' · photograph ' + (selected + 1)} />
        ) : (
          <img className="empty-mark" src="/brand/ahw.svg" alt="Aleksander Hatton Watches" />
        )}
      </div>
      {watch.hasVideo && (!videoUrl || (failed && selected === -1)) && (
        <p role="alert">
          Video unavailable.{' '}
          <button className="text-link" onClick={refresh}>
            Refresh access
          </button>
          {videoUrl && (
            <>
              {' '}
              or{' '}
              <a className="text-link" href={videoUrl} target="_blank" rel="noreferrer">
                open the original clip
              </a>
            </>
          )}
          .
        </p>
      )}
      <div className="thumbs">
        {videoUrl && (
          <button
            className="report-thumb"
            aria-label="Show condition video"
            aria-pressed={selected === -1}
            onClick={() => select(-1)}
          >
            <Film />
          </button>
        )}
        {photos.map((src, i) => (
          <button
            key={src}
            aria-label={'Show photograph ' + (i + 1)}
            aria-pressed={selected === i}
            onClick={() => select(i)}
          >
            <img src={src} alt="" loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  );
}

function UnlockedReport({ data, refresh }: { data: ReportData; refresh: () => void }) {
  const { watch: w } = data,
    r = w.report || {};
  const lines = [
    ['Condition', w.condition],
    ['Inspection', r.inspectionStatus],
    ['Inspected on', reportDate(r.inspectionDate)],
    ['Inspected at', r.inspectedAt],
    ['Supplied with', scope(w)],
    ['Pressure test', r.pressureTest],
    ...fitRows(w),
  ].filter(([, v]) => v);
  return (
    <>
      <header className="report-heading">
        <div>
          <span className="report-label">{reportRef(w)} &nbsp; / &nbsp; Condition report</span>
          <h1>
            {w.brand} {w.model}
          </h1>
          <p>{[w.reference, w.year, w.movement].filter(Boolean).join('  ·  ')}</p>
        </div>
        <a className="inline-link" href={enquiryUrl('contact', w)}>
          Ask about this watch <ArrowUpRight />
        </a>
      </header>
      <div className="report-layout">
        <Media data={data} refresh={refresh} />
        <aside>
          <div className="report-aside-head">
            <img src="/brand/watch.svg" width={36} height={36} alt="" />
            <h2>At a glance</h2>
          </div>
          <dl className="specs">
            {lines.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <PdfActions watch={w} />
        </aside>
      </div>
      <div className="report-notes">
        <div>
          <h2>Condition</h2>
          <p>{conditionText(w)}</p>
          {r.observations && (
            <>
              <h3>Observations</h3>
              <p>{r.observations}</p>
            </>
          )}
          {r.scope && (
            <>
              <h3>Accessories</h3>
              <p>{r.scope}</p>
            </>
          )}
        </div>
        <div>
          {timings.some(([k]) => r[k]) && (
            <>
              <h2>Timekeeping</h2>
              <dl className="report-readings">
                {timings.map(([key, label, unit]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      {timingLabel(key, r[key])} <small>{r[key] && unit}</small>
                    </dd>
                  </div>
                ))}
              </dl>
              <p>{timingNote(r)}</p>
            </>
          )}
          <h2>Service history</h2>
          <p>{w.serviceNotes || 'No service history recorded for this listing.'}</p>
          {w.warrantyNotes && (
            <>
              <h3>Warranty</h3>
              <p>{w.warrantyNotes}</p>
            </>
          )}
          <a className="inline-link" href={watchUrl(w)}>
            View full listing <ArrowRight />
          </a>
        </div>
      </div>
    </>
  );
}

export default function ReportPage({ id }: { id: string }) {
  const [data, setData] = useState<ReportData | null>(null);
  const [state, set] = useState('loading');
  const [attempt, refresh] = useState(0);
  useEffect(() => {
    let alive = true;
    set('loading');
    setData(null);
    (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!alive) return;
      const response = await fetch('/api/condition/' + id, {
          mode: 'same-origin', redirect: 'error',
        cache: 'no-store',
        headers: session ? { Authorization: 'Bearer ' + session.access_token } : {},
      });
      if (!alive) return;
      if (response.status === 401) return set('locked');
      if (response.status === 404) return set('missing');
      if (!response.ok) throw new Error();
      const report: ReportData = await response.json();
      if (alive) {
        setData(report);
        set('ready');
      }
    })().catch(() => {
      if (alive) set('error');
    });
    return () => {
      alive = false;
    };
  }, [attempt, id]);
  const retry = () => refresh((n) => n + 1);
  return (
    <article className="condition-page">
      <a className="inline-link" href={watchUrl({ id })}>
        <ArrowLeft /> Back to listing
      </a>
      {data ? (
        <UnlockedReport data={data} refresh={retry} />
      ) : (
        <div className="report-gate">
          <img width={48} height={48} src="/brand/watch.svg" alt="" />
          <h1>Condition report</h1>
          {state === 'loading' && <p role="status">Opening the report…</p>}
          {state === 'locked' && <RequestForm id={id} onGranted={retry} />}
          {state === 'missing' && (
            <p>
              This listing is no longer available.{' '}
              <a className="text-link" href="/shop">
                Browse watches
              </a>
            </p>
          )}
          {state === 'error' && (
            <p role="alert">
              We couldn’t load the report.{' '}
              <button className="text-link" onClick={retry}>
                Try again
              </button>
            </p>
          )}
        </div>
      )}
    </article>
  );
}
