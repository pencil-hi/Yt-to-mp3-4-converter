import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Link2, X } from 'lucide-react';
import { CookieModal } from './components/CookieModal';
import { FormatSpecs } from './components/FormatSpecs';
import { Header } from './components/Header';
import { RecentConversions } from './components/RecentConversions';
import { VideoPreviewCard } from './components/VideoPreviewCard';
import type {
  ConversionJobState,
  HistoryItem,
  VideoMetadata,
} from './types/converter';
import {
  HISTORY_STORAGE_KEY,
  parseStoredHistory,
  removeHistoryItem,
  upsertHistoryItem,
} from './utils/history';
import { extractYouTubeVideoId, type QualityPreset } from './utils/youtube';

const SAMPLE_YOUTUBE_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';

export default function App() {
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [isFetchingInfo, setIsFetchingInfo] = useState(false);
  const [video, setVideo] = useState<VideoMetadata | null>(null);
  const [selectedQuality, setSelectedQuality] = useState<QualityPreset>('720');
  const [activeJob, setActiveJob] = useState<ConversionJobState | null>(null);
  const [sessionCookies, setSessionCookies] = useState('');
  const [isCookieModalOpen, setIsCookieModalOpen] = useState(false);

  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      return parseStoredHistory(window.localStorage.getItem(HISTORY_STORAGE_KEY));
    } catch {
      return [];
    }
  });

  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  const fetchVideoInfo = useCallback(
    async (rawUrl: string) => {
      const trimmed = rawUrl.trim();
      const videoId = extractYouTubeVideoId(trimmed);
      if (!videoId) {
        setUrlError(
          'Enter a valid YouTube URL such as youtube.com/watch?v=..., youtu.be/..., or youtube.com/shorts/...',
        );
        return;
      }

      stopPolling();
      setUrlError(null);
      setActiveJob(null);
      setIsFetchingInfo(true);

      try {
        const headers: Record<string, string> = {};
        if (sessionCookies) {
          headers['x-youtube-cookies'] = sessionCookies;
        }
        const res = await fetch(
          `/api/video-info?url=${encodeURIComponent(trimmed)}`,
          { headers },
        );
        const data = (await res.json()) as VideoMetadata & { error?: string };
        if (!res.ok) {
          setVideo(null);
          setUrlError(data.error || 'Could not inspect this YouTube link.');
          return;
        }

        setVideo(data);
        const defaultQuality = data.availableQualities.includes('720')
          ? '720'
          : data.availableQualities[0] ?? '360';
        setSelectedQuality(defaultQuality);
      } catch {
        setVideo(null);
        setUrlError('Network error while inspecting the YouTube video. Please try again.');
      } finally {
        setIsFetchingInfo(false);
      }
    },
    [sessionCookies, stopPolling],
  );

  const handleSubmitUrl = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void fetchVideoInfo(urlInput);
  };

  const handleLoadUrl = (targetUrl: string) => {
    setUrlInput(targetUrl);
    void fetchVideoInfo(targetUrl);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const startConversion = useCallback(async () => {
    if (!video) return;

    stopPolling();
    setUrlError(null);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (sessionCookies) {
        headers['x-youtube-cookies'] = sessionCookies;
      }

      const res = await fetch('/api/convert', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: video.canonicalUrl,
          quality: selectedQuality,
          title: video.title,
          author: video.author,
          thumbnailUrl: video.thumbnailUrl,
          durationSeconds: video.durationSeconds,
        }),
      });

      const jobData = (await res.json()) as ConversionJobState & { error?: string };
      if (!res.ok) {
        setUrlError(jobData.error || 'Unable to start MP4 conversion.');
        return;
      }

      setActiveJob(jobData);

      pollTimerRef.current = window.setInterval(async () => {
        try {
          const pollRes = await fetch(`/api/jobs/${jobData.jobId}`);
          if (!pollRes.ok) {
            stopPolling();
            return;
          }
          const latest = (await pollRes.json()) as ConversionJobState;
          setActiveJob(latest);

          if (latest.status === 'completed') {
            stopPolling();
            setHistory((prev) =>
              upsertHistoryItem(prev, {
                jobId: latest.jobId,
                videoId: latest.videoId,
                canonicalUrl: video.canonicalUrl,
                title: latest.title,
                author: latest.author,
                thumbnailUrl: latest.thumbnailUrl,
                durationSeconds: latest.durationSeconds,
                quality: latest.quality,
                fileSizeBytes: latest.fileSizeBytes ?? 0,
                filename: latest.filename,
                completedAt: Date.now(),
              }),
            );
          } else if (latest.status === 'failed' || latest.status === 'cancelled') {
            stopPolling();
          }
        } catch {
          // Transient poll glitch; next tick recovers
        }
      }, 450);
    } catch {
      setUrlError('Failed to start conversion job on server.');
    }
  }, [selectedQuality, sessionCookies, stopPolling, video]);

  const cancelConversion = useCallback(async () => {
    if (!activeJob) return;
    stopPolling();
    try {
      await fetch(`/api/jobs/${activeJob.jobId}`, { method: 'DELETE' });
    } catch {
      // Ignore cancel cleanup errors
    }
    setActiveJob(null);
  }, [activeJob, stopPolling]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <Header
        onOpenSettings={() => setIsCookieModalOpen(true)}
        hasCustomCookies={sessionCookies.length > 0}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pt-12 pb-16">
        <section id="converter" aria-labelledby="hero-heading">
          <div className="max-w-3xl">
            <h1
              id="hero-heading"
              className="font-display text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]"
            >
              Convert YouTube links into clean MP4 files.
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              Paste any YouTube video URL to inspect streams, pick your preferred MP4 resolution, and download a ready-to-play H.264 file.
            </p>
          </div>

          <form
            onSubmit={handleSubmitUrl}
            noValidate
            className="mt-8 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"
          >
            <label htmlFor="youtube-url-input" className="sr-only">
              YouTube Video URL
            </label>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex flex-1 items-center">
                <Link2
                  className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="youtube-url-input"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={urlInput}
                  onChange={(event) => {
                    setUrlInput(event.target.value);
                    if (urlError) setUrlError(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  aria-invalid={urlError ? 'true' : 'false'}
                  aria-describedby={urlError ? 'url-error-message' : 'url-helper-text'}
                  className="min-h-[46px] w-full rounded-lg border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-red-600/20"
                />
                {urlInput.length > 0 && (
                  <button
                    type="button"
                    aria-label="Clear YouTube link"
                    onClick={() => {
                      setUrlInput('');
                      setUrlError(null);
                    }}
                    className="absolute right-2.5 inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={isFetchingInfo}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
              >
                <span>{isFetchingInfo ? 'Fetching...' : 'Fetch Video'}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {urlError && (
              <div
                id="url-error-message"
                role="alert"
                className="mt-3 flex items-center gap-2 text-sm text-red-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{urlError}</span>
              </div>
            )}

            <div
              id="url-helper-text"
              className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"
            >
              <span>
                Supports youtube.com/watch, youtu.be, youtube.com/shorts, and live replays.
              </span>
              <button
                type="button"
                onClick={() => handleLoadUrl(SAMPLE_YOUTUBE_URL)}
                className="font-medium text-slate-700 underline underline-offset-4 hover:text-red-600 transition-colors whitespace-nowrap"
              >
                Try sample video
              </button>
            </div>
          </form>

          <VideoPreviewCard
            video={video}
            isFetching={isFetchingInfo}
            selectedQuality={selectedQuality}
            onSelectQuality={setSelectedQuality}
            job={activeJob}
            onStartConvert={() => void startConversion()}
            onCancelConvert={() => void cancelConversion()}
            onResetJob={() => setActiveJob(null)}
            onOpenSettings={() => setIsCookieModalOpen(true)}
          />
        </section>

        <RecentConversions
          items={history}
          onLoadUrl={handleLoadUrl}
          onRemoveItem={(jobId) => setHistory((prev) => removeHistoryItem(prev, jobId))}
          onClearAll={() => setHistory([])}
        />

        <FormatSpecs />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-5 text-xs text-slate-500">
          <span>FramePull · YouTube to MP4 Converter</span>
          <span>Only convert content you own or have permission to download.</span>
        </div>
      </footer>

      <CookieModal
        isOpen={isCookieModalOpen}
        currentCookies={sessionCookies}
        onSave={(next) => setSessionCookies(next)}
        onClose={() => setIsCookieModalOpen(false)}
      />
    </div>
  );
}
