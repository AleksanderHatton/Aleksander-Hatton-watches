import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { clipKey, ebayLimit, partBytes, staging, videoParts } from '../src/shared/ebayVideo';
import { storedClipLimit, videoBucket } from '../src/shared/condition';
import { targetBitrate, prepareClip } from '../src/lib/prepareClip';
import { manifest, readParts, discardParts, expireParts } from '../netlify/functions/ebay/staging';
import { videoDue } from '../netlify/functions/ebay/media';

const key = '0213e1ae-4b70-421a-860b-89bdbf5f604a';
const path = 'clips/' + key + '.mp4';

test('separate bitrate budgets preserve the web limit and use the larger eBay allowance', () => {
  assert.ok(targetBitrate(60, storedClipLimit) < 7e6);
  assert.equal(targetBitrate(60, ebayLimit), 18_800_000);
  assert.ok(targetBitrate(60, ebayLimit) > 2 * targetBitrate(60, storedClipLimit));
  assert.equal(targetBitrate(5, ebayLimit), 40e6);
  for (const size of [1, partBytes, partBytes + 1, 116549916, ebayLimit]) {
    const parts = videoParts(key, size);
    assert.ok(parts.length <= 3 && parts.every(p => p.end - p.start < storedClipLimit));
    assert.equal(parts.reduce((n,p) => n + p.end - p.start, 0), size);
  }
  for (const n of [-1, 0, 2.5, NaN, ebayLimit + 1]) assert.throws(() => videoParts(key, n));
  assert.equal(clipKey(path), key);
  assert.equal(clipKey('ebay-hd/' + key + '.mp4'), '');
  assert.throws(() => videoParts('../clips/' + key, 10));
});

test('staging validates all part names and byte lengths, independent of list order', () => {
  const size = 116549916;
  const files = videoParts(key, size).map(p => ({ name: p.path.split('/')[1], metadata: { size: p.end - p.start } }));
  assert.deepEqual(manifest(key, files.reverse(), size), {key, size});
  assert.equal(manifest(key, []), null);
  assert.throws(() => manifest(key, [], size));
  assert.throws(() => manifest(key, files.slice(1)));
  assert.throws(() => manifest(key, files, size - 1));
  assert.throws(() => manifest(key, [files[0],files[0],files[2]]));
  assert.throws(() => manifest(key, files.map(f => ({ ...f, metadata: { size: 12 } }))));
});

test('the worker rejoins a multipart master byte-for-byte and cleans up only temporary parts', async () => {
  const size = partBytes + 5;
  const parts = videoParts(key, size);
  const bytes = new Uint8Array(size);
  bytes.set([3,4,5,6,7,8], partBytes - 1);
  const removed: string[][] = [];
  const storage = {
    download: async (path: string) => {
      const p = parts.find(p => p.path === path)!;
      return { data: new Blob([bytes.subarray(p.start,p.end)]) };
    },
    remove: async (paths: string[]) => { removed.push(paths); return {}; },
    list: async (dir: string) => {
      assert.equal(dir, staging);
      const old = new Date(0).toISOString();
      return { data: [{ name: path, created_at: old }, { name: parts[0].path.split('/')[1], created_at: old },
        { name: parts[1].path.split('/')[1], created_at: new Date().toISOString() }] };
    },
  };
  const db = {storage: {from: (bucket: string) => {assert.equal(bucket, videoBucket); return storage;}}};
  const joined = await readParts(db, {key, size});
  assert.equal(joined.size, size);
  assert.deepEqual(new Uint8Array(await joined.arrayBuffer()), bytes);
  await discardParts(db, {key,size});
  await expireParts(db, Date.now());
  assert.deepEqual(removed, [parts.map(p => p.path), [parts[0].path]]);
});

test('unchanged live videos stay put, explicit same-path upgrades run and compatible MP4s pass through', async () => {
  const state = {path, attachedId:'previous-video', status:'live'};
  assert.equal(videoDue(state,path,Date.now()),false);
  assert.equal(videoDue({...state,status:'queued'},path,Date.now()),true);
  const data = await readFile(new URL('./fixtures/condition-with-audio.mp4', import.meta.url));
  const source = new File([new Uint8Array(data)],'sample.mp4',{type:'video/mp4'});
  const signal = new AbortController().signal;
  const silent = await prepareClip(source,signal,()=>{},'ebay');
  assert.equal(silent.compressed, false);
  assert.equal((await prepareClip(silent.file,signal,assert.fail,'ebay')).file, silent.file);
});
