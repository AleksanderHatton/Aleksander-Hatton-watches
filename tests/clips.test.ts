import test from 'node:test';
import assert from 'node:assert/strict';
import { needsCompression } from '../src/shared/condition';
import { compressClip, outputSize } from '../src/lib/compressClip';

test('the private bucket receives small clips unchanged and larger sources need compression', async () => {
  const mb = 1024 * 1024;
  for (const type of ['video/mp4', 'video/quicktime', 'video/webm']) {
    assert.equal(needsCompression({ type, size: 50 * mb }), false);
    assert.equal(needsCompression({ type, size: 50 * mb + 1 }), true);
    assert.equal(needsCompression({ type, size: 350 * mb }), true);
    assert.throws(() => needsCompression({ type, size: 350 * mb + 1 }), /350 MB/);
    assert.throws(() => needsCompression({ type, size: 0 }), /350 MB/);
  }
  assert.throws(() => needsCompression({ type: 'image/png', size: 200 }), /MP4/);
  const clip = new File(['short'], 'small.mp4', { type: 'video/mp4' });
  assert.equal(await compressClip(clip, new AbortController().signal, assert.fail), clip);
  await assert.rejects(compressClip(clip, AbortSignal.abort(), assert.fail), { name: 'AbortError' });
});

test('a one-minute 4K clip fits a full-HD frame in either orientation without cropping or upscaling', () => {
  assert.deepEqual(outputSize(3840, 2160, 6400000), { width: 1920, height: 1080, fit: 'contain' });
  assert.deepEqual(outputSize(2160, 3840, 6400000), { width: 1080, height: 1920, fit: 'contain' });
  assert.deepEqual(outputSize(960, 540, 6400000), { width: 960, height: 540, fit: 'contain' });
});
