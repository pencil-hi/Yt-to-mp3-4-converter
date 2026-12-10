import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import vm from 'node:vm';
import { Client, Ytdl } from '@distube/ytdl-core';
import { ClientType, Innertube, Platform } from 'youtubei.js';
import {
  buildCanonicalYouTubeUrl,
  sanitizeDownloadFilename,
  type QualityPreset,
} from '../src/utils/youtube.ts';

// Configure safe sandboxed evaluator for youtubei.js signature/n-param deciphering
Platform.shim.eval = async (
  data: { output: string },
  env: { n?: string; sig?: string },
) => {
  const properties: string[] = [];
  if (env.n) {
    properties.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
  }
  if (env.sig) {
    properties.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
  }
  const wrapped = `(function() { ${data.output}\nreturn { ${properties.join(', ')} }; })()`;
  return vm.runInNewContext(wrapped, Object.create(null), { timeout: 2000 });
};

export const JOBS_DIR = path.resolve(os.tmpdir(), 'framepull-jobs');
const JOB_ID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOB_TTL_MS = 20 * 60 * 1000;
const MAX_STORED_JOBS = 25;

export type JobStatus =
  | 'queued'
  | 'fetching'
  | 'downloading'
  | 'converting'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface VideoMetadata {
  videoId: string;
  canonicalUrl: string;
  title: string;
  author: string;
  durationSeconds: number;
  thumbnailUrl: string;
  availableQualities: QualityPreset[];
  streamable: boolean;
  notice?: string;
}

export interface ConversionJob {
  jobId: string;
  videoId: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  durationSeconds: number;
  quality: QualityPreset;
  status: JobStatus;
  stageLabel: string;
  progress: number;
  fileSizeBytes: number | null;
  filename: string;
  error: string | null;
  needsCookies: boolean;
  createdAt: number;
  updatedAt: number;
  outputPath: string;
  abortController?: AbortController;
  ffmpegProcess?: ChildProcess;
}

const jobs = new Map<string, ConversionJob>();

export async function ensureJobsDir(): Promise<void> {
  await fsp.mkdir(JOBS_DIR, { recursive: true });
}

export function resolveSafeJobPath(jobId: string, suffix: string): string {
  if (!JOB_ID_REGEX.test(jobId)) {
    throw new Error('Invalid job identifier');
  }
  const safeSuffix = suffix.replace(/[^a-zA-Z0-9._-]/g, '');
  const resolved = path.resolve(JOBS_DIR, `${jobId}-${safeSuffix}`);
  if (!resolved.startsWith(JOBS_DIR + path.sep)) {
    throw new Error('Path escapes job storage directory');
  }
  return resolved;
}

