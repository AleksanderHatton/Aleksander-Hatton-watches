export const MIN_PASSWORD_CHARACTERS = 15;
export const OFFLINE_PASSWORD_CHARACTERS = 20;

type PasswordResult = 'too-short' | 'too-long' | 'breached' | 'clear' | 'unavailable' | 'offer-offline';

// A count of zero is a decoy added by the padded range API. A broken or empty
// response must never be presented as a successful check.
function checkRange(body: string, suffix: string): 'clear' | 'breached' | 'unavailable' {
  let valid = true;
  let foundData = false;
  for (const line of body.trim().split(/\r?\n/)) {
    const match = /^([A-F0-9]{35}):(\d+)$/i.exec(line);
    if (!match) {
      valid = false;
      continue;
    }
    if (Number(match[2]) === 0) continue;
    if (match[1].toUpperCase() === suffix) return 'breached';
    foundData = true;
  }
  return valid && foundData ? 'clear' : 'unavailable';
}

// Only call on registration submit. SHA-1 is the lookup format used by
// Pwned Passwords. The full digest and password stay out of the range request.
export async function screenSignupPassword(password: string, signal: AbortSignal): Promise<PasswordResult> {
  // Supabase Auth checks bcrypt's limit in UTF-8 bytes. Never truncate input.
  if (password.length > 72) return 'too-long';
  const bytes = new TextEncoder().encode(password);
  if (bytes.length > 72) return 'too-long';
  const length = Array.from(password).length;
  if (length < MIN_PASSWORD_CHARACTERS) return 'too-short';

  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 4000);
  try {
    const digest = await crypto.subtle.digest('SHA-1', bytes);
    if (signal.aborted || request.signal.aborted) return 'unavailable';
    const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
    const response = await fetch(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, {
      headers: { 'Add-Padding': 'true' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
      signal: request.signal,
    });
    if (response.status === 200) {
      const result = checkRange(await response.text(), hex.slice(5));
      if (result !== 'unavailable') return result;
    }
  } catch {
    // Never log errors, which can contain the request URL and hash prefix.
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
  return !signal.aborted && length >= OFFLINE_PASSWORD_CHARACTERS ? 'offer-offline' : 'unavailable';
}
