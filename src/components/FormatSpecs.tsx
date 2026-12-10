import React from 'react';
import { QUALITY_PRESETS } from '../utils/youtube';

export const FormatSpecs: React.FC = () => {
  return (
    <>
      <section id="formats" aria-labelledby="formats-heading" className="mt-16">
        <div className="border-b border-slate-200 pb-4">
          <h2 id="formats-heading" className="font-display text-xl font-bold text-slate-900">
            Supported MP4 Output Profiles
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Every file is muxed into a fast-start MP4 container ready for desktop, mobile, and editing timelines.
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {QUALITY_PRESETS.map((preset) => (
            <div
              key={preset.id}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {preset.label}
              </p>
              <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                {preset.resolution} · {preset.container}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {preset.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section id="guide" aria-labelledby="guide-heading" className="mt-16 pb-10">
        <div className="border-b border-slate-200 pb-4">
          <h2 id="guide-heading" className="font-display text-xl font-bold text-slate-900">
            How Conversion Works
          </h2>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-semibold text-slate-900">
              01. Paste any YouTube URL
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Works with standard watch links, shortened youtu.be URLs, live stream replays, and YouTube Shorts.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-semibold text-slate-900">
              02. Choose MP4 quality
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Youtube to MP4 Converter inspects available video and audio tracks and lets you pick 1080p, 720p, 480p, or 360p.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-display text-base font-semibold text-slate-900">
              03. Remux and download
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              FFmpeg combines video and AAC audio into a fast-start MP4 file you can save directly to your device.
            </p>
          </div>
        </div>
      </section>
    </>
  );
};
