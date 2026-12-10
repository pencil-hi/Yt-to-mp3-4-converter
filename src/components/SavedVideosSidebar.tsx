import React, { useState } from 'react';
import {
  AlertCircle,
  Download,
  Film,
  Loader2,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { SavedConversionRecord } from '../utils/conversionSync';
import { formatBytes, formatDuration } from '../utils/youtube';

interface SavedVideosSidebarProps {
  accountEmail: string;
  items: SavedConversionRecord[];
  isLoading: boolean;
  sessionCookies: string;
  onLoadUrl: (url: string) => void;
  onDeleteItem: (conversionId: string) => Promise<void>;
  onRefreshJobId: (item: SavedConversionRecord, newJobId: string, fileSizeBytes: number) => Promise<void>;
}

export const SavedVideosSidebar: React.FC<SavedVideosSidebarProps> = ({
  accountEmail,
  items,
  isLoading,
  sessionCookies,
  onLoadUrl,
  onDeleteItem,
  onRefreshJobId,
}) => {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [sidebarError, setSidebarError] = useState<string | null>(null);

  const triggerBrowserDownload = (jobId: string, filename: string) => {
    const link = document.createElement('a');
    link.href = `/api/download/${jobId}`;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadSaved = async (item: SavedConversionRecord) => {
    setSidebarError(null);
    setDownloadingId(item.id);

    try {
      const headRes = await fetch(`/api/download/${item.lastJobId}`, {
        method: 'HEAD',
      });
      if (headRes.ok) {
        triggerBrowserDownload(item.lastJobId, item.filename);
        setDownloadingId(null);
        return;
      }

      // Temporary server MP4 expired or on another session: re-convert cleanly on demand
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionCookies) {
        headers['x-youtube-cookies'] = sessionCookies;
      }

      const startRes = await fetch('/api/convert', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: item.canonicalUrl,
          quality: item.quality,
          title: item.title,
          author: item.author,
          thumbnailUrl: item.thumbnailUrl,
          durationSeconds: item.durationSeconds,
        }),
      });

      if (!startRes.ok) {
        const errBody = (await startRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Could not prepare MP4 download.');
      }

      const started = (await startRes.json()) as { jobId: string };
      for (let attempt = 0; attempt < 180; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        const pollRes = await fetch(`/api/jobs/${started.jobId}`);
        if (!pollRes.ok) {
          throw new Error('Lost conversion status while preparing MP4.');
        }
        const job = (await pollRes.json()) as {
          jobId: string;
          status: string;
          fileSizeBytes: number | null;
          error: string | null;
        };
        if (job.status === 'completed') {
          await onRefreshJobId(item, job.jobId, job.fileSizeBytes ?? item.fileSizeBytes);
          triggerBrowserDownload(job.jobId, item.filename);
          return;
        }
        if (job.status === 'failed' || job.status === 'cancelled') {
          throw new Error(job.error || 'Conversion failed while preparing download.');
        }
      }

      throw new Error('Timed out while preparing MP4 download.');
    } catch (err) {
      setSidebarError(
        err instanceof Error ? err.message : 'Unable to download saved MP4.',
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <aside
      aria-label="Account saved downloads"
      className="rounded-xl border border-slate-200 bg-white p-5 lg:sticky lg:top-6"
    >
      <div className="border-b border-slate-100 pb-3.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-base font-bold text-slate-900">
            Saved Account MP4s
          </h2>
          <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
            {items.length} {items.length === 1 ? 'video' : 'videos'}
          </span>
        </div>
        <p className="mt-0.5 truncate text-xs text-slate-500">
          Synced to {accountEmail}
        </p>
      </div>

      {sidebarError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
          <span className="flex-1 leading-relaxed">{sidebarError}</span>
        </div>
      )}

      {isLoading ? (
        <div className="mt-4 space-y-3" aria-busy="true" aria-label="Loading saved account videos">
          {[0, 1, 2].map((slot) => (
            <div key={slot} className="space-y-2 rounded-lg border border-slate-100 p-3">
              <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
              <div className="h-9 w-full animate-pulse rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-4 py-6 text-center">
          <Film className="mx-auto h-6 w-6 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-slate-700">
            No saved videos yet
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            Convert any YouTube link while signed in and its MP4 download button will stay saved here.
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 max-h-[560px] overflow-y-auto pr-0.5">
          {items.map((item) => {
            const isBusy = downloadingId === item.id;
            return (
              <li key={item.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-start gap-3">
                  <img
                    src={item.thumbnailUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-12 w-20 shrink-0 rounded bg-slate-100 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-slate-900">
                      {item.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">{item.quality}p MP4</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {item.durationSeconds > 0 ? formatDuration(item.durationSeconds) : '—'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formatBytes(item.fileSizeBytes)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDownloadSaved(item)}
                    aria-label={`Download ${item.title} (${item.quality}p MP4)`}
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Preparing MP4...
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Download MP4
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadUrl(item.canonicalUrl)}
                    aria-label={`Load ${item.title} into converter`}
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteItem(item.id)}
                    aria-label={`Remove ${item.title} from saved account videos`}
                    className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
};
