import React, { useEffect, useState } from 'react';
import { X, Share2, Copy, Check, Cloud, Link2, Sparkles, Lock } from 'lucide-react';
import { usePuzzleStore } from '../store/usePuzzleStore';
import { useAuthStore } from '../store/useAuthStore';
import { buildShareUrl } from '../store/cloudSync';

export const ShareModal: React.FC = () => {
  const { shareModalOpen, closeShareModal, config, publishAndGetShareUrl } = usePuzzleStore();
  const { user, configured, openAuthModal } = useAuthStore();

  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (shareModalOpen && config?.shareSlug) {
      setShareUrl(buildShareUrl(config.shareSlug));
      setError(null);
    } else if (shareModalOpen) {
      setShareUrl(null);
      setError(null);
    }
  }, [shareModalOpen, config?.shareSlug]);

  if (!shareModalOpen || !config) return null;

  const handlePublish = async () => {
    setPublishing(true);
    setError(null);
    try {
      const url = await publishAndGetShareUrl();
      setShareUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create share link.');
    } finally {
      setPublishing(false);
    }
  };

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const totalPieces = config.rows * config.cols;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-3xl bg-stone-900 border border-stone-700/80 p-6 shadow-2xl">
        <button
          type="button"
          onClick={closeShareModal}
          className="absolute top-4 right-4 p-2 rounded-xl hover:bg-stone-800 text-stone-400 hover:text-stone-200 transition cursor-pointer"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
            <Share2 className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-stone-100">Share This Puzzle</h2>
            <p className="text-xs text-stone-400">
              Friends get the exact same photo &amp; seeded piece cut
            </p>
          </div>
        </div>

        {/* Puzzle Cut Summary */}
        <div className="rounded-2xl bg-stone-950/70 border border-stone-800 p-3.5 mb-4 flex items-center justify-between text-xs">
          <div>
            <div className="font-semibold text-stone-100">{config.title}</div>
            <div className="text-stone-400 mt-0.5">
              {config.aspectRatioId} • {totalPieces} pieces • Cut #{config.seed % 100000}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-medium">
            {config.rotationEnabled ? '90° Rotate' : 'Upright'}
          </span>
        </div>

        {!configured ? (
          <div className="rounded-2xl bg-stone-950/80 border border-amber-500/30 p-4 text-xs text-stone-300 space-y-2">
            <div className="font-semibold text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              Backend Required for Share Links
            </div>
            <p className="text-stone-400 leading-relaxed">
              Run <code className="text-amber-200">docker compose up -d --build</code> to enable
              self-hosted PostgreSQL + image storage, or configure Supabase in{' '}
              <code className="text-amber-200">.env.local</code>.
            </p>
          </div>
        ) : !user ? (
          <div className="rounded-2xl bg-stone-950/80 border border-stone-800 p-4 text-center space-y-3">
            <Lock className="w-7 h-7 text-amber-400 mx-auto" />
            <p className="text-xs text-stone-300">
              Sign in to upload this puzzle&apos;s cropped photo and generate a permanent shareable
              link.
            </p>
            <button
              type="button"
              onClick={() => {
                closeShareModal();
                openAuthModal('Sign in to publish and share your puzzle link');
              }}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-sm transition cursor-pointer"
            >
              Sign In to Share
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {error && (
              <div className="rounded-xl bg-red-950/60 border border-red-500/40 px-3 py-2 text-xs text-red-200">
                {error}
              </div>
            )}

            {shareUrl ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2 p-2 rounded-xl bg-stone-950 border border-emerald-500/35">
                  <Link2 className="w-4 h-4 text-emerald-400 shrink-0 ml-1" />
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    className="flex-1 bg-transparent text-xs text-stone-200 focus:outline-none truncate"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied!' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-stone-400 flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                  Published to cloud — anyone with this link can pour &amp; play.
                </p>
              </div>
            ) : (
              <button
                type="button"
                disabled={publishing}
                onClick={() => void handlePublish()}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-stone-950 font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Cloud className="w-4 h-4" />
                {publishing ? 'Uploading & Creating Link...' : 'Publish & Create Share Link'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
