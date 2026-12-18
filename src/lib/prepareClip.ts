import {
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  MP4,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  QTFF,
  Quality,
  WEBM,
  WebMOutputFormat,
  type ConversionVideoOptions,
  type InputVideoTrack,
  type OutputFormat,
} from 'mediabunny';
import { needsCompression, storedClipLimit } from '../shared/condition';

const targetBytes = storedClipLimit * 0.94; // Allow for the container and variable bitrate.
const unsupported =
  'This browser couldn’t prepare a silent copy. Try a recent version of Chrome or Safari, or export a silent H.264 MP4 under 50 MB.';

export function outputSize(width: number, height: number, bitrate: number) {
  // Preserve framing and orientation. Spend fewer pixels on longer, low-bitrate clips.
  const edge =
    bitrate >= 20e6 ? 3840 : bitrate >= 11e6 ? 2560 : bitrate >= 4e6 ? 1920 : bitrate >= 1.5e6 ? 1280 : 854;
  const scale = Math.min(1, edge / Math.max(width, height));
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
) {
  signal.throwIfAborted();
  const large = needsCompression(file);
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] });
  try {
    const video = await input.getPrimaryVideoTrack();
    signal.throwIfAborted();
    if (!video) throw new Error('Choose a file with a video track.');
    if (!large) {
      const audio = await input.getAudioTracks();
      signal.throwIfAborted();
      if (!audio.length) return { file, compressed: false };
      const container = await input.getFormat();
      const format =
        container === WEBM
          ? new WebMOutputFormat()
          : container === QTFF
            ? new MovOutputFormat({ fastStart: 'in-memory' })
            : new Mp4OutputFormat({ fastStart: 'in-memory' });
      const buffer = await exportWithoutAudio(input, video, format, signal, (p) => progress(p, false));
      if (buffer?.byteLength && buffer.byteLength <= storedClipLimit) {
        const name = file.name.replace(/\.[^.]+$/, '') + '-silent' + format.fileExtension;
        return { file: new File([buffer], name, { type: format.mimeType }), compressed: false };
      }
    }

    if (!(await video.canDecode())) throw new Error(unsupported);
    const duration = await video.computeDuration();
    if (!Number.isFinite(duration) || duration <= 0) throw new Error(unsupported);
    const width = await video.getDisplayWidth();
    const height = await video.getDisplayHeight();
    let bitrate = Math.min(40e6, Math.floor((targetBytes * 8) / duration));
    let oversized = false;
    // Prefer H.264 MP4 for playback across devices.
    for (const mp4 of [true, false]) {
      for (let attempt = 0; attempt < 2 && bitrate >= 100000; attempt++) {
        const format = mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat();
        const buffer = await exportWithoutAudio(
          input,
          video,
          format,
          signal,
          (p) => progress(p, attempt > 0),
          {
            codec: mp4 ? 'avc' : 'vp9',
            quality: new Quality({ bitrate }),
            forceTranscode: true,
            ...outputSize(width, height, bitrate),
          },
        );
        if (!buffer?.byteLength) break;
        if (buffer.byteLength <= storedClipLimit) {
          const name = file.name.replace(/\.[^.]+$/, '') + '-silent' + format.fileExtension;
          return { file: new File([buffer], name, { type: format.mimeType }), compressed: true };
        }
        // Encoders can overshoot their requested bitrate. Retry from the original.
        oversized = true;
        bitrate = Math.floor(((bitrate * targetBytes) / buffer.byteLength) * 0.9);
      }
      if (oversized) break;
    }
    if (oversized || bitrate < 100000)
      throw new Error('This clip is too long to fit in 50 MB. Try a shorter clip.');
    throw new Error(unsupported);
  } finally {
    input.dispose();
  }
}
