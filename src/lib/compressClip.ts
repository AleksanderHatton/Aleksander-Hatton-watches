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
  WebMOutputFormat,
} from 'mediabunny';
import { needsCompression, storedClipLimit } from '../shared/condition';

const targetBytes = storedClipLimit * 0.94; // Allow for the container and variable bitrate.
const unsupported =
  'This browser couldn’t compress this video. Try a recent version of Chrome or Safari, or export an H.264 MP4 under 50 MB.';

export function outputSize(width: number, height: number, bitrate: number) {
  // Preserve framing and orientation. Spend fewer pixels on longer, low-bitrate clips.
  const edge =
    bitrate >= 20e6 ? 3840 : bitrate >= 11e6 ? 2560 : bitrate >= 4e6 ? 1920 : bitrate >= 1.5e6 ? 1280 : 854;
  const scale = Math.min(1, edge / Math.max(width, height));
  const even = (v: number) => Math.max(2, Math.round((v * scale) / 2) * 2);
  return { width: even(width), height: even(height), fit: 'contain' as const };
}

// Imported only for large originals in the dealer editor. BlobSource reads from
// the device on demand. Only the reviewed video and audio are sent to Storage.
export async function compressClip(
  file: File,
  signal: AbortSignal,
  progress: (percent: number, retry: boolean) => void,
) {
  signal.throwIfAborted();
  if (!needsCompression(file)) return file;
  const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] });
  try {
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    if (!video || !(await video.canDecode())) throw new Error(unsupported);
    const duration = await input.computeDuration(audio ? [video, audio] : [video]);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error(unsupported);
    const width = await video.getDisplayWidth();
    const height = await video.getDisplayHeight();
    const audioRate = audio ? Math.min((await audio.getBitrate()) || 192000, 320000) : 0;
    let bitrate = Math.min(40e6, Math.floor((targetBytes * 8) / duration) - audioRate);
    let oversized = false;
    // Prefer H.264/AAC for customers. Some browsers can only encode VP9/Opus.
    for (const mp4 of [true, false]) {
      for (let attempt = 0; attempt < 2 && bitrate >= 100000; attempt++) {
        signal.throwIfAborted();
        const target = new BufferTarget();
        const format = mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat();
        const conversion = await Conversion.init({
          input,
          output: new Output({ target, format }),
          tracks: 'primary',
          tags: {},
          showWarnings: false,
          video: {
            codec: mp4 ? 'avc' : 'vp9',
            quality: new Quality({ bitrate }),
            forceTranscode: true,
            ...outputSize(width, height, bitrate),
          },
          audio: { codec: mp4 ? 'aac' : 'opus' },
        });
        // Refuse partial conversions, including loss of the original audio.
        if (
          !conversion.isValid ||
          !conversion.utilizedTracks.includes(video) ||
          (audio && !conversion.utilizedTracks.includes(audio))
        )
          break;
        signal.throwIfAborted();
        const cancel = () => {
          void conversion.cancel().catch(() => {});
        };
        signal.addEventListener('abort', cancel, { once: true });
        try {
          conversion.onProgress = (p) => {
            if (!signal.aborted) progress(Math.floor(100 * p), attempt > 0);
          };
          await conversion.execute();
        } catch {
          signal.throwIfAborted();
          break;
        } finally {
          signal.removeEventListener('abort', cancel);
        }
        signal.throwIfAborted();
        const buffer = target.buffer;
        if (!buffer?.byteLength) break;
        if (buffer.byteLength <= storedClipLimit) {
          const name = file.name.replace(/\.[^.]+$/, '') + (mp4 ? '-web.mp4' : '-web.webm');
          return new File([buffer], name, { type: mp4 ? 'video/mp4' : 'video/webm' });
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
