import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function cleanEnv(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().replace(/^["']|["']$/g, '').trim();
  return trimmed || undefined;
}

export function resolveClientSupabaseConfig(env: {
  url?: string;
  publishableKey?: string;
  anonKey?: string;
}): {
  supabaseUrl: string | undefined;
  supabaseKey: string | undefined;
  isConfigured: boolean;
} {
  const supabaseUrl = cleanEnv(env.url);
  const candidateKey = cleanEnv(env.publishableKey) || cleanEnv(env.anonKey);

  // Never allow a backend secret key (sb_secret_*) to configure the browser client
  const isSafePublicKey =
    Boolean(candidateKey) &&
    !candidateKey!.startsWith('sb_secret_') &&
    !candidateKey!.includes('your-supabase-');

  const isValidUrl =
    Boolean(supabaseUrl) &&
    /^https?:\/\//i.test(supabaseUrl!) &&
    !supabaseUrl!.includes('your-project-id');

  return {
    supabaseUrl,
    supabaseKey: isSafePublicKey ? candidateKey : undefined,
    isConfigured: Boolean(isValidUrl && isSafePublicKey),
  };
}

const resolvedClient = resolveClientSupabaseConfig({
  url: import.meta.env.VITE_SUPABASE_URL,
  publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
});

const supabaseUrl = resolvedClient.supabaseUrl;
const supabaseAnonKey = resolvedClient.supabaseKey;

export const isSupabaseConfigured = resolvedClient.isConfigured;

if (!isSupabaseConfigured && typeof console !== 'undefined') {
  console.warn(
    '[TripLedger] Supabase environment variables (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY) are not configured cleanly.'
  );
}

const REMEMBER_ME_KEY = 'triple_ledger_remember_me';

export function getRememberMePreference(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    return window.localStorage.getItem(REMEMBER_ME_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setRememberMePreference(remember: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(REMEMBER_ME_KEY, remember ? 'true' : 'false');
    // If turning off Remember Me, clear persisted auth keys from localStorage so session stays tab-scoped
    if (!remember) {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith('sb-')) toRemove.push(k);
      }
      toRemove.forEach((k) => window.localStorage.removeItem(k));
    }
  } catch {
    // ignore storage errors
  }
}

export function hasStoredSupabaseSession(): boolean {
  if (typeof window === 'undefined') return false;
  const checkStorage = (store: Storage | undefined): boolean => {
    if (!store) return false;
    try {
      for (let i = 0; i < store.length; i++) {
        const key = store.key(i);
        if (!key || !key.startsWith('sb-') || !key.endsWith('-auth-token')) continue;
        const raw = store.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw) as {
          refresh_token?: string;
          access_token?: string;
          user?: { id?: string };
        } | null;
        if (parsed && (parsed.refresh_token || (parsed.access_token && parsed.user?.id))) {
          return true;
        }
      }
    } catch {
      return false;
    }
    return false;
  };
  return checkStorage(window.localStorage) || checkStorage(window.sessionStorage);
}

const memoryFallbackStorage = new Map<string, string>();

const safeAuthStorage = {
  getItem(key: string): string | null {
    try {
      const localVal = window.localStorage.getItem(key);
      if (localVal !== null) return localVal;
    } catch {
      // ignore
    }
    try {
      const sessionVal = window.sessionStorage.getItem(key);
      if (sessionVal !== null) return sessionVal;
    } catch {
      // ignore
    }
    return memoryFallbackStorage.get(key) ?? null;
  },
  setItem(key: string, value: string): void {
    const useLocal = getRememberMePreference();
    try {
      if (useLocal) {
        window.localStorage.setItem(key, value);
        try {
          window.sessionStorage.removeItem(key);
        } catch {
          // ignore
        }
      } else {
        window.sessionStorage.setItem(key, value);
        try {
          window.localStorage.removeItem(key);
        } catch {
          // ignore
        }
      }
    } catch {
      memoryFallbackStorage.set(key, value);
    }
  },
  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // ignore
    }
    memoryFallbackStorage.delete(key);
  },
};

function initSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  try {
    return createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
        storage: typeof window !== 'undefined' ? safeAuthStorage : undefined,
      },
    });
  } catch (err) {
    if (typeof console !== 'undefined') {
      console.error('[TripLedger] Failed to initialize Supabase client:', err);
    }
    return null;
  }
}

export const supabase: SupabaseClient | null = initSupabase();
