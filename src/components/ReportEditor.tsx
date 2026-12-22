import React, { useEffect, useRef, useState } from 'react';
import { FileText, Film, X } from 'lucide-react';
import { videoParts } from '../shared/ebayVideo';
import { apiFetch } from '../lib/api';
import { supabase } from '../lib/supabase';
import {
  dimensions,
  fittings,
  statuses,
  timings,
  needsCompression,
  videoTypes,
  videoBucket,
  reportUrl,
  type ConditionDetails,
} from '../shared/condition';

// Send directly to the private Storage bucket in resumable chunks. Never proxy
// a large video through a Netlify Function or add it to the photo gallery.
async function transfer(file: Blob, path: string, progress: (n: number) => void) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in again to upload a video.');
  const { Upload } = await import('tus-js-client');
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

// Retain the selected camera file locally until save, even if the dealer
// enables eBay after accepting the website preview.
export type SelectedClip = { web: File; original?: File };

async function stageForEbay(file: File, key: string, progress: (n: number) => void) {
  for (const { path, start, end } of videoParts(key, file.size)) {
    await transfer(file.slice(start, end, 'video/mp4'), path, (p) =>
      progress(Math.floor((100 * start + p * (end - start)) / file.size)));
  }
}

export async function uploadClip(clip: SelectedClip, ebay: boolean, progress: (n: number) => void) {
  const file = clip.web;
  if (needsCompression(file)) throw new Error('Use the smaller copy before uploading.');
  const key = crypto.randomUUID();
  const path = 'clips/' + key + '.' + videoTypes[file.type as keyof typeof videoTypes];
  if (ebay && clip.original) {
    const { prepareClip } = await import('../lib/prepareClip');
    const master = await prepareClip(clip.original, new AbortController().signal, p => progress(Math.floor(p * 0.4)), 'ebay');
    if (!master.compressed || master.file.size > file.size) {
      await stageForEbay(master.file, key, p => progress(40 + Math.floor(p / 2)));
    }
    return transfer(file, path, p => progress(90 + Math.floor(p / 10)));
  }
  return transfer(file, path, progress);
}

