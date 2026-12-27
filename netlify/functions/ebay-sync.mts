import { createHmac } from 'node:crypto';
import { config as ebayConfig, workerOrigin } from './ebay/client';
// Each minute in UTC, equally spaced throughout UK daylight-saving changes.
// Scheduled functions only run on the published production deploy.
export const config = { schedule: '*/1 * * * *' };
export default async () => {
  if (!process.env.EBAY_CLIENT_ID || !process.env.EBAY_TOKEN_ENCRYPTION_KEY) return new Response(null, { status: 204 });
  ebayConfig();
  const origin = workerOrigin();
  const timestamp = String(Date.now());
  const signature = createHmac('sha256', process.env.EBAY_TOKEN_ENCRYPTION_KEY).update(timestamp).digest('hex');
  const result = await fetch(`${origin}/.netlify/functions/ebay-sync-background`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000), headers: { 'X-AHW-Time': timestamp, 'X-AHW-Signature': signature },
  });
  if (result.status !== 202) throw new Error(`eBay stock worker could not start (${result.status}).`);
  return new Response(null, { status: 204 });
};
