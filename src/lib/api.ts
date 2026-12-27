import { supabase } from './supabase';

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin || !/^\/(api|\.netlify\/functions)\//.test(url.pathname)) {
    throw new Error('Invalid shop API destination.');
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, {
    ...options,
    mode: 'same-origin',
    redirect: 'error',
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();

  if (!response.ok) {
    const message = typeof payload === 'object' && payload && 'error' in payload
      ? String((payload as any).error)
      : `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return payload as T;
}
