import {
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  MP4,
  Mp4OutputFormat,
  Output,
  QTFF,
  Quality,
  WEBM,
  type ConversionVideoOptions,
  type InputVideoTrack,
  type OutputFormat,
} from 'mediabunny';
import { needsCompression, storedClipLimit } from '../shared/condition';

import { ebayLimit } from '../shared/ebayVideo';

// Reserve space for the MP4 container and encoder overshoot.
export function targetBitrate(duration: number, limit: number) {
  return Math.min(40e6, Math.floor((limit * 0.94 * 8) / duration));
}
const unsupported =
  'This browser couldn’t prepare a silent copy. Try a recent version of Chrome or Safari, or export a silent H.264 MP4 up to 1080p and under 50 MB.';

export function outputSize(width: number, height: number, bitrate: number) {
  // Preserve framing and orientation. Spend fewer pixels on longer, low-bitrate clips.
  const edge =
    bitrate >= 4e6 ? 1920 : bitrate >= 1.5e6 ? 1280 : 854;
  const scale = Math.min(1, edge / Math.max(width, height), 1080 / Math.min(width, height));
  const even = (v: number) => Math.max(2, Math.round((v * scale) / 2) * 2);
  return { width: even(width), height: even(height), fit: 'contain' as const };
}

async function exportWithoutAudio(
  input: Input,
  video: InputVideoTrack,
  format: OutputFormat,
  signal: AbortSignal,
  progress: (percent: number) => void,
  encode?: ConversionVideoOptions,
) {
  signal.throwIfAborted();
  const target = new BufferTarget();
  const conversion = await Conversion.init({
    input,
    output: new Output({ target, format }),
    tracks: 'primary',
    copy: encode ? false : { mode: 'forced', shiftTolerance: 1 },
    video: encode,
    audio: { discard: true },
    tags: {},
    showWarnings: false,
  });
  signal.throwIfAborted();
  if (!conversion.isValid || conversion.utilizedTracks.length !== 1 || conversion.utilizedTracks[0] !== video)
    return null;

  const cancel = () => {
    void conversion.cancel().catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    conversion.onProgress = (value) => {
      if (!signal.aborted) progress(Math.floor(value * 100));
    };
    await conversion.execute();
    signal.throwIfAborted();
    return target.buffer;
  } catch {
    signal.throwIfAborted();
    return null;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

// Read the local file on demand. Keep the encoded picture when it fits.
export async function prepareClip(
  file: File,
  signal: AbortSignal,
  progress: (percent: number, retry: boolean) => void,
  destination: 'web' | 'ebay' = 'web',
) {
  signal.throwIfAborted();
  needsCompression(file); // Validate the original, including the 350 MB source limit.
  const limit = destination === 'ebay' ? ebayLimit : storedClipLimit;
  const targetBytes = limit * 0.94;
  const large = file.size > limit;
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] });
  try {
    const video = await input.getPrimaryVideoTrack();
    signal.throwIfAborted();
    if (!video) throw new Error('Choose a file with a video track.');
    const width = await video.getDisplayWidth();
    const height = await video.getDisplayHeight();
    const codec = await video.getCodec();
    const container = await input.getFormat();
    const codedWidth = await video.getCodedWidth(), codedHeight = await video.getCodedHeight();
    const compatible = codec === 'avc' && Math.max(codedWidth, codedHeight) <= 1920 &&
      Math.min(codedWidth, codedHeight) <= 1080 && Math.max(width,height) <= 1920 && Math.min(width,height) <= 1080;
    if (!large && compatible) {
      const audio = await input.getAudioTracks();
      signal.throwIfAborted();
      if (!audio.length && container === MP4 && file.type === 'video/mp4') return { file, compressed: false };
      const format = new Mp4OutputFormat({ fastStart: 'in-memory' });
      const buffer = await exportWithoutAudio(input, video, format, signal, (p) => progress(p, false));
      if (buffer?.byteLength && buffer.byteLength <= limit) {
        const name = file.name.replace(/\.[^.]+$/, '') + '-silent' + format.fileExtension;
        return { file: new File([buffer], name, { type: format.mimeType }), compressed: false };
      }
    }

    if (!(await video.canDecode())) throw new Error(unsupported);
    const duration = await video.computeDuration();
    if (!Number.isFinite(duration) || duration <= 0) throw new Error(unsupported);
    let bitrate = targetBitrate(duration, limit);
    let oversized = false;
    // eBay requires H.264 MP4 at up to 1080p.
    for (let attempt = 0; attempt < 2 && bitrate >= 100000; attempt++) {
        const format = new Mp4OutputFormat({ fastStart: 'in-memory' });
        const buffer = await exportWithoutAudio(
          input,
          video,
          format,
          signal,
          (p) => progress(p, attempt > 0),
          {
            codec: 'avc',
            quality: new Quality({ bitrate }),
            forceTranscode: true,
            ...outputSize(width, height, bitrate),
          },
        );
        if (!buffer?.byteLength) break;
        if (buffer.byteLength <= limit) {
          const name = file.name.replace(/\.[^.]+$/, '') + '-silent' + format.fileExtension;
          return { file: new File([buffer], name, { type: format.mimeType }), compressed: true };
        }
        // Encoders can overshoot their requested bitrate. Retry from the original.
        oversized = true;
        bitrate = Math.floor(((bitrate * targetBytes) / buffer.byteLength) * 0.9);
    }
    if (oversized || bitrate < 100000)
      throw new Error('This clip is too long to fit in ' + (destination === 'ebay' ? '150' : '50') + ' MB. Try a shorter clip.');
    throw new Error(unsupported);
  } finally {
    input.dispose();
  }
}