function parseCookieHeader(rawCookie?: string): string | undefined {
  const source = rawCookie?.trim() || process.env.YOUTUBE_COOKIES?.trim();
  if (!source) {
    return undefined;
  }
  // Strip CR/LF to prevent HTTP header injection
  const cleaned = source.replace(/[\r\n]+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function deriveAvailableQualities(heights: number[]): QualityPreset[] {
  const maxH = heights.length > 0 ? Math.max(...heights) : 720;
  const presets: QualityPreset[] = [];
  if (maxH >= 1080) presets.push('1080');
  if (maxH >= 720 || presets.length === 0) presets.push('720');
  presets.push('480', '360');
  return presets;
}

async function fetchOembedMetadata(videoId: string): Promise<{
  title: string;
  author: string;
  thumbnailUrl: string;
} | null> {
  const canonicalUrl = buildCanonicalYouTubeUrl(videoId);
  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalUrl)}&format=json`;
  const res = await fetch(oembedUrl, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) {
    return null;
  }
  const data = (await res.json()) as {
    title?: string;
    author_name?: string;
    thumbnail_url?: string;
  };
  return {
    title: data.title || 'YouTube Video',
    author: data.author_name || 'YouTube Creator',
    thumbnailUrl: data.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

async function fetchWatchPageDuration(videoId: string): Promise<number> {
  try {
    const res = await fetch(buildCanonicalYouTubeUrl(videoId), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return 0;
    const html = await res.text();
    const lenMatch = html.match(/"lengthSeconds":"(\d+)"/);
    if (lenMatch) {
      return Number.parseInt(lenMatch[1], 10) || 0;
    }
  } catch {
    // Non-fatal fallback
  }
  return 0;
}

export async function fetchVideoMetadata(
  videoId: string,
  rawCookieHeader?: string,
): Promise<VideoMetadata> {
  const canonicalUrl = buildCanonicalYouTubeUrl(videoId);
  const cookieHeader = parseCookieHeader(rawCookieHeader);

  // 1. Try Innertube (with user/env cookies first, then KIDS client which often bypasses datacenter bot check)
  const clientAttempts: Array<{ clientType?: ClientType; cookie?: string }> = [];
  if (cookieHeader) {
    clientAttempts.push({ clientType: ClientType.WEB, cookie: cookieHeader });
    clientAttempts.push({ clientType: ClientType.MWEB, cookie: cookieHeader });
  }
  clientAttempts.push({ clientType: ClientType.KIDS });
  clientAttempts.push({ clientType: ClientType.WEB });

  for (const attempt of clientAttempts) {
    try {
      const yt = await Innertube.create({
        client_type: attempt.clientType,
        cookie: attempt.cookie,
      });
      const info = await yt.getBasicInfo(videoId);
      const status = info.playability_status?.status;
      if (status === 'OK' && info.basic_info?.title) {
        const allFormats = [
          ...(info.streaming_data?.formats ?? []),
          ...(info.streaming_data?.adaptive_formats ?? []),
        ];
        const heights = allFormats
          .map((f) => f.height)
          .filter((h): h is number => typeof h === 'number' && h > 0);
        const thumbs = info.basic_info.thumbnail ?? [];
        const bestThumb = thumbs[0]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

        return {
          videoId,
          canonicalUrl,
          title: info.basic_info.title,
          author: info.basic_info.author || info.basic_info.channel?.name || 'YouTube Creator',
          durationSeconds: info.basic_info.duration || 0,
          thumbnailUrl: bestThumb,
          availableQualities: deriveAvailableQualities(heights),
          streamable: allFormats.length > 0,
        };
      }
    } catch {
      // Try next extraction strategy
    }
  }

  // 2. Try @distube/ytdl-core if cookies are available or as secondary check
  try {
    const ytdl = new Ytdl({
      clients: [Client.Mweb, Client.Tv, Client.VisionOS],
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
    });
    const info = await ytdl.getInfo(canonicalUrl);
    const heights = info.formats
      .map((f) => f.height)
      .filter((h): h is number => typeof h === 'number' && h > 0);
    const bestThumb =
      info.videoDetails.thumbnails?.[info.videoDetails.thumbnails.length - 1]?.url ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    return {
      videoId,
      canonicalUrl,
      title: info.videoDetails.title,
      author: info.videoDetails.author?.name || 'YouTube Creator',
      durationSeconds: info.videoDetails.lengthSeconds || 0,
      thumbnailUrl: bestThumb,
      availableQualities: deriveAvailableQualities(heights),
      streamable: info.formats.length > 0,
    };
  } catch {
    // Fall through to oEmbed metadata lookup
  }

  // 3. Fallback: YouTube oEmbed + watch HTML duration (works even when datacenter bot check blocks streamingData)
  const oembed = await fetchOembedMetadata(videoId);
  if (!oembed) {
    throw new Error('Could not find a public YouTube video at that link. Verify the URL and try again.');
  }
  const durationSeconds = await fetchWatchPageDuration(videoId);

  return {
    videoId,
    canonicalUrl,
    title: oembed.title,
    author: oembed.author,
    durationSeconds,
    thumbnailUrl: oembed.thumbnailUrl,
    availableQualities: ['1080', '720', '480', '360'],
    streamable: false,
    notice:
      'YouTube requires session verification from cloud server IPs to stream this video. Add optional YouTube cookies in Session Options before converting if direct conversion is blocked.',
  };
}

async function writeWebStreamToFile(
  webStream: ReadableStream<Uint8Array>,
  destPath: string,
  signal: AbortSignal,
  onBytes: (bytesWritten: number) => void,
): Promise<number> {
  const reader = webStream.getReader();
  const writeStream = fs.createWriteStream(destPath);
  let total = 0;

  try {
    while (true) {
      if (signal.aborted) {
        throw new Error('Conversion cancelled');
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.length > 0) {
        total += value.length;
        if (!writeStream.write(value)) {
          await new Promise<void>((resolve, reject) => {
            writeStream.once('drain', resolve);
            writeStream.once('error', reject);
          });
        }
        onBytes(total);
      }
    }
    await new Promise<void>((resolve, reject) => {
      writeStream.end(() => resolve());
      writeStream.once('error', reject);
    });
    return total;
  } catch (err) {
    writeStream.destroy();
    throw err;
  }
}

async function writeNodeStreamToFile(
  nodeStream: Readable,
  destPath: string,
  signal: AbortSignal,
  onBytes: (bytesWritten: number) => void,
): Promise<number> {
  const writeStream = fs.createWriteStream(destPath);
  let total = 0;

  return new Promise<number>((resolve, reject) => {
    const onAbort = () => {
      nodeStream.destroy();
      writeStream.destroy();
      reject(new Error('Conversion cancelled'));
    };

    if (signal.aborted) {
      onAbort();
      return;
    }

    signal.addEventListener('abort', onAbort, { once: true });

    nodeStream.on('data', (chunk: Buffer) => {
      total += chunk.length;
      onBytes(total);
    });
    nodeStream.on('error', (err) => {
      signal.removeEventListener('abort', onAbort);
      writeStream.destroy();
      reject(err);
    });
    writeStream.on('error', (err) => {
      signal.removeEventListener('abort', onAbort);
      nodeStream.destroy();
      reject(err);
    });
    writeStream.on('finish', () => {
      signal.removeEventListener('abort', onAbort);
      resolve(total);
    });

    nodeStream.pipe(writeStream);
  });
}

function runFfmpeg(
  args: string[],
  job: ConversionJob,
  durationSeconds: number,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { shell: false });
    job.ffmpegProcess = proc;

    let stderrTail = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderrTail = (stderrTail + text).slice(-1500);
      const timeMatch = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (timeMatch && durationSeconds > 0) {
        const secs =
          Number.parseInt(timeMatch[1], 10) * 3600 +
          Number.parseInt(timeMatch[2], 10) * 60 +
          Number.parseFloat(timeMatch[3]);
        const ratio = Math.min(1, Math.max(0, secs / durationSeconds));
        job.progress = Math.round(75 + ratio * 22);
        job.updatedAt = Date.now();
      }
    });

    proc.on('error', (err) => {
      job.ffmpegProcess = undefined;
      reject(new Error(`FFmpeg failed to start: ${err.message}`));
    });

    proc.on('close', (code) => {
      job.ffmpegProcess = undefined;
      if (job.status === 'cancelled') {
        reject(new Error('Conversion cancelled'));
        return;
      }
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderrTail.slice(-240)}`));
      }
    });
  });
}

