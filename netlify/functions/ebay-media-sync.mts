import { createHmac } from 'node:crypto';
import { config as ebayConfig } from './ebay/client';
export const config = { schedule: '*/2 * * * *' };
export default async () => {
  const secret = process.env.EBAY_TOKEN_ENCRYPTION_KEY;
  if (!process.env.EBAY_CLIENT_ID || !secret) return new Response(null,{status:204});
  ebayConfig();
  const origin = process.env.SITE_URL || process.env.URL;
  if (!origin) throw new Error('SITE_URL is required for eBay media.');
  const timestamp = String(Date.now());
  const signature = createHmac('sha256', secret).update('media:' + timestamp).digest('hex');
  const result = await fetch(origin.replace(/\/$/, '') + '/.netlify/functions/ebay-media-background', {
    method:'POST',signal:AbortSignal.timeout(8000),headers:{'X-AHW-Time':timestamp,'X-AHW-Signature':signature},
  });
  if (result.status !== 202) throw new Error('eBay media worker could not start (' + result.status + ').');
  return new Response(null,{status:204});
};
