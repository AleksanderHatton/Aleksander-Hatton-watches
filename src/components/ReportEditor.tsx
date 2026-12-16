import React, { useEffect, useState } from 'react';
import { FileText, Film, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { supabase } from '../lib/supabase';
import {
  dimensions,
  fittings,
  statuses,
  timings,
  clipLimit,
  videoTypes,
  videoBucket,
  reportUrl,
  type ConditionDetails,
} from '../shared/condition';

export function selectClip(file: File) {
  if (!Object.hasOwn(videoTypes, file.type)) throw new Error('Choose an MP4, WebM or MOV video.');
  if (!file.size || file.size > clipLimit) throw new Error('Choose a video up to 50 MB.');
  return file;
}

// Send directly to the private Storage bucket in resumable chunks. Never proxy
// a large video through a Netlify Function or add it to the photo gallery.
export async function uploadClip(file: File, progress: (n: number) => void) {
  selectClip(file);
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in again to upload a video.');
  const { Upload } = await import('tus-js-client');
  const ext = videoTypes[file.type as keyof typeof videoTypes];
  const path = 'clips/' + crypto.randomUUID() + '.' + ext;
  const host = new URL(import.meta.env.VITE_SUPABASE_URL).origin.replace(
    '.supabase.co',
    '.storage.supabase.co',
  );
  return new Promise<string>((resolve, reject) => {
    const task = new Upload(file, {
      endpoint: host + '/storage/v1/upload/resumable',
      chunkSize: 6 * 1024 * 1024,
      retryDelays: [0, 1500, 3000, 6000],
      headers: { authorization: 'Bearer ' + data.session!.access_token },
      uploadDataDuringCreation: true,
      storeFingerprintForResuming: false,
      metadata: { bucketName: videoBucket, objectName: path, contentType: file.type, cacheControl: '0' },
      onProgress: (done, total) => progress(Math.floor((100 * done) / total)),
      onSuccess: () => resolve(path),
      onError: () =>
        reject(new Error('Video upload failed. Check your connection and file size, then retry.')),
    });
    task.start();
  });
}

type Props = {
  value: ConditionDetails;
  change: (next: ConditionDetails) => void;
  videoPath: string;
  file: File | null;
  choose: (file: File | null) => void;
  progress: number | null;
  disabled: boolean;
};

export function ReportEditor({ value, change, videoPath, file, choose, progress, disabled }: Props) {
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setPreview('');
    const local = file ? URL.createObjectURL(file) : '';
    if (local) setPreview(local);
    else if (videoPath) {
      supabase.storage
        .from(videoBucket)
        .createSignedUrl(videoPath, 1800)
        .then(({ data }) => {
          if (active) setPreview(data?.signedUrl || '');
        });
    }
    return () => {
      active = false;
      if (local) URL.revokeObjectURL(local);
    };
  }, [file, videoPath]);
  const field = (key: keyof ConditionDetails) => ({
    name: key,
    value: value[key] || '',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      change({ ...value, [key]: e.target.value }),
  });
  return (
    <fieldset className="report-editor" disabled={disabled}>
      <legend>Condition report</legend>
      <p>
        Measurements and inspection details appear on the listing. Leave anything you haven’t checked blank.
        Serial numbers stay hidden.
      </p>
      <div className="report-inputs">
        {dimensions.map(([key, label, unit]) => (
          <label key={key}>
            {label} ({unit})
            <input type="number" min="0.01" step="0.01" max="9999" {...field(key)} />
          </label>
        ))}
      </div>
      <p>
        Measure the maximum wrist circumference with the bracelet or strap as supplied. List loose links
        separately.
      </p>
      {fittings.map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            {...field(key)}
            required={key === 'inspectedAt' && !!value.inspectionStatus}
            maxLength={key === 'scope' ? 300 : 100}
            placeholder={
              key === 'pressureTest'
                ? 'Test result in bar, or untested'
                : key === 'inspectedAt'
                  ? 'Workshop or town'
                  : undefined
            }
          />
        </label>
      ))}
      <p>Record the actual pressure test result only. The original depth rating is separate.</p>
      <label>
        Inspection date
        <input
          type="date"
          {...field('inspectionDate')}
          required={!!value.inspectionStatus}
          max={new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/London' })}
        />
      </label>
      <label>
        Inspection status
        <select {...field('inspectionStatus')}>
          <option value="">No recorded inspection</option>
          {statuses.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <h4>
        <FileText /> Report only
      </h4>
      <p>
        The PDF uses the listing photos, warranty and service history. Add any extra findings below. Only mark
        a watch approved after inspection.
      </p>
      <label>
        Condition summary
        <textarea
          {...field('summary')}
          rows={4}
          maxLength={700}
          placeholder="Uses the condition paragraph or listing description if blank"
        />
      </label>
      <label>
        Observations
        <textarea
          {...field('observations')}
          rows={4}
          maxLength={700}
          placeholder="Specific marks, wear, replaced parts or tests"
        />
      </label>
      <div className="report-inputs">
        {timings.map(([key, label, unit]) => (
          <label key={key}>
            {label} ({unit})
            <input
              {...field(key)}
              type="number"
              step="0.01"
              min={key === 'rate' ? -9999 : key === 'beatError' ? 0 : 0.01}
              max={key === 'amplitude' ? 360 : 9999}
            />
          </label>
        ))}
        <label>
          Test positions
          <input type="number" {...field('positions')} min="1" step="1" max="6" />
        </label>
      </div>
      <h4>
        <Film /> Private condition video
      </h4>
      <p>
        Up to 50 MB. H.264 MP4 is best for playback across devices. WebM and MOV are also accepted. Saving
        uploads the clip separately from your 12 photos.
      </p>
      {preview && <video key={preview} controls playsInline preload="metadata" src={preview} />}
      {(videoPath || file) && (
        <button
          className="text-link"
          type="button"
          onClick={() => {
            choose(null);
            setError('');
          }}
        >
          <X /> Remove video on save
        </button>
      )}
      <label>
        {file ? file.name : videoPath ? 'Replace video' : 'Choose video'}
        <input
          type="file"
          accept="video/mp4,video/webm,video/quicktime,.mov,.mp4,.webm"
          onChange={(e) => {
            const selected = e.target.files?.[0];
            e.target.value = '';
            if (!selected) return;
            try {
              choose(selectClip(selected));
              setError('');
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {progress !== null && (
        <p role="status">
          Uploading video · {progress}% <progress value={progress} max={100} />
        </p>
      )}
    </fieldset>
  );
}

type Request = {
  id: string;
  email: string;
  watch_id: string;
  created_at: string;
  watches: { brand: string; model: string; reference: string };
};
export function ReportRequests() {
  const [rows, setRows] = useState<Request[]>([]);
  const [message, set] = useState('Loading…');
  useEffect(() => {
    apiFetch<Request[]>('/api/admin/report-requests')
      .then((data) => {
        setRows(data);
        set(data.length ? '' : 'No reports requested yet.');
      })
      .catch(() => set('Requests could not be loaded. Reopen this tab to retry.'));
  }, []);
  return (
    <section className="report-requests">
      <h3>Report requests</h3>
      <p>Latest 200 requests. These addresses are unverified and do not indicate marketing consent.</p>
      {message && <p role="status">{message}</p>}
      {rows.map((r) => (
        <div key={r.id}>
          <a
            className="text-link"
            href={reportUrl({ id: r.watch_id })}
            target="_blank"
            rel="noopener noreferrer"
          >
            {r.watches.brand} {r.watches.model} {r.watches.reference}
          </a>
          <span>{r.email}</span>
          <time dateTime={r.created_at}>
            {new Date(r.created_at).toLocaleString('en-GB', { timeZone: 'Europe/London' })}
          </time>
        </div>
      ))}
    </section>
  );
}