// A video-only revision does not submit the stock form or replace the web clip.
export function EbayVideoUpgrade({ watchId, path, refresh }: {
  watchId: string; path: string; refresh: () => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const upload = async () => {
    if (!file || busy) return;
    setBusy(true);
    try {
      const key = crypto.randomUUID();
      const { prepareClip } = await import('../lib/prepareClip');
      const result = await prepareClip(file, new AbortController().signal, p => setNotice('Preparing video · ' + p + '%'), 'ebay');
      setNotice('Uploading to private storage…');
      await stageForEbay(result.file, key, p => setNotice('Uploading video · ' + p + '%'));
      await apiFetch('/api/ebay/listings/' + watchId + '/video', {
        method: 'POST', body: JSON.stringify({ path, key, size: result.file.size }),
      });
      setFile(null);
      setNotice('Queued for eBay. The current video stays live until approval.');
      await refresh().catch(() => {});
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'The video could not be queued.');
    } finally { setBusy(false); }
  };
  return (
    <div className="mt-2 space-y-1">
      {!file && <label className="underline cursor-pointer">Upgrade eBay video
        <input className="sr-only" type="file" accept="video/mp4,video/quicktime,video/webm,.mov,.mp4,.webm"
          disabled={busy} onChange={e => {
            const selected = e.target.files?.[0];
            e.target.value = '';
            if (selected) { setFile(selected); setNotice(''); }
          }} />
      </label>}
      {file && <>
        <p>Check this is the same watch. Only the eBay video will change. Audio is removed.</p>
        {preview && <video className="w-full max-w-xs" src={preview} preload="metadata" controls playsInline muted />}
        <button type="button" className="underline mr-3" disabled={busy} onClick={upload}>Replace eBay video</button>
        <button type="button" className="underline" disabled={busy} onClick={() => { setFile(null); setNotice(''); }}>Cancel</button>
      </>}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}

type Props = {
  value: ConditionDetails;
  change: (next: ConditionDetails) => void;
  videoPath: string;
  file: SelectedClip | null;
  choose: (file: SelectedClip | null) => void;
  progress: number | null;
  disabled: boolean;
  setPending: (pending: boolean) => void;
};

function VideoField({
  videoPath,
  file,
  choose,
  progress,
  setPending,
}: Pick<Props, 'videoPath' | 'file' | 'choose' | 'progress' | 'setPending'>) {
  const [preview, setPreview] = useState<{ source: File | string; url: string } | null>(null);
  const [resolution, setResolution] = useState('');
  const [error, setError] = useState('');
  const task = useRef<AbortController | null>(null);
  const [preparing, setPreparing] = useState<{ percent: number; retry: boolean } | null>(null);
  const [copy, setCopy] = useState<SelectedClip | null>(null);
  const current = copy?.web || file?.web;
  const busy = !!(preparing || copy);
  useEffect(
    () => () => {
      task.current?.abort();
      setPending(false);
    },
    [setPending],
  );

  const reset = () => {
    task.current?.abort();
    task.current = null;
    setCopy(null);
    setPreparing(null);
    setPending(false);
    setError('');
  };

  const select = async (source: File) => {
    reset();
    const job = new AbortController();
    task.current = job;
    try {
      setPending(true);
      setPreparing({ percent: 0, retry: false });
      const { prepareClip } = await import('../lib/prepareClip');
      const result = await prepareClip(source, job.signal, (percent, retry) => {
        if (!job.signal.aborted)
          setPreparing((previous) =>
            previous?.percent === percent && previous.retry === retry ? previous : { percent, retry },
          );
      });
      if (job.signal.aborted) return;
      if (result.compressed) {
        setCopy({ web: result.file, original: source });
        setPreparing(null);
      } else {
        choose({ web: result.file });
        reset();
      }
    } catch (err) {
      if (job.signal.aborted) return;
      reset();
      const message =
        err instanceof Error && /^(Choose a|This clip|This browser)/.test(err.message)
          ? err.message
          : 'Couldn’t read this clip. Try a silent H.264 MP4 under 50 MB.';
      setError(message);
    }
  };
  useEffect(() => {
    let active = true;
    setPreview(null);
    setResolution('');
    const local = current ? URL.createObjectURL(current) : '';
    if (current) setPreview({ source: current, url: local });
    else if (videoPath) {
      supabase.storage
        .from(videoBucket)
        .createSignedUrl(videoPath, 1800)
        .then(({ data }) => {
          if (active && data?.signedUrl) setPreview({ source: videoPath, url: data.signedUrl });
        });
    }
    return () => {
      active = false;
      if (local) URL.revokeObjectURL(local);
    };
  }, [current, videoPath]);
  const size = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (
    <>
      <h4>
        <Film /> Condition video
      </h4>
      <p>
        Choose an MP4, MOV or WebM up to 350 MB. Preview the silent website copy below. For eBay listings we prepare a silent video from the original at up to 1080p and 150 MB. eBay plays videos at up to 720p.
      </p>
      {preparing && (
        <div className="clip-review">
          <p role="status">
            {preparing.retry ? 'Reducing the file size further' : 'Preparing silent video'} ·{' '}
            {preparing.percent}%
          </p>
          <progress value={preparing.percent} max={100} aria-label="Preparing video" />
          <button className="text-link" type="button" onClick={reset}>
            Cancel video preparation
          </button>
        </div>
      )}
      {copy && (
        <p role="status">
          <strong>
            {size(copy.original!.size)} → {size(copy.web.size)} on the website
            {resolution && ' · ' + resolution}
          </strong>
          <br />
          Check fine marks and reflections in full screen before using this copy.
        </p>
      )}
      {!preparing && preview && preview.source === (current || videoPath) && (
        <video
          key={preview.url}
          controls
          playsInline
          preload="metadata"
          src={preview.url}
          onLoadedMetadata={(e) => {
            const player = e.currentTarget;
            setResolution(player.videoWidth + ' × ' + player.videoHeight);
          }}
          onError={() => {
            if (copy) {
              reset();
              setError('This browser couldn’t play the copy. Try an H.264 MP4 under 50 MB.');
            }
          }}
        />
      )}
      {copy && (
        <div className="clip-actions">
          <button
            type="button"
            onClick={() => {
              choose(copy);
              reset();
            }}
          >
            Use this copy
          </button>
          <button type="button" className="text-link" onClick={reset}>
            Discard copy
          </button>
        </div>
      )}
      {!busy && (videoPath || file) && (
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
      {!busy && (
        <label>
          {file
            ? file.web.name + ' · ' + size(file.web.size) + ' ready to upload on save'
            : videoPath
              ? 'Replace video'
              : 'Choose video'}
          <input
            type="file"
            accept="video/mp4,video/webm,video/quicktime,.mov,.mp4,.webm"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              e.target.value = '';
              if (selected) void select(selected);
            }}
          />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      {progress !== null && (
        <p role="status">
          Uploading video · {progress}% <progress value={progress} max={100} />
        </p>
      )}
    </>
  );
}

export function ReportEditor({ value, change, disabled, ...video }: Props) {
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
      <VideoField {...video} />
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

