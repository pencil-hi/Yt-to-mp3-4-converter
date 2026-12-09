import React, { useState } from 'react';
import { AlertCircle, Download, RotateCcw, Trash2 } from 'lucide-react';
import type { HistoryItem } from '../types/converter';
import { formatBytes, formatDuration } from '../utils/youtube';

interface RecentConversionsProps {
  items: HistoryItem[];
  onLoadUrl: (url: string) => void;
  onRemoveItem: (jobId: string) => void;
  onClearAll: () => void;
}

export const RecentConversions: React.FC<RecentConversionsProps> = ({
  items,
  onLoadUrl,
  onRemoveItem,
  onClearAll,
}) => {
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);

  const handleDownloadClick = async (item: HistoryItem) => {
    setExpiredNotice(null);
    const url = `/api/download/${item.jobId}`;
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (!res.ok) {
        setExpiredNotice(
          `"${item.title}" has expired from temporary server storage. Click Load to re-convert it.`,
        );
        return;
      }
      const link = document.createElement('a');
      link.href = url;
      link.download = item.filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      setExpiredNotice(
        `Unable to reach the download endpoint for "${item.title}". Click Load to re-convert it.`,
      );
    }
  };

  return (
    <section id="recent" aria-labelledby="recent-heading" className="mt-14">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 id="recent-heading" className="font-display text-xl font-bold text-slate-900">
            Recent Conversions
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Completed MP4 exports saved in this browser for quick reload or download.
          </p>
        </div>

        {items.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setExpiredNotice(null);
              onClearAll();
            }}
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Clear History
          </button>
        )}
      </div>

      {expiredNotice && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{expiredNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setExpiredNotice(null)}
            className="text-xs font-medium underline underline-offset-4 hover:text-amber-950 whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-800">
            No converted MP4 files yet
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Paste a YouTube link above, pick a resolution, and your downloaded files will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Mobile stacked list (no horizontal clipping) */}
          <div className="mt-4 space-y-3 md:hidden">
            {items.map((item) => (
              <div
                key={item.jobId}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-900">{item.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                    <span>{item.author}</span>
                    <span aria-hidden="true">·</span>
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

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDownloadClick(item)}
                    aria-label={`Download ${item.title}`}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadUrl(item.canonicalUrl)}
                    aria-label={`Reload ${item.title} into converter`}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Load
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.jobId)}
                    aria-label={`Remove ${item.title} from history`}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop high-density table */}
          <div className="mt-4 hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th scope="col" className="px-4 py-3">Video</th>
                  <th scope="col" className="px-4 py-3 text-right">Quality</th>
                  <th scope="col" className="px-4 py-3 text-right">Duration</th>
                  <th scope="col" className="px-4 py-3 text-right">Size</th>
                  <th scope="col" className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.jobId} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate max-w-[340px] font-medium text-slate-900">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500">{item.author}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {item.quality}p MP4
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {item.durationSeconds > 0 ? formatDuration(item.durationSeconds) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatBytes(item.fileSizeBytes)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void handleDownloadClick(item)}
                          aria-label={`Download ${item.title}`}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Download
                        </button>
                        <button
                          type="button"
                          onClick={() => onLoadUrl(item.canonicalUrl)}
                          aria-label={`Reload ${item.title} into converter`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.jobId)}
                          aria-label={`Remove ${item.title} from history`}
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
