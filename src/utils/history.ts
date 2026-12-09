import type { HistoryItem } from '../types/converter';
import { isValidQualityPreset } from './youtube';

export const HISTORY_STORAGE_KEY = 'framepull.history.v1';
export const MAX_HISTORY_ITEMS = 12;

export function parseStoredHistory(raw: string | null): HistoryItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is HistoryItem => {
        if (!entry || typeof entry !== 'object') return false;
        const item = entry as Record<string, unknown>;
        return (
          typeof item.jobId === 'string' &&
          typeof item.videoId === 'string' &&
          typeof item.canonicalUrl === 'string' &&
          typeof item.title === 'string' &&
          typeof item.author === 'string' &&
          typeof item.thumbnailUrl === 'string' &&
          typeof item.durationSeconds === 'number' &&
          isValidQualityPreset(item.quality) &&
          typeof item.fileSizeBytes === 'number' &&
          typeof item.filename === 'string' &&
          typeof item.completedAt === 'number'
        );
      })
      .slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function upsertHistoryItem(
  items: HistoryItem[],
  nextItem: HistoryItem,
): HistoryItem[] {
  const filtered = items.filter(
    (item) => !(item.videoId === nextItem.videoId && item.quality === nextItem.quality),
  );
  return [nextItem, ...filtered].slice(0, MAX_HISTORY_ITEMS);
}

export function removeHistoryItem(items: HistoryItem[], jobId: string): HistoryItem[] {
  return items.filter((item) => item.jobId !== jobId);
}
