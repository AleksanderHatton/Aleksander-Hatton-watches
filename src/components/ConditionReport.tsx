import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, FileText, Play } from 'lucide-react';
import { images } from '../shared/catalogue';
import { reportUrl } from '../shared/condition';
import type { Watch } from '../types';
import { Modal } from './ShopShell';

export function RequestCard({
  watch,
  open,
  teaser = false,
}: {
  watch: Watch;
  open: () => void;
  teaser?: boolean;
}) {
  const title = watch.hasVideo ? 'Request video & report' : 'Request condition report';
  return (
    <button
      type="button"
      onClick={open}
      className={'report-card' + (teaser ? ' report-teaser' : '')}
      data-focus={teaser || undefined}
    >
      <span className="report-icon">{watch.hasVideo ? <Play fill="currentColor" /> : <FileText />}</span>
      <span>
        {teaser && <small>A closer look</small>}
        <strong>{title}</strong>
        <span>
          {watch.hasVideo
            ? 'Condition video and two-page PDF'
            : 'Two-page PDF with photos and condition notes'}
        </span>
      </span>
      <ArrowUpRight />
    </button>
  );
}

export function RequestForm({ id, watch, onGranted }: { id: string; watch?: Watch; onGranted: () => void }) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  return (
    <form
      className="report-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (pending) return;
        setPending(true);
        setError('');
        const fields = new FormData(e.currentTarget);
        try {
          const response = await fetch('/api/condition/' + id, {
            mode: 'same-origin', redirect: 'error',
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: fields.get('email'), company: fields.get('company') }),
          });
          const data = await response.json();
          if (!response.ok || !data.ok) throw new Error(data.error || 'Please try again.');
          onGranted();
        } catch (err) {
          setError(
            err instanceof Error && err.name === 'Error'
              ? err.message
              : 'Unable to open this report. Please try again.',
          );
          setPending(false);
        }
      }}
    >
      {watch && (
        <div className="request-watch">
          {images(watch)[0] && <img src={images(watch)[0]} alt="" />}
          <div>
            <strong>
              {watch.brand} {watch.model}
            </strong>
            <span>{[watch.reference, watch.year].filter(Boolean).join(' · ')}</span>
          </div>
        </div>
      )}
      <p>
        Enter your email to open {watch?.hasVideo ? 'the video and report' : 'the report'} here on the
        website. No account or inbox check needed.
      </p>
      <label>
        Email address
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={319}
          placeholder="you@example.com"
          data-focus
        />
      </label>
      <div hidden aria-hidden="true">
        <input tabIndex={-1} name="company" autoComplete="off" />
      </div>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary wide" disabled={pending}>
        {pending ? 'Opening…' : watch?.hasVideo ? 'View video & report' : 'View condition report'}{' '}
        <ArrowRight />
      </button>
      <small>
        We record your email and the watch you requested. You won’t be added to a mailing list.{' '}
        <a className="text-link" href="/policies/privacy">
          Privacy
        </a>
      </small>
    </form>
  );
}
export function RequestDialog({ watch, close }: { watch: Watch; close: () => void }) {
  return (
    <Modal
      title={watch.hasVideo ? 'Video & condition report' : 'Condition report'}
      styleName="report-dialog"
      close={close}
    >
      <RequestForm id={watch.id} watch={watch} onGranted={() => window.location.assign(reportUrl(watch))} />
    </Modal>
  );
}
