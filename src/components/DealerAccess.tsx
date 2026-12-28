import React, { lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Modal } from './ShopShell';

const AdminDashboard = lazy(() => import('./AdminDashboard'));
const mfa = supabase.auth.mfa;

type State = 'loading' | 'retry' | 'setup' | 'challenge' | 'ready' | 'verified';
type Choice = { id: string; friendly_name?: string };

export default function DealerAccess({ onLogout }: { onLogout: () => void }) {
  const [state, setState] = useState<State>('loading');
  const [factors, setFactors] = useState<Choice[]>([]);
  const [factor, setFactor] = useState('');
  const [image, setImage] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const check = useCallback(async () => {
    const current = ++request.current;
    setState('loading');
    try {
      const list = await mfa.listFactors();
      if (list.error) throw list.error;
      const totp = list.data.totp.filter(item => item.status === 'verified');
      const level = totp.length ? await mfa.getAuthenticatorAssuranceLevel() : null;
      if (level?.error) throw level.error;
      if (current !== request.current) return;
      setFactors(totp);
      setFactor(totp[0]?.id || '');
      setState(!totp.length ? 'ready' : level?.data?.currentLevel === 'aal2' ? 'verified' : 'challenge');
    } catch {
      if (current === request.current) setState('retry');
    }
  }, []);

  useEffect(() => {
    void check();
    return () => { request.current++; };
  }, [check]);

  async function start() {
    if (busy || state !== 'setup') return;
    setBusy(true);
    setError('');
    try {
      const result = await mfa.enroll({ factorType: 'totp', issuer: 'AH Watches' });
      if (result.error || !result.data.totp.qr_code.startsWith('data:image/svg+xml')) {
        throw new Error('Setup unavailable');
      }
      setFactor(result.data.id);
      setImage(result.data.totp.qr_code);
    } catch {
      setError('Could not start setup. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  async function cancel() {
    if (busy) return;
    // Only discard an unfinished setup created in this dialog.
    const pending = image && factor;
    setImage(''); setFactor(''); setCode(''); setError('');
    setState('ready');
    if (pending) {
      try {
        const list = await mfa.listFactors();
        if (list.data?.all.some(f => f.id === pending && f.status === 'unverified')) {
          await mfa.unenroll({ factorId: pending });
        } else if (list.data?.totp.length) await check();
      } catch { /* Unverified factors do not enable the challenge. */ }
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !factor || !/^[0-9]{6}$/.test(code)) return;
    setBusy(true);
    setError('');
    try {
      const result = await mfa.challengeAndVerify({ factorId: factor, code });
      if (result.error) throw result.error;
      setImage('');
      await check();
    } catch {
      setError('Could not verify that code. Try the next code from your app or reload to check your session.');
    } finally {
      setCode(''); setBusy(false);
    }
  }

  const entry = (
    <form onSubmit={verify} className="fields">
      {state === 'challenge' && factors.length > 1 && (
        <label className="full">Authenticator
          <select value={factor} onChange={e => {setFactor(e.target.value); setCode('');}}>
            {factors.map((item, i) => <option key={item.id} value={item.id}>{item.friendly_name || 'Authenticator ' + (i + 1)}</option>)}
          </select>
        </label>
      )}
      <label className="full">Six-digit code
        <input autoComplete="one-time-code" inputMode="numeric" maxLength={6}
          pattern="[0-9]{6}" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))}
          disabled={busy} required />
      </label>
      {error && <p role="alert" className="full">{error}</p>}
      <button className="primary full" disabled={busy || code.length !== 6}>
        {busy ? 'Checking…' : state === 'setup' ? 'Verify and turn on' : 'Verify and continue'}
      </button>
    </form>
  );
  if (state === 'loading') return <p className="section" role="status">Checking dealer access…</p>;
  if (state === 'challenge' || state === 'retry') return (
    <section className="section mx-auto max-w-lg space-y-5">
      <h1>Verify dealer access</h1>
      {state === 'challenge' ? <>
        <p>Enter the current code from your authenticator app.</p>
        {entry}
      </> : <>
        <p role="alert">We couldn’t check your session. Please try again.</p>
        <button className="primary" onClick={check}>Try again</button>
      </>}
      <button className="text-link" onClick={onLogout}>Sign out</button>
    </section>
  );

  return <>
    <AdminDashboard onLogout={onLogout} security={state === 'verified' ? (
      <span className="flex items-center gap-2 text-xs text-emerald-800" role="status">
        <ShieldCheck size={16} aria-hidden />Authenticator on
      </span>
    ) : (
      <button className="flex items-center gap-2 border border-zinc-300 rounded px-3 py-2 text-sm"
        onClick={() => setState('setup')}>
        <ShieldCheck size={16} aria-hidden />Set up authenticator
      </button>
    )} />
    {state === 'setup' && (
      <Modal title="Protect your dealer account" close={cancel}>
        <div className="space-y-4">
          {image ? <>
            <p>Scan this QR code in your authenticator app. Keep it private, then enter the code to finish setup.</p>
            <img width={220} height={220} className="mx-auto" src={image} alt="Private authenticator setup QR code" />
            {entry}
          </> : <>
            <p>Once you confirm a code, you’ll need your authenticator app when signing in to this dealer account. Other accounts and website deployments stay unchanged.</p>
            <p>Use an authenticator you can recover if you lose your phone. Keep access to your Supabase project for account recovery.</p>
            {error && <p role="alert">{error}</p>}
            <button className="primary" onClick={start} disabled={busy}>{busy ? 'Preparing…' : 'Show setup QR code'}</button>
          </>}
          <button className="text-link" disabled={busy} onClick={cancel}>Cancel setup</button>
        </div>
      </Modal>
    )}
  </>;
}