async function tryDownloadViaInnertube(
  job: ConversionJob,
  targetHeight: number,
  cookieHeader?: string,
): Promise<{ videoPath: string; audioPath?: string; needsTranscode: boolean } | null> {
  const attempts: Array<{ clientType: ClientType; cookie?: string }> = [];
  if (cookieHeader) {
    attempts.push({ clientType: ClientType.WEB, cookie: cookieHeader });
    attempts.push({ clientType: ClientType.MWEB, cookie: cookieHeader });
  }
  attempts.push({ clientType: ClientType.KIDS });

  for (const attempt of attempts) {
    try {
      const yt = await Innertube.create({
        client_type: attempt.clientType,
        cookie: attempt.cookie,
      });
      const info = await yt.getBasicInfo(job.videoId);
      if (info.playability_status?.status !== 'OK' || !info.streaming_data) {
        continue;
      }

      if (info.basic_info?.title) {
        job.title = info.basic_info.title;
        job.filename = sanitizeDownloadFilename(job.title, job.quality);
      }
      if (info.basic_info?.duration) {
        job.durationSeconds = info.basic_info.duration;
      }

      const adaptiveFormats = info.streaming_data.adaptive_formats ?? [];
      const muxedFormats = info.streaming_data.formats ?? [];

      const bestVideo = adaptiveFormats
        .filter((f) => f.has_video && !f.has_audio && (f.height ?? 0) <= targetHeight)
        .sort((a, b) => {
          const hDiff = (b.height ?? 0) - (a.height ?? 0);
          if (hDiff !== 0) return hDiff;
          const aH264 = a.mime_type?.includes('avc1') ? 1 : 0;
          const bH264 = b.mime_type?.includes('avc1') ? 1 : 0;
          return bH264 - aH264;
        })[0];

      const bestAudio = adaptiveFormats
        .filter((f) => f.has_audio && !f.has_video)
        .sort((a, b) => {
          const aMp4 = a.mime_type?.includes('mp4a') ? 1 : 0;
          const bMp4 = b.mime_type?.includes('mp4a') ? 1 : 0;
          if (aMp4 !== bMp4) return bMp4 - aMp4;
          return (b.bitrate ?? 0) - (a.bitrate ?? 0);
        })[0];

      job.status = 'downloading';
      job.stageLabel = 'Downloading video stream';
      job.progress = 20;
      job.updatedAt = Date.now();

      if (bestVideo && bestAudio && (bestVideo.height ?? 0) >= 360) {
        const videoTmp = resolveSafeJobPath(job.jobId, 'video.tmp');
        const audioTmp = resolveSafeJobPath(job.jobId, 'audio.tmp');

        const vStream = await info.download({
          type: 'video',
          quality: `${bestVideo.height}p`,
          format: bestVideo.mime_type?.includes('mp4') ? 'mp4' : 'any',
        });
        await writeWebStreamToFile(vStream, videoTmp, job.abortController!.signal, (bytes) => {
          const approxTotal = bestVideo.content_length ?? 4_000_000;
          const pct = Math.min(1, bytes / Math.max(approxTotal, 100_000));
          job.progress = Math.round(20 + pct * 35);
          job.updatedAt = Date.now();
        });

        job.stageLabel = 'Downloading audio track';
        job.progress = 56;
        job.updatedAt = Date.now();

        const aStream = await info.download({
          type: 'audio',
          quality: 'best',
          format: bestAudio.mime_type?.includes('mp4') ? 'mp4' : 'any',
        });
        await writeWebStreamToFile(aStream, audioTmp, job.abortController!.signal, (bytes) => {
          const approxTotal = bestAudio.content_length ?? 1_000_000;
          const pct = Math.min(1, bytes / Math.max(approxTotal, 50_000));
          job.progress = Math.round(56 + pct * 16);
          job.updatedAt = Date.now();
        });

        const isH264 = bestVideo.mime_type?.includes('avc1') ?? false;
        return { videoPath: videoTmp, audioPath: audioTmp, needsTranscode: !isH264 };
      }

      if (muxedFormats.length > 0) {
        const muxedTmp = resolveSafeJobPath(job.jobId, 'muxed.tmp');
        const mStream = await info.download({
          type: 'video+audio',
          quality: 'best',
          format: 'mp4',
        });
        const expectedLen = muxedFormats[0]?.content_length ?? 1_500_000;
        await writeWebStreamToFile(mStream, muxedTmp, job.abortController!.signal, (bytes) => {
          const pct = Math.min(1, bytes / Math.max(expectedLen, 100_000));
          job.progress = Math.round(20 + pct * 52);
          job.updatedAt = Date.now();
        });
        const bestMuxed = muxedFormats[0];
        const needsScale = (bestMuxed?.height ?? 0) > targetHeight;
        return { videoPath: muxedTmp, needsTranscode: needsScale };
      }
    } catch (err) {
      if (job.abortController?.signal.aborted) {
        throw err;
      }
      // Try next strategy
    }
  }
  return null;
}

