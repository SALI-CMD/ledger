import { describe, expect, it } from 'vitest';
import { resolveClientSupabaseConfig } from './supabase';
import { resolveSupabaseBackendEnv } from '../../api/_lib/supabaseAdminStore';

describe('Supabase API key validation & backward compatibility', () => {
  it('prefers new VITE_SUPABASE_PUBLISHABLE_KEY in the browser client and rejects sb_secret_ keys', () => {
    const modern = resolveClientSupabaseConfig({
      url: 'https://demo.supabase.co',
      publishableKey: 'sb_publishable_new_key_123',
      anonKey: 'legacy_anon_jwt',
    });
    expect(modern.isConfigured).toBe(true);
    expect(modern.supabaseKey).toBe('sb_publishable_new_key_123');

    // Backward-compatible legacy fallback
    const legacy = resolveClientSupabaseConfig({
      url: 'https://demo.supabase.co',
      anonKey: 'legacy_anon_jwt',
    });
    expect(legacy.isConfigured).toBe(true);
    expect(legacy.supabaseKey).toBe('legacy_anon_jwt');

    // Must never allow a backend secret key in the browser client
    const leakedSecret = resolveClientSupabaseConfig({
      url: 'https://demo.supabase.co',
      publishableKey: 'sb_secret_should_never_be_in_browser',
    });
    expect(leakedSecret.isConfigured).toBe(false);
    expect(leakedSecret.supabaseKey).toBeUndefined();
  });

  it('prefers new SUPABASE_SECRET_KEY in backend and supports SUPABASE_SERVICE_ROLE_KEY fallback', () => {
    const modern = resolveSupabaseBackendEnv({
      SUPABASE_URL: 'https://demo.supabase.co',
      SUPABASE_SECRET_KEY: 'sb_secret_new_key_123',
      SUPABASE_SERVICE_ROLE_KEY: 'legacy_service_role',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_new_key_123',
    });
    expect(modern.url).toBe('https://demo.supabase.co');
    expect(modern.secretKey).toBe('sb_secret_new_key_123');
    expect(modern.publicKey).toBe('sb_publishable_new_key_123');

    const legacy = resolveSupabaseBackendEnv({
      VITE_SUPABASE_URL: 'https://demo.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'legacy_service_role',
      VITE_SUPABASE_ANON_KEY: 'legacy_anon_jwt',
    });
    expect(legacy.secretKey).toBe('legacy_service_role');
    expect(legacy.publicKey).toBe('legacy_anon_jwt');

    // Must reject publishable keys passed as secret keys or secret keys passed as public keys
    const mismatched = resolveSupabaseBackendEnv({
      SUPABASE_URL: 'https://demo.supabase.co',
      SUPABASE_SECRET_KEY: 'sb_publishable_wrong_role',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_wrong_role',
    });
    expect(mismatched.secretKey).toBe('');
    expect(mismatched.publicKey).toBe('');
  });
});
