import './index.css';
import './store.css';
import './order-confirmation.css';
import { DEFAULT_ORIGIN } from './shared/catalogue';

// This entry point runs outside the account/dashboard application.
interface Survey {
  merchant_id: number;
  order_id: string;
  email: string;
  delivery_country: string;
  estimated_delivery_date: string;
}

declare global {
  interface Window {
    renderOptIn?: () => void;
    gapi?: {
      load(module: 'surveyoptin', ready: () => void): void;
      surveyoptin: { render(data: Survey): void };
    };
  }
}

function showSurvey(data: Survey) {
  const script = document.createElement('script');
  script.src = 'https://apis.google.com/js/platform.js?onload=renderOptIn';
  script.async = script.defer = true;
  script.referrerPolicy = 'no-referrer';
  const cleanup = () => { delete window.renderOptIn; };
  window.renderOptIn = () => {
    cleanup();
    const api = window.gapi;
    if (!api) return;
    let rendered = false;
    api.load('surveyoptin', () => {
      if (rendered) return;
      rendered = true;
      api.surveyoptin.render(data);
    });
  };
  script.onerror = cleanup;
  document.body.append(script);
}

async function start() {
  if (location.origin !== DEFAULT_ORIGIN || location.pathname !== '/account') return;
  const query = new URLSearchParams(location.search);
  const id = query.get('session_id');
  // Strip the lookup reference before any third-party code loads. Never persist it in web storage.
  history.replaceState(null, '', '/account?payment=success');
  if (!id || query.get('payment') !== 'success' || query.getAll('session_id').length !== 1) return;

  const status = document.getElementById('status')!;
  const detail = document.getElementById('detail')!;
  status.textContent = 'Checking payment';
  for (const delay of [0, 1000, 2000, 4000, 8000, 15000, 30000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const res = await fetch('/.netlify/functions/order-confirmation', {
      method: 'POST', mode: 'same-origin', credentials: 'same-origin', cache: 'no-store',
      referrerPolicy: 'strict-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: id }), signal: AbortSignal.timeout(8000),
    });
    if (res.status === 202) continue;
    if (res.status !== 200) break;
    const survey: Survey = await res.json();
    const date = new Date(survey.estimated_delivery_date + 'T00:00:00Z')
      .toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
    status.textContent = 'Payment received';
    detail.textContent = 'We expect your watch to arrive by ' + date + '. We’ll be in touch about dispatch.';
    showSurvey(survey);
    return;
  }
  status.textContent = 'Order update';
}

// Script blockers or provider errors must not interrupt the order or prompt another payment.
void start().catch(() => {
  const status = document.getElementById('status');
  if (status?.textContent === 'Checking payment') status.textContent = 'Order update';
});
