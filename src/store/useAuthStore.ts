import { create } from 'zustand';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

export interface AuthUser {
  id: string;
  email: string;
  displayName?: string;
}

export type BackendMode = 'selfhosted' | 'supabase' | 'offline';

interface AuthResult {
  error?: string;
  message?: string;
}

function getAuthRedirectUrl(): string {
  if (typeof window === 'undefined') return '';
  const base = import.meta.env.BASE_URL || '/';
  return `${window.location.origin}${base.endsWith('/') ? base : `${base}/`}`;
}

interface AuthStore {
  user: AuthUser | null;
  initialized: boolean;
  configured: boolean;
  backendMode: BackendMode;
  authModalOpen: boolean;
  authModalReason: string | null;

  initAuth: () => () => void;
  openAuthModal: (reason?: string) => void;
  closeAuthModal: () => void;
  signInWithPassword: (email: string, password: string) => Promise<AuthResult>;
  signUpWithPassword: (email: string, password: string) => Promise<AuthResult>;
  signInWithMagicLink: (email: string) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  user: null,
  initialized: false,
  configured: isSupabaseConfigured,
  backendMode: isSupabaseConfigured ? 'supabase' : 'offline',
  authModalOpen: false,
  authModalReason: null,

  initAuth: () => {
    // 1. Supabase cloud mode if explicitly configured via env vars
    const supabase = getSupabaseClient();
    if (supabase) {
      supabase.auth.getSession().then(({ data }) => {
        const u = data.session?.user;
        set({
          user: u ? { id: u.id, email: u.email ?? '' } : null,
          initialized: true,
          configured: true,
          backendMode: 'supabase',
        });
      });

      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        const u = session?.user;
        set({
          user: u ? { id: u.id, email: u.email ?? '' } : null,
          initialized: true,
          configured: true,
          backendMode: 'supabase',
          ...(u ? { authModalOpen: false, authModalReason: null } : {}),
        });
      });

      return () => {
        listener.subscription.unsubscribe();
      };
    }

    // 2. Auto-detect Self-Hosted Docker / PostgreSQL backend at `/api/health`
    let cancelled = false;
    (async () => {
      try {
        const healthRes = await fetch('/api/health', { credentials: 'include' });
        if (!healthRes.ok) throw new Error('No self-hosted API');
        const health = (await healthRes.json()) as { ok?: boolean; db?: boolean };
        if (cancelled) return;

        if (health.ok && health.db) {
          const meRes = await fetch('/api/auth/me', { credentials: 'include' });
          const meData = meRes.ok ? ((await meRes.json()) as { user: AuthUser | null }) : { user: null };
          if (cancelled) return;
          set({
            user: meData.user,
            initialized: true,
            configured: true,
            backendMode: 'selfhosted',
          });
          return;
        }
      } catch {
        // Offline / pure frontend dev mode
      }
      if (!cancelled) {
        set({ initialized: true, user: null, configured: false, backendMode: 'offline' });
      }
    })();

    return () => {
      cancelled = true;
    };
  },

  openAuthModal: (reason) => set({ authModalOpen: true, authModalReason: reason ?? null }),
  closeAuthModal: () => set({ authModalOpen: false, authModalReason: null }),

  signInWithPassword: async (email, password) => {
    const mode = get().backendMode;
    if (mode === 'selfhosted') {
      try {
        const res = await fetch('/api/auth/signin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as { user?: AuthUser; error?: string };
        if (!res.ok || !data.user) {
          return { error: data.error || 'Sign in failed.' };
        }
        set({ user: data.user, authModalOpen: false, authModalReason: null });
        return {};
      } catch {
        return { error: 'Could not reach server.' };
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) return { error: 'Backend is not configured yet.' };
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    return {};
  },

  signUpWithPassword: async (email, password) => {
    const mode = get().backendMode;
    if (mode === 'selfhosted') {
      try {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as { user?: AuthUser; error?: string };
        if (!res.ok || !data.user) {
          return { error: data.error || 'Sign up failed.' };
        }
        set({ user: data.user, authModalOpen: false, authModalReason: null });
        return {};
      } catch {
        return { error: 'Could not reach server.' };
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) return { error: 'Backend is not configured yet.' };
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: getAuthRedirectUrl() },
    });
    if (error) return { error: error.message };
    if (data.user && !data.session) {
      return { message: 'Check your inbox to confirm your email address.' };
    }
    return {};
  },

  signInWithMagicLink: async (email) => {
    const supabase = getSupabaseClient();
    if (!supabase) return { error: 'Magic link is only available with Supabase.' };
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: getAuthRedirectUrl() },
    });
    if (error) return { error: error.message };
    return { message: 'Magic sign-in link sent! Check your email inbox.' };
  },

  signInWithGoogle: async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return { error: 'Google OAuth is only available with Supabase.' };
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: getAuthRedirectUrl() },
    });
    if (error) return { error: error.message };
    return {};
  },

  signOut: async () => {
    const mode = get().backendMode;
    if (mode === 'selfhosted') {
      await fetch('/api/auth/signout', { method: 'POST', credentials: 'include' }).catch(() => {});
      set({ user: null });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    set({ user: null });
  },
}));
