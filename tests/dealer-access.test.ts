import test from 'node:test';
import assert from 'node:assert/strict';
import { getRequester } from '../netlify/functions/_shared';
import { storefrontHeaders } from '../netlify/functions/page';

function request(role: string, enrolled: boolean, level: string | null) {
  const user = { id: 'offline', factors: [{ factor_type: 'totp', status: enrolled ? 'verified' : 'unverified' }] };
  const profile = { select: () => profile, eq: () => profile, maybeSingle: async () => ({ data: { role } }) };
  const db = {
    from: () => profile,
    auth: {
      getUser: async (token: string) => {
        assert.equal(token,'synthetic');
        return { data: { user } };
      },
      mfa: {
        getAuthenticatorAssuranceLevel: async (token: string) => {
          assert.equal(token,'synthetic');
          assert.ok(enrolled && ['admin','dealer'].includes(role));
          return level ? { data: { currentLevel: level } } : { error: true };
        },
      },
    },
  };
  return getRequester({ headers: { authorization: 'Bearer synthetic' } }, db as any);
}

test('verified dealer and admin authenticators require the second factor on server-role API requests', async () => {
  for (const role of ['admin', 'dealer']) {
    await assert.rejects(request(role, true, 'aal1'), { statusCode: 403 });
    await assert.rejects(request(role, true, null), { statusCode: 503 });
    assert.equal((await request(role, true, 'aal2')).isAdmin, true);
    assert.equal((await request(role, false, 'aal1')).isAdmin, true);
  }
});

test('customer role is independent of staff assurance and does not gain privileges', async () => {
  for (const level of ['aal1','aal2']) assert.equal((await request('customer', true, level)).isAdmin, false);
});

test('the breach check is a data connection and cannot load third party scripts', () => {
  const policy = storefrontHeaders['Content-Security-Policy'].split('; ');
  assert.deepEqual(policy.filter(x => x.includes('pwnedpasswords.com')).map(x=>x.split(' ')[0]), ['connect-src']);
  assert.ok(policy.includes("script-src 'self'"));
});
