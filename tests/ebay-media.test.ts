import test from 'node:test';
import assert from 'node:assert/strict';
import { reportBlock, reportHash, mergeReport } from '../netlify/functions/ebay/report';
import { createVideo, getVideo, uploadVideo, videoCompatible, videoDue, videoRevision } from '../netlify/functions/ebay/media';
import { listingXml } from '../netlify/functions/ebay/client';

process.env.EBAY_CLIENT_ID = 'synthetic-client';
process.env.EBAY_CLIENT_SECRET = 'synthetic-secret';
process.env.EBAY_RUNAME = 'synthetic-runame';
process.env.EBAY_TOKEN_ENCRYPTION_KEY = 'a'.repeat(64);
process.env.EBAY_ENVIRONMENT = 'production';

test('report is factual, escaped, omits empty observations and URLs, and never consumes a gallery photo', () => {
  const block = reportBlock({ maxWrist: '190', pressureTest: 'Not tested', summary: '<scratch> https://example.com', rate: '-5' });
  assert.match(block, /190 mm/);
  assert.match(block, /Not tested/);
  assert.match(block, /&lt;scratch&gt;/);
  assert.doesNotMatch(block, /https:|Crystal:|<img|<script>/);
  assert.equal(reportBlock({}), '');
  assert.equal(reportHash(block), reportHash(reportBlock({ maxWrist: '190', pressureTest: 'Not tested', summary: '<scratch> https://example.com', rate: '-5' })));
  const watch = { brand: 'Tudor', model: 'Oyster-Prince', condition: 'Great', description: 'Original description', images: Array.from({length:12},(_,i)=>'https://example.com/'+i+'.jpg'), box:'No',papers:'No',condition_report:{ pressureTest:'Not tested' } };
  const xml = listingXml(watch, { price:1650, sku:'AHW',create_uuid:'abc',aspects:{} }, { payment_policy_id:'1',shipping_policy_id:'2',return_policy_id:'3',location:'London',postcode:'SW1A' });
  assert.equal((xml.match(/<PictureURL>/g)||[]).length,12);
  assert.match(xml,/Condition report — Aleksander Hatton Watches/);
  assert.match(xml,/Not tested/);
});
test('report updates replace only the managed block and protect existing text', () => {
  const original = '<p>Seller Hub description</p>';
  const first = reportBlock({ crystal: 'Acrylic' }), second = reportBlock({ crystal: 'Sapphire' });
  assert.equal(mergeReport(mergeReport(original, first), second), original + second);
  assert.equal(mergeReport(original + second, ''), original);
  assert.throws(() => mergeReport(original + '<h2>Condition report — Aleksander Hatton Watches</h2>', second));
});
test('video state is idempotent and responds to replaced clips; HD compatibility respects orientation', () => {
  assert.equal(videoDue({path:'one',status:'live'},'one',Date.now()),false);
  assert.equal(videoDue({path:'one',status:'live',attachedId:'video1234'},'two',Date.now()),true);
  assert.equal(videoDue({path:'one',status:'live',attachedId:'video1234'},'',Date.now()),true);
  assert.equal(videoDue({path:'one',status:'processing',retryAt:Date.now()+60000},'one',Date.now()),false);
  assert.equal(videoCompatible('mp4','avc',1920,1080),true);
  assert.equal(videoCompatible('mp4','avc',1080,1920),true);
  assert.equal(videoCompatible('mp4','avc',3840,2160),false);
  assert.equal(videoCompatible('mp4','hevc',1920,1080),false);
  assert.equal(videoCompatible('mp4','avc',1920,1920),false);
  const revision = videoRevision('123456789012','video1234');
  assert.match(revision,/<VideoID>video1234<\/VideoID>/);
  assert.doesNotMatch(revision,/Quantity|StartPrice|PictureDetails|Description|SellerProfiles/);
});
test('Media API submits exact metadata and binary then checks status, with mock network only', async () => {
  const initial = globalThis.fetch, clip = new Blob([new Uint8Array([0,1,2,3])]);
  const calls: string[] = [];
  try {
    globalThis.fetch = async (url, init) => {
      const path = String(url); calls.push(path);
      assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer fake-token');
      if (path.endsWith('/video')) {
        assert.deepEqual(JSON.parse(String(init?.body)),{title:'Watch condition',size:4,classification:['ITEM']});
        return new Response(null,{status:201,headers:{Location:'https://apim.ebay.com/commerce/media/v1_beta/video/video1234'}});
      }
      if (path.endsWith('/upload')) {
        assert.equal(new Headers(init?.headers).get('Content-Length'),'4');
        assert.equal(new Headers(init?.headers).get('Content-Type'),'application/octet-stream');
        assert.deepEqual(new Uint8Array(await (init!.body as Blob).arrayBuffer()),new Uint8Array([0,1,2,3]));
        return new Response(null,{status:200});
      }
      return Response.json({status:'LIVE'});
    };
    const id = await createVideo('fake-token','Watch condition',clip.size);
    assert.equal(id,'video1234');
    await uploadVideo('fake-token',id,clip);
    assert.equal((await getVideo('fake-token',id)).status,'LIVE');
    assert.deepEqual(calls, [
      'https://apim.ebay.com/commerce/media/v1_beta/video',
      'https://apim.ebay.com/commerce/media/v1_beta/video/video1234/upload',
      'https://apim.ebay.com/commerce/media/v1_beta/video/video1234',
    ]);
  } finally { globalThis.fetch = initial; }
});

test('sandbox mode never sends video requests to production', async () => {
  const initial = globalThis.fetch;
  const env = process.env.EBAY_ENVIRONMENT;
  process.env.EBAY_ENVIRONMENT = 'sandbox';
  try {
    globalThis.fetch = async () => { throw new Error('No request expected'); };
    await assert.rejects(createVideo('fake-token','Watch condition',4), /only supported in production/);
  } finally { globalThis.fetch = initial; process.env.EBAY_ENVIRONMENT = env; }
});