async function tryDownloadViaYtdl(
  job: ConversionJob,
  targetHeight: number,
  cookieHeader?: string,
): Promise<{ videoPath: string; audioPath?: string; needsTranscode: boolean } | null> {
  const ytdl = new Ytdl({
    clients: [Client.Mweb, Client.Tv, Client.VisionOS],
    ...(cookieHeader ? { cookie: cookieHeader } : {}),
  });

  const info = await ytdl.getInfo(buildCanonicalYouTubeUrl(job.videoId));
  job.title = info.videoDetails.title || job.title;
  job.filename = sanitizeDownloadFilename(job.title, job.quality);
  job.durationSeconds = info.videoDetails.lengthSeconds || job.durationSeconds;

  const videoFormat = info.formats
    .filter((f) => f.hasVideo && (f.height ?? 0) <= targetHeight)
    .sort((a, b) => (b.height ?? 0) - (a.height ?? 0))[0];

  if (!videoFormat) {
    return null;
  }

  job.status = 'downloading';
  job.stageLabel = 'Downloading source streams';
  job.progress = 20;
  job.updatedAt = Date.now();

  if (videoFormat.hasAudio) {
    const muxedTmp = resolveSafeJobPath(job.jobId, 'muxed.tmp');
    const stream = ytdl.download(info, {
      format: videoFormat,
      signal: job.abortController?.signal,
    });
    await writeNodeStreamToFile(stream, muxedTmp, job.abortController!.signal, (bytes) => {
      const len = videoFormat.contentLength || 2_000_000;
      job.progress = Math.round(20 + Math.min(1, bytes / len) * 52);
      job.updatedAt = Date.now();
    });
    const isH264 = videoFormat.codecs?.includes('avc1') ?? false;
    return { videoPath: muxedTmp, needsTranscode: !isH264 };
  }

  const audioFormat = info.formats
    .filter((f) => f.hasAudio && !f.hasVideo)
    .sort((a, b) => (b.audioBitrate ?? 0) - (a.audioBitrate ?? 0))[0];

  if (!audioFormat) {
    return null;
  }

  const videoTmp = resolveSafeJobPath(job.jobId, 'video.tmp');
  const audioTmp = resolveSafeJobPath(job.jobId, 'audio.tmp');

  const vStream = ytdl.download(info, {
    format: videoFormat,
    signal: job.abortController?.signal,
  });
  await writeNodeStreamToFile(vStream, videoTmp, job.abortController!.signal, (bytes) => {
    const len = videoFormat.contentLength || 4_000_000;
    job.progress = Math.round(20 + Math.min(1, bytes / len) * 35);
    job.updatedAt = Date.now();
  });

  job.stageLabel = 'Downloading audio track';
  const aStream = ytdl.download(info, {
    format: audioFormat,
    signal: job.abortController?.signal,
  });
  await writeNodeStreamToFile(aStream, audioTmp, job.abortController!.signal, (bytes) => {
    const len = audioFormat.contentLength || 1_000_000;
    job.progress = Math.round(55 + Math.min(1, bytes / len) * 18);
    job.updatedAt = Date.now();
  });

  const isH264 = videoFormat.codecs?.includes('avc1') ?? false;
  return { videoPath: videoTmp, audioPath: audioTmp, needsTranscode: !isH264 };
}

