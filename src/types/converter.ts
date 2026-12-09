import type { QualityPreset } from '../utils/youtube';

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

export type JobStatus =
  | 'queued'
  | 'fetching'
  | 'downloading'
  | 'converting'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ConversionJobState {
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
}

export interface HistoryItem {
  jobId: string;
  videoId: string;
  canonicalUrl: string;
  title: string;
  author: string;
  thumbnailUrl: string;
  durationSeconds: number;
  quality: QualityPreset;
  fileSizeBytes: number;
  filename: string;
  completedAt: number;
}
