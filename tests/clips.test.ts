import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BlobSource, EncodedPacketSink, Input, MP4 } from 'mediabunny';
import { needsCompression } from '../src/shared/condition';
import { outputSize, prepareClip } from '../src/lib/prepareClip';

test('condition videos accept sources up to 350 MB and require compression over 50 MB', () => {
  const mb = 1024 * 1024;
  for (const type of ['video/mp4', 'video/quicktime', 'video/webm']) {
    assert.equal(needsCompression({ type, size: 50 * mb }), false);
    assert.equal(needsCompression({ type, size: 50 * mb + 1 }), true);
    assert.equal(needsCompression({ type, size: 350 * mb }), true);
    assert.throws(() => needsCompression({ type, size: 350 * mb + 1 }), /350 MB/);
    assert.throws(() => needsCompression({ type, size: 0 }), /350 MB/);
  }
  assert.throws(() => needsCompression({ type: 'image/png', size: 200 }), /MP4/);
});

test('a small condition clip loses all audio tracks and retains the original video packets', async () => {
  const clipData = await readFile(new URL('./fixtures/condition-with-audio.mp4', import.meta.url));
  const clip = new File([new Uint8Array(clipData)], 'example.mp4', { type: 'video/mp4' });
  const signal = new AbortController().signal;
  const prepared = await prepareClip(clip, signal, () => {});
  assert.equal(prepared.compressed, false);
  const original = new Input({ source: new BlobSource(clip), formats: [MP4] });
  const silent = new Input({ source: new BlobSource(prepared.file), formats: [MP4] });
  try {
    assert.equal((await original.getAudioTracks()).length, 2);
    assert.equal((await silent.getAudioTracks()).length, 0);
    async function videoPackets(input: Input) {
      const video = await input.getPrimaryVideoTrack();
      assert.ok(video);
      const packets = [];
      for await (const packet of new EncodedPacketSink(video).packets()) packets.push(packet.data);
      return packets;
    }
    assert.deepEqual(await videoPackets(silent), await videoPackets(original));
    assert.equal((await prepareClip(prepared.file, signal, assert.fail)).file, prepared.file);
    await assert.rejects(prepareClip(clip, AbortSignal.abort(), assert.fail), { name: 'AbortError' });
  } finally {
    original.dispose();
    silent.dispose();
  }
});

test('a one-minute 4K clip fits a full-HD frame in either orientation without cropping or upscaling', () => {
  assert.deepEqual(outputSize(3840, 2160, 30000000), { width: 1920, height: 1080, fit: 'contain' });
  assert.deepEqual(outputSize(2000, 2000, 30000000), { width: 1080, height: 1080, fit: 'contain' });
  assert.deepEqual(outputSize(3840, 2160, 6400000), { width: 1920, height: 1080, fit: 'contain' });
  assert.deepEqual(outputSize(2160, 3840, 6400000), { width: 1080, height: 1920, fit: 'contain' });
  assert.deepEqual(outputSize(960, 540, 6400000), { width: 960, height: 540, fit: 'contain' });
});

