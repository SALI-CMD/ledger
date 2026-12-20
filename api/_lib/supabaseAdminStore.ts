import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AuthenticatedAppUser,
  ChallengeRecord,
  ChallengeStatus,
  ConsumeChallengeResult,
  RateLimitDecision,
  UserSessionResolver,
  WhatsAppAuthProvisioner,
  WhatsAppStore,
  WhatsAppWebhookProcessResult,
} from './whatsappVerification.js';

export function resolveSupabaseBackendEnv(
  env: Record<string, string | undefined> = process.env
): {
  url: string;
  secretKey: string;
  publicKey: string;
} {
  const url = (
    env.SUPABASE_URL ||
    env.VITE_SUPABASE_URL ||
    ''
  ).trim();

  const rawSecret = (
    env.SUPABASE_SECRET_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();

  const rawPublic = (
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  return {
    url: url.includes('your-project-id') ? '' : url,
    secretKey:
      rawSecret.startsWith('sb_publishable_') || rawSecret.includes('your-supabase-')
        ? ''
        : rawSecret,
    publicKey:
      rawPublic.startsWith('sb_secret_') || rawPublic.includes('your-supabase-')
        ? ''
        : rawPublic,
  };
}

export function createSupabaseServiceClient(): SupabaseClient {
  const { url, secretKey } = resolveSupabaseBackendEnv();

  if (!url || !secretKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SECRET_KEY');
  }

  return createClient(url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function createSupabaseUserResolver(client: SupabaseClient): UserSessionResolver {
  return {
    async resolveUserFromAccessToken(accessToken: string): Promise<AuthenticatedAppUser | null> {
      const { data: userRes, error: authErr } = await client.auth.getUser(accessToken);
      if (authErr || !userRes.user) {
        return null;
      }

      const authUser = userRes.user;
      const { data: profileRow } = await client
        .from('users')
        .select('phone_verified')
        .eq('id', authUser.id)
        .maybeSingle();

      return {
        id: authUser.id,
        emailConfirmed: Boolean(authUser.email_confirmed_at || authUser.confirmed_at),
        phoneVerified: Boolean(profileRow?.phone_verified),
        phoneE164: authUser.phone || null,
        phoneConfirmedAt: authUser.phone_confirmed_at || null,
      };
    },
  };
}

export function createSupabaseWhatsAppStore(client: SupabaseClient): WhatsAppStore {
  return {
    async consumeRateLimit(
      bucketKey: string,
      limit: number,
      windowSeconds: number
    ): Promise<RateLimitDecision> {
      const { data, error } = await client.rpc('consume_whatsapp_rate_limit', {
        p_bucket_key: bucketKey,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      });
      if (error) {
        throw new Error(`Rate limit RPC failed: ${error.message}`);
      }
      const res = (data || {}) as {
        allowed?: boolean;
        remaining?: number;
        retry_after_seconds?: number;
      };
      return {
        allowed: Boolean(res.allowed),
        remaining: typeof res.remaining === 'number' ? res.remaining : 0,
        retryAfterSeconds:
          typeof res.retry_after_seconds === 'number' ? res.retry_after_seconds : 60,
      };
    },

    async isPhoneHashRegisteredVerified(
      phoneE164Hash: string,
      excludeUserId?: string
    ): Promise<boolean> {
      let query = client
        .from('users')
        .select('id')
        .eq('phone_verified', true)
        .eq('phone_e164_hash', phoneE164Hash);

      if (excludeUserId) {
        query = query.neq('id', excludeUserId);
      }

      const { data, error } = await query.limit(1);
      if (error) {
        throw new Error(`Phone uniqueness query failed: ${error.message}`);
      }
      return Array.isArray(data) && data.length > 0;
    },

    async createChallenge(input): Promise<{ id: string; expiresAt: string }> {
      const { data, error } = await client
        .from('whatsapp_verification_challenges')
        .insert({
          user_id: input.userId,
          code_hash: input.codeHash,
          phone_e164_hash: input.phoneE164Hash,
          origin_session_hash: input.originSessionHash,
          requested_username: input.requestedUsername,
          expires_at: input.expiresAt,
          status: 'pending',
        })
        .select('id, expires_at')
        .single();

      if (error || !data) {
        throw new Error(`Failed to persist verification challenge: ${error?.message || 'empty'}`);
      }

      return {
        id: data.id as string,
        expiresAt: data.expires_at as string,
      };
    },

    async getChallengeForSession(
      challengeId: string,
      originSessionHash: string,
      userId?: string | null
    ): Promise<ChallengeRecord | null> {
      const { data, error } = await client
        .from('whatsapp_verification_challenges')
        .select(
          'id, user_id, status, status_reason, expires_at, verified_at, consumed_at, requested_username'
        )
        .eq('id', challengeId)
        .eq('origin_session_hash', originSessionHash)
        .maybeSingle();

      if (error) {
        throw new Error(`Challenge lookup failed: ${error.message}`);
      }
      if (!data) return null;
      if (userId && data.user_id && data.user_id !== userId) return null;

      return {
        id: data.id as string,
        status: data.status as ChallengeStatus,
        statusReason: (data.status_reason as string | null) ?? null,
        expiresAt: data.expires_at as string,
        verifiedAt: (data.verified_at as string | null) ?? null,
        consumedAt: (data.consumed_at as string | null) ?? null,
        requestedUsername: (data.requested_username as string | null) ?? null,
      };
    },

    async processInboundWebhookMessage(input): Promise<WhatsAppWebhookProcessResult> {
      const { data, error } = await client.rpc('process_whatsapp_inbound_verification', {
        p_wamid: input.wamid,
        p_recipient_phone_number_id: input.recipientPhoneNumberId,
        p_code_hash: input.codeHash ?? '',
        p_sender_phone_hash: input.senderPhoneHash ?? '',
        p_has_sender_phone: input.hasSenderPhone,
        p_sender_kind: input.senderKind,
        p_is_text_command: input.isTextCommand,
      });

      if (error) {
        throw new Error(`Inbound webhook RPC failed: ${error.message}`);
      }

      const row = (data || {}) as {
        status?: WhatsAppWebhookProcessResult['status'];
        challenge_id?: string;
      };
      return {
        status: row.status || 'ignored',
        challengeId: row.challenge_id,
      };
    },

    async recordWebhookFailure(input): Promise<void> {
      await client.from('whatsapp_webhook_events').upsert(
        {
          wamid: input.wamid,
          recipient_phone_number_id: input.recipientPhoneNumberId,
          sender_kind: 'missing',
          outcome: 'error',
          error_detail: input.errorDetail.slice(0, 120),
        },
        { onConflict: 'wamid', ignoreDuplicates: true }
      );
    },

    async consumeVerifiedChallenge(
      challengeId: string,
      originSessionHash: string,
      userId?: string | null
    ): Promise<ConsumeChallengeResult> {
      const { data, error } = await client.rpc('consume_whatsapp_verification_challenge', {
        p_challenge_id: challengeId,
        p_origin_session_hash: originSessionHash,
        p_user_id: userId ?? null,
      });

      if (error) {
        throw new Error(`Consume challenge RPC failed: ${error.message}`);
      }

      const res = (data || {}) as {
        ok?: boolean;
        error?: string;
        status?: ChallengeStatus;
        challenge_id?: string;
        user_id?: string | null;
        phone_e164_hash?: string;
        requested_username?: string | null;
      };

      if (!res.ok) {
        return {
          ok: false,
          error: res.error || 'challenge_consume_failed',
          status: res.status,
        };
      }

      return {
        ok: true,
        challengeId: res.challenge_id || challengeId,
        userId: res.user_id ?? null,
        phoneE164Hash: res.phone_e164_hash || '',
        requestedUsername: res.requested_username ?? null,
      };
    },

    async markUserPhoneVerified(input): Promise<{ ok: true } | { ok: false; error: string }> {
      const { data, error } = await client.rpc('mark_user_phone_verified_server', {
        p_user_id: input.userId,
        p_phone_e164: input.phoneE164,
        p_phone_e164_hash: input.phoneE164Hash,
        p_method: input.method,
      });

      if (error) {
        return { ok: false, error: error.message };
      }

      const res = (data || {}) as { ok?: boolean; error?: string };
      if (!res.ok) {
        return { ok: false, error: res.error || 'mark_verified_failed' };
      }

      // Stamp non-user-editable app_metadata on Supabase Auth user
      const { data: userLookup } = await client.auth.admin.getUserById(input.userId);
      const existingAppMeta =
        (userLookup?.user?.app_metadata as Record<string, unknown> | undefined) || {};
      await client.auth.admin.updateUserById(input.userId, {
        phone: input.phoneE164,
        phone_confirm: true,
        app_metadata: {
          ...existingAppMeta,
          phone_verified: true,
          phone_verification_method: input.method,
          phone_e164_hash: input.phoneE164Hash,
        },
      });

      return { ok: true };
    },

    async purgeExpiredData(): Promise<void> {
      await client.rpc('purge_expired_whatsapp_verification_data', {
        p_challenge_retention_hours: 24,
        p_event_retention_days: 7,
      });
    },
  };
}

export function createSupabaseAuthProvisioner(
  adminClient: SupabaseClient
): WhatsAppAuthProvisioner {
  const { url: supabaseUrl, publicKey } = resolveSupabaseBackendEnv();

  async function mintSessionForEmail(
    email: string
  ): Promise<{ ok: true; session: { access_token: string; refresh_token: string } } | { ok: false; error: string }> {
    if (!supabaseUrl || !publicKey) {
      return { ok: false, error: 'Session signing configuration is incomplete.' };
    }

    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email,
    });

    const hashedToken = linkData?.properties?.hashed_token;
    if (linkErr || !hashedToken) {
      return {
        ok: false,
        error: linkErr?.message || 'Unable to generate authentication session.',
      };
    }

    const ephemeralClient = createClient(supabaseUrl, publicKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data: verifyData, error: verifyErr } = await ephemeralClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: 'magiclink',
    });

    if (verifyErr || !verifyData.session) {
      return {
        ok: false,
        error: verifyErr?.message || 'Unable to verify generated authentication session.',
      };
    }

    return {
      ok: true,
      session: {
        access_token: verifyData.session.access_token,
        refresh_token: verifyData.session.refresh_token,
      },
    };
  }

  return {
    async verifyLegacyCredentials(email, password) {
      if (!supabaseUrl || !publicKey) {
        return { ok: false, status: 503, error: 'Authentication service is unavailable.' };
      }
      const ephemeralClient = createClient(supabaseUrl, publicKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      });
      const { data, error } = await ephemeralClient.auth.signInWithPassword({
        email,
        password,
      });
      if (error || !data.user) {
        return { ok: false, status: 401, error: 'Invalid legacy email or password.' };
      }

      const { data: userRow } = await adminClient
        .from('users')
        .select('phone_verified')
        .eq('id', data.user.id)
        .maybeSingle();

      if (userRow?.phone_verified) {
        return {
          ok: false,
          status: 409,
          error:
            'This account is already migrated to WhatsApp sign-in. Enter your mobile number directly.',
        };
      }

      return { ok: true, userId: data.user.id };
    },

    async resolveOrCreateAndIssueSession(input) {
      let targetUserId = input.targetUserId ?? null;
      let profileCompleted = false;
      let isNewAccount = false;

      if (!targetUserId) {
        const { data: matchedRows } = await adminClient
          .from('users')
          .select('id, profile_completed')
          .or(`phone_e164_hash.eq.${input.phoneE164Hash},phone.eq.${input.phoneE164}`)
          .eq('phone_verified', true)
          .limit(1);

        if (matchedRows && matchedRows.length > 0) {
          targetUserId = matchedRows[0].id as string;
          profileCompleted = Boolean(matchedRows[0].profile_completed);
        }
      } else {
        const { data: existingRow } = await adminClient
          .from('users')
          .select('profile_completed')
          .eq('id', targetUserId)
          .maybeSingle();
        profileCompleted = Boolean(existingRow?.profile_completed);
      }

      const internalFallbackEmail = `wa_${input.phoneE164Hash.slice(0, 24)}@phone.tripledger.app`;
      let authEmail = internalFallbackEmail;

      if (targetUserId) {
        const { data: existingAuth, error: lookupErr } =
          await adminClient.auth.admin.getUserById(targetUserId);
        if (lookupErr || !existingAuth.user) {
          return { ok: false, status: 404, error: 'Account record could not be loaded.' };
        }

        const existingAppMeta =
          (existingAuth.user.app_metadata as Record<string, unknown> | undefined) || {};
        authEmail = existingAuth.user.email || internalFallbackEmail;

        const { error: updateAuthErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
          ...(existingAuth.user.email ? {} : { email: authEmail, email_confirm: true }),
          phone: input.phoneE164,
          phone_confirm: true,
          app_metadata: {
            ...existingAppMeta,
            phone_verified: true,
            phone_verification_method: input.method,
            phone_e164_hash: input.phoneE164Hash,
          },
        });
        if (updateAuthErr) {
          return { ok: false, status: 500, error: updateAuthErr.message };
        }
      } else {
        isNewAccount = true;
        profileCompleted = false;

        const { data: createdAuth, error: createErr } =
          await adminClient.auth.admin.createUser({
            email: authEmail,
            email_confirm: true,
            phone: input.phoneE164,
            phone_confirm: true,
            app_metadata: {
              phone_verified: true,
              phone_verification_method: input.method,
              phone_e164_hash: input.phoneE164Hash,
            },
            user_metadata: {
              profile_completed: false,
            },
          });

        if (createErr || !createdAuth.user) {
          const msg = createErr?.message || 'Could not create verified account.';
          return { ok: false, status: 500, error: msg };
        }
        targetUserId = createdAuth.user.id;
      }

      const { data: markRes, error: markErr } = await adminClient.rpc(
        'mark_user_phone_verified_server',
        {
          p_user_id: targetUserId,
          p_phone_e164: input.phoneE164,
          p_phone_e164_hash: input.phoneE164Hash,
          p_method: input.method,
        }
      );

      if (markErr || !(markRes as { ok?: boolean } | null)?.ok) {
        const errCode = (markRes as { error?: string } | null)?.error;
        if (errCode === 'phone_already_verified') {
          return {
            ok: false,
            status: 409,
            error: 'This phone number is already linked to another TripLedger account.',
          };
        }
        return {
          ok: false,
          status: 500,
          error: markErr?.message || 'Failed to record phone verification.',
        };
      }

      const minted = await mintSessionForEmail(authEmail);
      if ('error' in minted) {
        return { ok: false, status: 500, error: minted.error };
      }

      return {
        ok: true,
        userId: targetUserId,
        isNewAccount,
        profileCompleted,
        session: minted.session,
      };
    },
  };
}
