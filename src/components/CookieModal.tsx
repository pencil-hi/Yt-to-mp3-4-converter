import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface CookieModalProps {
  isOpen: boolean;
  currentCookies: string;
  onSave: (cookies: string) => void;
  onClose: () => void;
}

export const CookieModal: React.FC<CookieModalProps> = ({
  isOpen,
  currentCookies,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState(currentCookies);

  useEffect(() => {
    setDraft(currentCookies);
  }, [currentCookies, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cookie-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 px-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="cookie-modal-title" className="font-display text-lg font-bold text-slate-900">
              YouTube Session Options
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Optional Cookie header used only for this session in memory if YouTube requests verification from cloud server IPs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session options"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSave(draft.trim());
            onClose();
          }}
          className="mt-5 space-y-4"
        >
          <div>
            <label
              htmlFor="youtube-cookie-input"
              className="block text-xs font-medium text-slate-700"
            >
              YouTube Cookie Header (optional)
            </label>
            <textarea
              id="youtube-cookie-input"
              rows={4}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="VISITOR_INFO1_LIVE=...; SID=...; SAPISID=..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/20"
            />
            <p className="mt-1.5 text-xs text-slate-500">
              Never stored in browser localStorage. Cleared automatically when you close or refresh this tab.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            {currentCookies && (
              <button
                type="button"
                onClick={() => {
                  onSave('');
                  onClose();
                }}
                className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Clear Cookies
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              Save for Session
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
