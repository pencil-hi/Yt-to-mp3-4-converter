import {
  buildCanonicalYouTubeUrl,
  isValidQualityPreset,
  sanitizeDownloadFilename,
  type QualityPreset,
} from './youtube';

export const USER_DISPLAY_NAME_MAX = 120;
export const USER_EMAIL_MAX = 254;
export const TITLE_MAX = 200;
export const AUTHOR_MAX = 120;
export const THUMBNAIL_URL_MAX = 500;
export const FILENAME_MAX = 140;
export const MAX_DURATION_SECONDS = 864000;
export const MAX_FILE_SIZE_BYTES = 10737418240;

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const THUMB_REGEX = /^https:\/\/i[0-9]*\.ytimg\.com\/.*$/;
const UUID_REGEX = /^[0-9a-fA-F-]{36}$/;

export interface AccountProfileWrite {
  uid: string;
  displayName: string;
  email: string;
}

export interface SavedConversionWrite {
  id: string;
  ownerId: string;
  videoId: string;
  canonicalUrl: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  durationSeconds: number;
  quality: QualityPreset;
  fileSizeBytes: number;
  filename: string;
  lastJobId: string;
}

export interface SavedConversionRecord extends SavedConversionWrite {
  createdAtMs: number;
  updatedAtMs: number;
}

export function buildConversionDocId(videoId: string, quality: QualityPreset): string {
  if (!VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid YouTube video ID');
  }
  if (!isValidQualityPreset(quality)) {
    throw new Error('Invalid quality preset');
  }
  return `${videoId}_${quality}`;
}

export function normalizeAccountProfilePayload(params: {
  uid: string;
  displayName: string | null | undefined;
  email: string | null | undefined;
}): AccountProfileWrite {
  const uid = params.uid.trim();
  if (!SAFE_ID_REGEX.test(uid)) {
    throw new Error('Invalid user UID');
  }

  const rawEmail = (params.email ?? '').trim();
  if (rawEmail.length < 3 || rawEmail.length > USER_EMAIL_MAX) {
    throw new Error('Verified email address is required');
  }

  const rawName = (params.displayName ?? '').trim() || rawEmail.split('@')[0] || 'FramePull User';
  const displayName = rawName.slice(0, USER_DISPLAY_NAME_MAX).trim() || 'FramePull User';

  return {
    uid,
    displayName,
    email: rawEmail,
  };
}

export function normalizeSavedConversionPayload(params: {
  ownerId: string;
  videoId: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  durationSeconds: number;
  quality: QualityPreset;
  fileSizeBytes: number;
  filename: string;
  lastJobId: string;
}): SavedConversionWrite {
  const ownerId = params.ownerId.trim();
  if (!SAFE_ID_REGEX.test(ownerId)) {
    throw new Error('Invalid owner UID');
  }

  const videoId = params.videoId.trim();
  if (!VIDEO_ID_REGEX.test(videoId)) {
    throw new Error('Invalid video ID');
  }

  if (!isValidQualityPreset(params.quality)) {
    throw new Error('Invalid MP4 quality preset');
  }

  if (!UUID_REGEX.test(params.lastJobId)) {
    throw new Error('Invalid job UUID');
  }

  const id = buildConversionDocId(videoId, params.quality);
  const canonicalUrl = buildCanonicalYouTubeUrl(videoId);

  const title = (params.title.trim() || 'YouTube Video').slice(0, TITLE_MAX);
  const author = (params.author.trim() || 'YouTube Creator').slice(0, AUTHOR_MAX);

  const trimmedThumb = params.thumbnailUrl.trim();
  const thumbnailUrl =
    THUMB_REGEX.test(trimmedThumb) && trimmedThumb.length <= THUMBNAIL_URL_MAX
      ? trimmedThumb
      : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  const durationSeconds = Math.max(
    0,
    Math.min(MAX_DURATION_SECONDS, Math.floor(Number.isFinite(params.durationSeconds) ? params.durationSeconds : 0)),
  );

  const fileSizeBytes = Math.max(
    0,
    Math.min(MAX_FILE_SIZE_BYTES, Math.floor(Number.isFinite(params.fileSizeBytes) ? params.fileSizeBytes : 0)),
  );

  const candidateFilename = params.filename.trim() || sanitizeDownloadFilename(title, params.quality);
  const filename =
    candidateFilename.length >= 5 && candidateFilename.length <= FILENAME_MAX
      ? candidateFilename
      : sanitizeDownloadFilename(title, params.quality).slice(0, FILENAME_MAX);

  return {
    id,
    ownerId,
    videoId,
    canonicalUrl,
    title,
    author,
    thumbnailUrl,
    durationSeconds,
    quality: params.quality,
    fileSizeBytes,
    filename,
    lastJobId: params.lastJobId,
  };
}
