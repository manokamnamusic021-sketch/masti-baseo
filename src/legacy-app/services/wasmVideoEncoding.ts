import wasmAsset from '@/assets/ffmpeg-core.wasm.asset.json';
import { qualityDimensions, type RealQuality } from '../utils/qualityPlan';

const WASM_BITRATE_RULES: Record<RealQuality, { maxrate: string; bufsize: string; audioRate: string }> = {
  '260p': { maxrate: '280k', bufsize: '560k', audioRate: '64k' },
  '360p': { maxrate: '480k', bufsize: '960k', audioRate: '64k' },
  '460p': { maxrate: '800k', bufsize: '1600k', audioRate: '96k' },
  '720p': { maxrate: '1400k', bufsize: '2800k', audioRate: '96k' },
  '1080p': { maxrate: '2600k', bufsize: '5200k', audioRate: '128k' },
};

// Single-threaded FFmpeg runs in a browser worker; neither an external processor nor native server code.
export async function encodeWithWasm(
  source: Blob, width: number, height: number, qualities: RealQuality[],
  save: (quality: RealQuality, blob: Blob) => Promise<void>,
  progress?: (state: { quality: RealQuality; percent: number }) => void,
) {
  const { FFmpeg } = await import('@ffmpeg/ffmpeg');
  const ffmpeg = new FFmpeg();
  let current = qualities[0];
  ffmpeg.on('progress', ({ progress: p }: { progress: number }) => {
    if (current) progress?.({ quality: current, percent: Math.max(0, Math.min(99, Math.round(p * 100))) });
  });
  try {
    const workerUrl = new URL('/video-encoder/worker.js', window.location.origin).href;
    const coreUrl = new URL('/video-encoder/ffmpeg-core.js', window.location.origin).href;
    try {
      await ffmpeg.load({
        classWorkerURL: workerUrl,
        coreURL: coreUrl,
        wasmURL: new URL(wasmAsset.url, window.location.origin).href,
      });
    } catch {
      await ffmpeg.load({
        classWorkerURL: workerUrl,
        coreURL: coreUrl,
        wasmURL: 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm/ffmpeg-core.wasm',
      });
    }
    await ffmpeg.writeFile('source', new Uint8Array(await source.arrayBuffer()));
    let lastError: Error | null = null;
    for (const quality of qualities) {
      current = quality;
      const dimensions = qualityDimensions(width, height, quality);
      if (!dimensions) continue;
      const rateCfg = WASM_BITRATE_RULES[quality];
      progress?.({ quality, percent: 0 });
      const name = `${quality}.mp4`;
      try {
        const code = await ffmpeg.exec([
          '-y', '-i', 'source', '-map', '0:v:0', '-map', '0:a:0?',
          '-vf', `scale=${dimensions.width}:${dimensions.height}`, '-c:v', 'libx264',
          '-preset', 'ultrafast', '-crf', '26', '-maxrate', rateCfg.maxrate, '-bufsize', rateCfg.bufsize,
          '-pix_fmt', 'yuv420p',
          '-g', '48', '-keyint_min', '48', '-sc_threshold', '0',
          '-c:a', 'aac', '-b:a', rateCfg.audioRate, '-ac', '2', '-movflags', '+faststart', name,
        ]);
        if (code !== 0) throw new Error(`${quality} convert nahi hui.`);
        const data = await ffmpeg.readFile(name);
        if (typeof data === 'string') throw new Error('Encoded video data missing');
        const blob = new Blob([new Uint8Array(data)], { type: 'video/mp4' });
        await save(quality, blob);
        progress?.({ quality, percent: 100 });
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err || `${quality} convert nahi hui.`));
      } finally {
        await ffmpeg.deleteFile(name).catch(() => undefined);
      }
    }
    if (lastError) {
      throw lastError;
    }
  } finally { ffmpeg.terminate(); }
}