async function processConversionJob(job: ConversionJob, cookieHeader?: string): Promise<void> {
  const tempFiles: string[] = [];
  try {
    await ensureJobsDir();

    job.status = 'fetching';
    job.stageLabel = 'Inspecting YouTube streams';
    job.progress = 8;
    job.updatedAt = Date.now();

    const targetHeight = Number.parseInt(job.quality, 10);

    let downloaded: { videoPath: string; audioPath?: string; needsTranscode: boolean } | null = null;
    let lastErrorMessage = '';

    downloaded = await tryDownloadViaInnertube(job, targetHeight, cookieHeader);

    if (!downloaded && !job.abortController?.signal.aborted) {
      try {
        downloaded = await tryDownloadViaYtdl(job, targetHeight, cookieHeader);
      } catch (err) {
        lastErrorMessage = err instanceof Error ? err.message : String(err);
      }
    }

    if (!downloaded) {
      const botBlocked =
        /bot|sign in|login_required/i.test(lastErrorMessage) || lastErrorMessage === '';
      job.status = 'failed';
      job.needsCookies = botBlocked;
      job.error = botBlocked
        ? 'YouTube blocked direct media streaming from this server IP ("Sign in to confirm you’re not a bot"). Open Session Options to supply optional YouTube cookies, or run Youtube to MP4 Converter from a residential connection.'
        : lastErrorMessage;
      job.stageLabel = 'Conversion failed';
      job.updatedAt = Date.now();
      return;
    }

    tempFiles.push(downloaded.videoPath);
    if (downloaded.audioPath) {
      tempFiles.push(downloaded.audioPath);
    }

    job.status = 'converting';
    job.stageLabel = 'Encoding MP4 container';
    job.progress = 75;
    job.updatedAt = Date.now();

    const ffmpegArgs: string[] = ['-y', '-i', downloaded.videoPath];
    if (downloaded.audioPath) {
      ffmpegArgs.push('-i', downloaded.audioPath);
    }

    if (downloaded.needsTranscode) {
      ffmpegArgs.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '22',
        '-pix_fmt',
        'yuv420p',
        '-vf',
        `scale=-2:min(ih\\,${targetHeight})`,
      );
    } else {
      ffmpegArgs.push('-c:v', 'copy');
    }

    ffmpegArgs.push('-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', job.outputPath);

    await runFfmpeg(ffmpegArgs, job, job.durationSeconds);

    const stats = await fsp.stat(job.outputPath);
    job.fileSizeBytes = stats.size;
    job.progress = 100;
    job.status = 'completed';
    job.stageLabel = 'MP4 ready for download';
    job.updatedAt = Date.now();
  } catch (err) {
    if (job.status !== 'cancelled') {
      const msg = err instanceof Error ? err.message : 'Unexpected conversion error';
      job.status = 'failed';
      job.error = msg;
      job.stageLabel = 'Conversion failed';
      job.updatedAt = Date.now();
    }
  } finally {
    await Promise.all(
      tempFiles.map((file) =>
        fsp.unlink(file).catch(() => undefined),
      ),
    );
  }
}

