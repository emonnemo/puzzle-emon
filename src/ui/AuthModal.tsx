import React, { useState } from 'react';
import { X, Mail, Lock, Sparkles, Cloud, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';

export const AuthModal: React.FC = () => {
  const {
    authModalOpen,
    authModalReason,
    configured,
    backendMode,
    closeAuthModal,
    signInWithPassword,
    signUpWithPassword,
    signInWithMagicLink,
    signInWithGoogle,
  } = useAuthStore();

  const [mode, setMode] = useState<'signin' | 'signup' | 'magic'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);

    const res =
      mode === 'signin'
        ? await signInWithPassword(email.trim(), password)
        : mode === 'signup'
        ? await signUpWithPassword(email.trim(), password)
        : await signInWithMagicLink(email.trim());

    setBusy(false);
    if (res.error) setError(res.error);
    if (res.message) setInfo(res.message);
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    const res = await signInWithGoogle();
    setBusy(false);
    if (res.error) setError(res.error);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-3xl bg-stone-900 border border-stone-700/80 p-6 shadow-2xl">
        <button
          type="button"
          onClick={closeAuthModal}
          className="absolute top-4 right-4 p-2 rounded-xl hover:bg-stone-800 text-stone-400 hover:text-stone-200 transition cursor-pointer"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
            <Cloud className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-stone-100">Cloud Studio Account</h2>
            <p className="text-xs text-stone-400">
              {authModalReason || 'Sync puzzles across devices & create shareable links'}
            </p>
          </div>
        </div>

        {!configured ? (
          <div className="rounded-2xl bg-stone-950/80 border border-amber-500/30 p-4 text-xs text-stone-300 space-y-2.5">
            <div className="font-semibold text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" />
              Connect Self-Hosted Docker Postgres (or Supabase)
            </div>
            <p className="text-stone-400 leading-relaxed">
              Local offline saves already work automatically! To enable accounts, cross-device
              cloud saves, and shareable puzzle links:
            </p>
            <ol className="list-decimal list-inside space-y-1.5 text-stone-300">
              <li>
                Run <code className="text-amber-200">docker compose up -d --build</code> to launch
                Puzzle Emon + PostgreSQL on your server (auto-migrates on boot).
              </li>
              <li>
                Or configure Supabase keys in <code className="text-amber-200">.env.local</code>.
              </li>
            </ol>
          </div>
        ) : (
          <>
            {/* Mode tabs */}
            <div
              className={`grid ${
                backendMode === 'supabase' ? 'grid-cols-3' : 'grid-cols-2'
              } gap-1 p-1 rounded-xl bg-stone-950/80 border border-stone-800 mb-4 text-xs`}
            >
              {(
                backendMode === 'supabase'
                  ? ([
                      ['signin', 'Sign In'],
                      ['signup', 'Sign Up'],
                      ['magic', 'Magic Link'],
                    ] as const)
                  : ([
                      ['signin', 'Sign In'],
                      ['signup', 'Create Account'],
                    ] as const)
              ).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setError(null);
                    setInfo(null);
                  }}
                  className={`py-1.5 rounded-lg font-medium transition cursor-pointer ${
                    mode === m
                      ? 'bg-amber-500 text-stone-950 font-semibold'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {error && (
              <div className="mb-3 rounded-xl bg-red-950/60 border border-red-500/40 px-3 py-2.5 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {info && (
              <div className="mb-3 rounded-xl bg-emerald-950/60 border border-emerald-500/40 px-3 py-2.5 text-xs text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{info}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="block text-[11px] font-medium text-stone-400 mb-1">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950/80 border border-stone-700/80 text-sm text-stone-100 focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {mode !== 'magic' && (
                <div>
                  <label className="block text-[11px] font-medium text-stone-400 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-stone-950/80 border border-stone-700/80 text-sm text-stone-100 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 font-bold text-sm transition cursor-pointer"
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'signin'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Magic Link'}
              </button>
            </form>

            {backendMode === 'supabase' && (
              <>
                <div className="my-4 flex items-center gap-3 text-[11px] text-stone-500">
                  <div className="flex-1 h-px bg-stone-800" />
                  <span>or</span>
                  <div className="flex-1 h-px bg-stone-800" />
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGoogle()}
                  className="w-full py-2.5 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-100 text-sm font-medium transition cursor-pointer"
                >
                  Continue with Google
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
