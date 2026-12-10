import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  RotateCcw,
  X,
} from 'lucide-react';
import type { ConversionJobState, VideoMetadata } from '../types/converter';
import {
  formatBytes,
  formatDuration,
  QUALITY_PRESETS,
  type QualityPreset,
} from '../utils/youtube';

interface VideoPreviewCardProps {
  video: VideoMetadata | null;
  isFetching: boolean;
  selectedQuality: QualityPreset;
  onSelectQuality: (quality: QualityPreset) => void;
  job: ConversionJobState | null;
  onStartConvert: () => void;
  onCancelConvert: () => void;
  onResetJob: () => void;
  onOpenSettings: () => void;
}

export const VideoPreviewCard: React.FC<VideoPreviewCardProps> = ({
  video,
  isFetching,
  selectedQuality,
  onSelectQuality,
  job,
  onStartConvert,
  onCancelConvert,
  onResetJob,
  onOpenSettings,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [video?.videoId]);

  if (isFetching) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading YouTube video details"
        className="mt-6 rounded-xl border border-slate-200 bg-white p-6"
      >
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[320px_1fr] items-stretch">
          <div className="aspect-video w-full animate-pulse rounded-lg bg-slate-200" />
          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="h-6 w-3/4 animate-pulse rounded bg-slate-200" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[0, 1, 2, 3].map((slot) => (
                <div key={slot} className="h-14 animate-pulse rounded-lg bg-slate-100" />
              ))}
            </div>
            <div className="h-11 w-44 animate-pulse rounded-lg bg-slate-200" />
          </div>
        </div>
      </div>
    );
  }

  if (!video) {
    return null;
  }

  const isRunning =
    job !== null &&
    (job.status === 'queued' ||
      job.status === 'fetching' ||
      job.status === 'downloading' ||
      job.status === 'converting');

  const isCompleted = job?.status === 'completed';
  const isFailed = job?.status === 'failed';

  return (
    <section
      aria-label="Video conversion workspace"
      className="mt-6 rounded-xl border border-slate-200 bg-white p-6"
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[320px_1fr] items-stretch">
        <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-slate-900 md:h-full">
          {!imgFailed ? (
            <img
              src={video.thumbnailUrl}
              alt={`Thumbnail for ${video.title}`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-slate-800 to-slate-900 px-4 text-center text-slate-300">
              <Film className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <span className="line-clamp-2 text-xs font-medium text-slate-200">
                {video.title}
              </span>
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
          <span className="absolute bottom-2.5 right-2.5 rounded bg-black/85 px-2 py-0.5 font-mono text-xs font-medium text-white tabular-nums">
            {video.durationSeconds > 0 ? formatDuration(video.durationSeconds) : 'YouTube'}
          </span>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-5">
          <div>
            <h2 className="font-display text-xl font-bold leading-snug text-slate-900">
              {video.title}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span>{video.author}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {video.durationSeconds > 0 ? formatDuration(video.durationSeconds) : 'Length pending'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs text-slate-400">{video.videoId}</span>
            </div>
          </div>

          {video.notice && !isRunning && !isCompleted && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <p className="leading-relaxed">{video.notice}</p>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[36px] shrink-0 rounded-md border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap"
              >
                Session Options
              </button>
            </div>
          )}

          {!isRunning && !isCompleted && (
            <div>
              <p className="mb-2 text-xs font-medium text-slate-600">
                Select MP4 Resolution
              </p>
              <div
                role="radiogroup"
                aria-label="MP4 Resolution"
                className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              >
                {QUALITY_PRESETS.map((preset) => {
                  const active = selectedQuality === preset.id;
                  const supported = video.availableQualities.includes(preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={!supported}
                      onClick={() => onSelectQuality(preset.id)}
                      className={`flex min-h-[54px] flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 ${
                        active
                          ? 'border-red-600 bg-red-50/70 text-slate-900'
                          : supported
                            ? 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                            : 'cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400 opacity-60'
                      }`}
                    >
                      <span className="font-mono text-sm font-semibold tabular-nums whitespace-nowrap">
                        {preset.id}p MP4
                      </span>
                      <span className="text-xs text-slate-500 whitespace-nowrap">
                        {supported ? preset.resolution : 'Unavailable'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {isRunning && job && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                  <Loader2 className="h-4 w-4 animate-spin text-red-600" aria-hidden="true" />
                  <span>{job.stageLabel}</span>
                </div>
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {job.progress}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={job.progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="MP4 conversion progress"
                className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
              >
                <div
                  className="h-full bg-red-600 transition-all duration-200"
                  style={{ width: `${Math.max(4, job.progress)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Output target: {job.quality}p H.264 / AAC</span>
                <button
                  type="button"
                  onClick={onCancelConvert}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            </div>
          )}

          {isFailed && job && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="font-medium">Could not convert video to MP4</p>
                  <p className="text-red-800 leading-relaxed">{job.error}</p>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onStartConvert}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry Conversion
                    </button>
                    {job.needsCookies && (
                      <button
                        type="button"
                        onClick={onOpenSettings}
                        className="min-h-[38px] rounded-md border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium text-red-900 hover:bg-red-100 transition-colors whitespace-nowrap"
                      >
                        Add YouTube Cookies
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {isCompleted && job && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    <span>MP4 ready to download</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="truncate max-w-[260px] font-medium text-slate-800">
                      {job.filename}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatBytes(job.fileSizeBytes)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{job.quality}p H.264 / AAC</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={`/api/download/${job.jobId}`}
                    download={job.filename}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download MP4
                  </a>
                  <button
                    type="button"
                    onClick={onResetJob}
                    className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    Choose Another Quality
                  </button>
                </div>
              </div>
            </div>
          )}

          {!isRunning && !isCompleted && (
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
              <span className="text-xs text-slate-500">
                Fast-start MP4 container · H.264 video + AAC stereo audio
              </span>
              <button
                type="button"
                onClick={onStartConvert}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-red-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2"
              >
                <Film className="h-4 w-4" aria-hidden="true" />
                Convert to MP4
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