export async function startConversionJob(params: {
  videoId: string;
  quality: QualityPreset;
  title?: string;
  author?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  cookieHeader?: string;
}): Promise<ConversionJob> {
  await cleanupExpiredJobs();
  await ensureJobsDir();

  const jobId = crypto.randomUUID();
  const title = params.title?.trim() || 'YouTube Video';
  const outputPath = resolveSafeJobPath(jobId, 'output.mp4');
  const cookieHeader = parseCookieHeader(params.cookieHeader);

  const job: ConversionJob = {
    jobId,
    videoId: params.videoId,
    title,
    author: params.author?.trim() || 'YouTube Creator',
    thumbnailUrl: params.thumbnailUrl || `https://i.ytimg.com/vi/${params.videoId}/hqdefault.jpg`,
    durationSeconds: params.durationSeconds ?? 0,
    quality: params.quality,
    status: 'queued',
    stageLabel: 'Preparing conversion',
    progress: 2,
    fileSizeBytes: null,
    filename: sanitizeDownloadFilename(title, params.quality),
    error: null,
    needsCookies: false,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    outputPath,
    abortController: new AbortController(),
  };

  jobs.set(jobId, job);

  // Run asynchronously without blocking HTTP response
  void processConversionJob(job, cookieHeader);

  return job;
}

export function getConversionJob(jobId: string): ConversionJob | null {
  if (!JOB_ID_REGEX.test(jobId)) {
    return null;
  }
  return jobs.get(jobId) ?? null;
}

export function serializeJob(job: ConversionJob) {
  return {
    jobId: job.jobId,
    videoId: job.videoId,
    title: job.title,
    author: job.author,
    thumbnailUrl: job.thumbnailUrl,
    durationSeconds: job.durationSeconds,
    quality: job.quality,
    status: job.status,
    stageLabel: job.stageLabel,
    progress: job.progress,
    fileSizeBytes: job.fileSizeBytes,
    filename: job.filename,
    error: job.error,
    needsCookies: job.needsCookies,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

export async function cancelConversionJob(jobId: string): Promise<boolean> {
  const job = getConversionJob(jobId);
  if (!job) return false;

  job.status = 'cancelled';
  job.stageLabel = 'Cancelled';
  job.updatedAt = Date.now();
  job.abortController?.abort();
  if (job.ffmpegProcess && !job.ffmpegProcess.killed) {
    job.ffmpegProcess.kill('SIGTERM');
  }
  await fsp.unlink(job.outputPath).catch(() => undefined);
  return true;
}

export async function cleanupExpiredJobs(): Promise<void> {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    const isTerminal =
      job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled';
    if (isTerminal && now - job.updatedAt > JOB_TTL_MS) {
      await fsp.unlink(job.outputPath).catch(() => undefined);
      jobs.delete(id);
    }
  }

  if (jobs.size > MAX_STORED_JOBS) {
    const sorted = Array.from(jobs.values()).sort((a, b) => a.updatedAt - b.updatedAt);
    for (const stale of sorted.slice(0, jobs.size - MAX_STORED_JOBS)) {
      if (stale.status !== 'downloading' && stale.status !== 'converting') {
        await fsp.unlink(stale.outputPath).catch(() => undefined);
        jobs.delete(stale.jobId);
      }
    }
  }
}
