export type QualityPreset = '1080' | '720' | '480' | '360';

export interface QualityOption {
  id: QualityPreset;
  label: string;
  resolution: string;
  container: string;
  description: string;
}

export const QUALITY_PRESETS: readonly QualityOption[] = [
  {
    id: '1080',
    label: '1080p Full HD',
    resolution: '1920x1080',
    container: 'MP4 · H.264 / AAC',
    description: 'Maximum clarity for desktop playback and editing',
  },
  {
    id: '720',
    label: '720p HD',
    resolution: '1280x720',
    container: 'MP4 · H.264 / AAC',
    description: 'Balanced file size and sharp high-definition video',
  },
  {
    id: '480',
    label: '480p Standard',
    resolution: '854x480',
    container: 'MP4 · H.264 / AAC',
    description: 'Fast conversion and lightweight downloads',
  },
  {
    id: '360',
    label: '360p Compact',
    resolution: '640x360',
    container: 'MP4 · H.264 / AAC',
    description: 'Smallest MP4 footprint for mobile sharing',
  },
] as const;

const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
]);

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export function isValidQualityPreset(value: unknown): value is QualityPreset {
  return value === '1080' || value === '720' || value === '480' || value === '360';
}

/**
 * Extracts and validates an 11-character YouTube video ID from a user-supplied URL.
 * Rejects non-HTTP(S) schemes, non-YouTube hosts, and malformed IDs.
 */
export function extractYouTubeVideoId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return null;
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^(www\.)?(youtube\.com|youtu\.be|m\.youtube\.com|music\.youtube\.com)\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  let videoId: string | null = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const firstSegment = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    videoId = firstSegment;
  } else {
    const pathParts = parsed.pathname.split('/').filter(Boolean);
    if (parsed.pathname === '/watch' || parsed.pathname === '/watch/') {
      videoId = parsed.searchParams.get('v');
    } else if (
      pathParts.length >= 2 &&
      (pathParts[0] === 'shorts' || pathParts[0] === 'embed' || pathParts[0] === 'live' || pathParts[0] === 'v')
    ) {
      videoId = pathParts[1];
    }
  }

  if (!videoId || !VIDEO_ID_REGEX.test(videoId)) {
    return null;
  }

  return videoId;
}

export function buildCanonicalYouTubeUrl(videoId: string): string {
  if (!VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function formatDuration(totalSeconds: number | null | undefined): string {
  if (typeof totalSeconds !== 'number' || !Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return '0:00';
  }
  const rounded = Math.floor(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const decimals = idx === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[idx]}`;
}

export function sanitizeDownloadFilename(title: string, quality: QualityPreset): string {
  const ascii = title
    .normalize('NFKD')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\.\.+/g, ' ')
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const base = (ascii || 'youtube-video').slice(0, 80).trim().replace(/[. ]+$/, '');
  const safeBase = base || 'youtube-video';
  return `${safeBase} (${quality}p).mp4`;
}
