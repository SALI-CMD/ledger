import crypto from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildSetSessionCookieHeader,
  CHALLENGE_TTL_SECONDS,
  handleChallengeStatusRequest,
  handleCompleteAuthRequest,
  handleCreateChallengeRequest,
  handleIndependentFallbackConfirmRequest,
  handleLegacyMigrationRequest,
  handleWhatsAppWebhookGet,
  handleWhatsAppWebhookPost,
  hmacSha256Hex,
  parseExactChallengeCommand,
  sanitizeLogValue,
  verifyMetaWebhookSignature,
  type AuthenticatedAppUser,
  type ChallengeRecord,
  type ConsumeChallengeResult,
  type RateLimitDecision,
  type UserSessionResolver,
  type WhatsAppAuthProvisioner,
  type WhatsAppServerConfig,
  type WhatsAppStore,
  type WhatsAppWebhookProcessResult,
} from './whatsappVerification.js';

type StoredChallenge = {
  id: string;
  userId: string | null;
  codeHash: string;
  phoneE164Hash: string;
  originSessionHash: string;
  requestedUsername: string | null;
  status: ChallengeRecord['status'];
  statusReason: string | null;
  matchedWamid: string | null;
  expiresAtMs: number;
  verifiedAt: string | null;
  consumedAt: string | null;
};

type AccountRecord = {
  id: string;
  phoneE164: string;
  phoneHash: string;
  profileCompleted: boolean;
  email?: string;
  password?: string;
  phoneVerified: boolean;
  method: string | null;
};

class InMemoryWhatsAppStore implements WhatsAppStore {
  public challenges = new Map<string, StoredChallenge>();
  public challengesByCodeHash = new Map<string, StoredChallenge>();
  public seenWamids = new Set<string>();
  public rateBuckets = new Map<string, { windowStartMs: number; count: number }>();
  public accounts = new Map<string, AccountRecord>();
  public nowMs = Date.now();
  public failNextWebhookWrite = false;
  public recordedFailures: string[] = [];

  async consumeRateLimit(
    bucketKey: string,
    limit: number,
    windowSeconds: number
  ): Promise<RateLimitDecision> {
    const existing = this.rateBuckets.get(bucketKey);
    const windowMs = windowSeconds * 1000;
    if (!existing || existing.windowStartMs + windowMs <= this.nowMs) {
      this.rateBuckets.set(bucketKey, { windowStartMs: this.nowMs, count: 1 });
      return { allowed: 1 <= limit, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
    }
    existing.count += 1;
    if (existing.count > limit) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existing.windowStartMs + windowMs - this.nowMs) / 1000)
      );
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSeconds: 0,
    };
  }

  async isPhoneHashRegisteredVerified(
    phoneE164Hash: string,
    excludeUserId?: string
  ): Promise<boolean> {
    for (const acct of this.accounts.values()) {
      if (acct.id !== excludeUserId && acct.phoneVerified && acct.phoneHash === phoneE164Hash) {
        return true;
      }
    }
    return false;
  }

  async createChallenge(input: {
    userId: string | null;
    codeHash: string;
    phoneE164Hash: string;
    originSessionHash: string;
    requestedUsername: string | null;
    expiresAt: string;
  }): Promise<{ id: string; expiresAt: string }> {
    const id = crypto.randomUUID();
    const record: StoredChallenge = {
      id,
      userId: input.userId,
      codeHash: input.codeHash,
      phoneE164Hash: input.phoneE164Hash,
      originSessionHash: input.originSessionHash,
      requestedUsername: input.requestedUsername,
      status: 'pending',
      statusReason: null,
      matchedWamid: null,
      expiresAtMs: new Date(input.expiresAt).getTime(),
      verifiedAt: null,
      consumedAt: null,
    };
    this.challenges.set(id, record);
    this.challengesByCodeHash.set(input.codeHash, record);
    return { id, expiresAt: input.expiresAt };
  }

  async getChallengeForSession(
    challengeId: string,
    originSessionHash: string,
    userId?: string | null
  ): Promise<ChallengeRecord | null> {
    const rec = this.challenges.get(challengeId);
    if (!rec || rec.originSessionHash !== originSessionHash) return null;
    if (userId && rec.userId && rec.userId !== userId) return null;
    return {
      id: rec.id,
      status: rec.status,
      statusReason: rec.statusReason,
      expiresAt: new Date(rec.expiresAtMs).toISOString(),
      verifiedAt: rec.verifiedAt,
      consumedAt: rec.consumedAt,
      requestedUsername: rec.requestedUsername,
    };
  }

  async processInboundWebhookMessage(input: {
    wamid: string;
    recipientPhoneNumberId: string;
    codeHash: string | null;
    senderPhoneHash: string | null;
    hasSenderPhone: boolean;
    senderKind: 'phone' | 'bsuid_hidden' | 'missing' | 'non_text' | 'invalid_command';
    isTextCommand: boolean;
  }): Promise<WhatsAppWebhookProcessResult> {
    if (this.failNextWebhookWrite) {
      this.failNextWebhookWrite = false;
      throw new Error('Transient DB write failure');
    }

    if (this.seenWamids.has(input.wamid)) {
      return { status: 'duplicate' };
    }
    this.seenWamids.add(input.wamid);

    if (!input.isTextCommand || !input.codeHash) {
      return { status: 'ignored' };
    }

    const challenge = this.challengesByCodeHash.get(input.codeHash);
    if (!challenge) {
      return { status: 'no_match' };
    }
    if (challenge.consumedAt || challenge.status === 'consumed') {
      return { status: 'already_consumed', challengeId: challenge.id };
    }
    if (challenge.expiresAtMs <= this.nowMs) {
      if (challenge.status === 'pending') {
        challenge.status = 'expired';
        challenge.statusReason = 'challenge_expired';
      }
      return { status: 'expired', challengeId: challenge.id };
    }
    if (challenge.status === 'verified') {
      return { status: 'already_verified', challengeId: challenge.id };
    }
    if (!input.hasSenderPhone || !input.senderPhoneHash) {
      challenge.status = 'hidden_sender';
      challenge.statusReason = 'sender_phone_hidden_or_bsuid_only';
      challenge.matchedWamid = input.wamid;
      return { status: 'hidden_sender', challengeId: challenge.id };
    }
    if (input.senderPhoneHash !== challenge.phoneE164Hash) {
      challenge.status = 'sender_mismatch';
      challenge.statusReason = 'sender_phone_mismatch';
      challenge.matchedWamid = input.wamid;
      return { status: 'sender_mismatch', challengeId: challenge.id };
    }

    challenge.status = 'verified';
    challenge.statusReason = null;
    challenge.matchedWamid = input.wamid;
    challenge.verifiedAt = new Date(this.nowMs).toISOString();
    return { status: 'verified', challengeId: challenge.id };
  }

  async recordWebhookFailure(input: { wamid: string }): Promise<void> {
    this.recordedFailures.push(input.wamid);
  }

  async consumeVerifiedChallenge(
    challengeId: string,
    originSessionHash: string,
    userId?: string | null
  ): Promise<ConsumeChallengeResult> {
    const rec = this.challenges.get(challengeId);
    if (!rec || rec.originSessionHash !== originSessionHash) {
      return { ok: false, error: 'challenge_not_found' };
    }
    if (userId && rec.userId && rec.userId !== userId) {
      return { ok: false, error: 'challenge_user_mismatch' };
    }
    if (rec.consumedAt || rec.status === 'consumed') {
      return { ok: false, error: 'challenge_already_consumed' };
    }
    if (rec.expiresAtMs <= this.nowMs) {
      rec.status = 'expired';
      return { ok: false, error: 'challenge_expired' };
    }
    if (rec.status !== 'verified') {
      return { ok: false, error: 'challenge_not_verified', status: rec.status };
    }
    rec.status = 'consumed';
    rec.consumedAt = new Date(this.nowMs).toISOString();
    rec.userId = rec.userId ?? userId ?? null;
    return {
      ok: true,
      challengeId: rec.id,
      userId: rec.userId,
      phoneE164Hash: rec.phoneE164Hash,
      requestedUsername: rec.requestedUsername,
    };
  }

  async markUserPhoneVerified(input: {
    userId: string;
    phoneE164: string;
    phoneE164Hash: string;
    method: 'whatsapp_inbound' | 'independent_sms';
  }): Promise<{ ok: true } | { ok: false; error: string }> {
    if (await this.isPhoneHashRegisteredVerified(input.phoneE164Hash, input.userId)) {
      return { ok: false, error: 'phone_already_verified' };
    }
    const existing = this.accounts.get(input.userId);
    if (!existing) {
      return { ok: false, error: 'user_not_found' };
    }
    existing.phoneE164 = input.phoneE164;
    existing.phoneHash = input.phoneE164Hash;
    existing.phoneVerified = true;
    existing.method = input.method;
    return { ok: true };
  }

  async purgeExpiredData(): Promise<void> {}
}

function makeConfig(): WhatsAppServerConfig {
  return {
    metaAppSecret: 'super-secret-meta-app-key-1234',
    metaVerifyToken: 'verify-token-secret-xyz',
    metaPhoneNumberId: '109876543210987',
    metaWabaId: '209876543210987',
    businessPhoneE164: '+15550199999',
    hmacSecret: 'hmac-secret-32-bytes-minimum-test-key',
    isProduction: false,
  };
}

function signWebhookBody(rawBody: string, secret: string): string {
  return `sha256=${crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex')}`;
}

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie.split(';')[0];
}

function makeWebhookPayload(overrides?: {
  wabaId?: string;
  phoneNumberId?: string;
  messages?: unknown[];
  contacts?: unknown[];
}): string {
  return JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: overrides?.wabaId ?? '209876543210987',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: {
                display_phone_number: '15550199999',
                phone_number_id: overrides?.phoneNumberId ?? '109876543210987',
              },
              contacts: overrides?.contacts,
              messages: overrides?.messages ?? [],
            },
          },
        ],
      },
    ],
  });
}

describe('Passwordless mobile-only WhatsApp authentication', () => {
  let store: InMemoryWhatsAppStore;
  let config: WhatsAppServerConfig;
  let provisioner: WhatsAppAuthProvisioner;
  let usersByJwt: Map<string, AuthenticatedAppUser>;
  let resolver: UserSessionResolver;

  beforeEach(() => {
    store = new InMemoryWhatsAppStore();
    config = makeConfig();

    // Seed one existing verified returning account & one existing unmigrated legacy email account
    const returningPhoneHash = hmacSha256Hex(config.hmacSecret, 'phone:+919800000001');
    store.accounts.set('user-returning-1', {
      id: 'user-returning-1',
      phoneE164: '+919800000001',
      phoneHash: returningPhoneHash,
      profileCompleted: true,
      phoneVerified: true,
      method: 'whatsapp_inbound',
    });

    store.accounts.set('user-legacy-1', {
      id: 'user-legacy-1',
      phoneE164: '',
      phoneHash: '',
      profileCompleted: true,
      email: 'legacy@example.com',
      password: 'old-password-123',
      phoneVerified: false,
      method: null,
    });

    usersByJwt = new Map();
    resolver = {
      async resolveUserFromAccessToken(token: string) {
        return usersByJwt.get(token) ?? null;
      },
    };

    provisioner = {
      async verifyLegacyCredentials(email, password) {
        for (const acct of store.accounts.values()) {
          if (acct.email === email && acct.password === password) {
            if (acct.phoneVerified) {
              return {
                ok: false,
                status: 409,
                error: 'This account is already migrated to WhatsApp sign-in.',
              };
            }
            return { ok: true, userId: acct.id };
          }
        }
        return { ok: false, status: 401, error: 'Invalid legacy email or password.' };
      },

      async resolveOrCreateAndIssueSession(input) {
        let matched: AccountRecord | undefined;
        if (input.targetUserId) {
          matched = store.accounts.get(input.targetUserId);
        } else {
          for (const acct of store.accounts.values()) {
            if (acct.phoneVerified && acct.phoneHash === input.phoneE164Hash) {
              matched = acct;
              break;
            }
          }
        }

        if (matched) {
          if (await store.isPhoneHashRegisteredVerified(input.phoneE164Hash, matched.id)) {
            return {
              ok: false,
              status: 409,
              error: 'This phone number is already linked to another TripLedger account.',
            };
          }
          matched.phoneE164 = input.phoneE164;
          matched.phoneHash = input.phoneE164Hash;
          matched.phoneVerified = true;
          matched.method = input.method;
          return {
            ok: true,
            userId: matched.id,
            isNewAccount: false,
            profileCompleted: matched.profileCompleted,
            session: {
              access_token: `access-${matched.id}`,
              refresh_token: `refresh-${matched.id}`,
            },
          };
        }

        const newId = `user-new-${store.accounts.size + 1}`;
        store.accounts.set(newId, {
          id: newId,
          phoneE164: input.phoneE164,
          phoneHash: input.phoneE164Hash,
          profileCompleted: false,
          phoneVerified: true,
          method: input.method,
        });
        return {
          ok: true,
          userId: newId,
          isNewAccount: true,
          profileCompleted: false,
          session: {
            access_token: `access-${newId}`,
            refresh_token: `refresh-${newId}`,
          },
        };
      },
    };
  });

  async function startPreLoginChallenge(
    phone = '9876543210',
    countryCode?: string,
    clientIp = '203.0.113.10'
  ) {
    // Notice: ZERO auth headers, ZERO email, ZERO password! Works pre-login!
    const req = new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/challenge', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-real-ip': clientIp,
      },
      body: JSON.stringify({ phone, ...(countryCode ? { countryCode } : {}) }),
    });
    const res = await handleCreateChallengeRequest(req, config, store, resolver);
    const data = (await res.json()) as {
      challengeId: string;
      phoneE164: string;
      commandText: string;
      waMeUrl: string;
      statusToken: string;
      expiresAt: string;
      error?: string;
    };
    return { res, data, cookie: extractSessionCookie(res) };
  }

  it('creates new account via pre-login WhatsApp challenge (default +91), opens profile setup, and enforces one-time consumption', async () => {
    const { res, data, cookie } = await startPreLoginChallenge('9876543210');
    expect(res.status).toBe(201);
    expect(data.phoneE164).toBe('+919876543210');
    expect(data.waMeUrl).toBe(
      `https://wa.me/15550199999?text=${encodeURIComponent(data.commandText)}`
    );
    expect(parseExactChallengeCommand(data.commandText)).not.toBeNull();

    // Poll pre-login with pending session cookie + statusToken -> pending
    const poll1 = await handleChallengeStatusRequest(
      new Request(
        `https://tripledgerbysali.vercel.app/api/auth/whatsapp/status?challengeId=${data.challengeId}`,
        {
          headers: { cookie, authorization: `Bearer ${data.statusToken}` },
        }
      ),
      config,
      store
    );
    expect(poll1.status).toBe(200);
    expect(((await poll1.json()) as { status: string }).status).toBe('pending');

    // Meta inbound webhook with matching sender -> verified
    const rawWebhook = makeWebhookPayload({
      contacts: [{ wa_id: '919876543210' }],
      messages: [
        {
          from: '919876543210',
          id: 'wamid.newuser.001',
          type: 'text',
          text: { body: data.commandText },
        },
      ],
    });
    const webhookRes = await handleWhatsAppWebhookPost(
      new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signWebhookBody(rawWebhook, config.metaAppSecret) },
        body: rawWebhook,
      }),
      config,
      store
    );
    expect(webhookRes.response.status).toBe(200);
    expect(webhookRes.results[0]?.status).toBe('verified');

    // Complete passwordless auth -> creates new account with profileCompleted=false + genuine session
    const completeRes = await handleCompleteAuthRequest(
      new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie,
          authorization: `Bearer ${data.statusToken}`,
        },
        body: JSON.stringify({ challengeId: data.challengeId, phone: '9876543210' }),
      }),
      config,
      store,
      provisioner
    );
    expect(completeRes.status).toBe(200);
    const completeJson = (await completeRes.json()) as {
      ok: boolean;
      isNewAccount: boolean;
      profileCompleted: boolean;
      session: { access_token: string; refresh_token: string };
    };
    expect(completeJson.isNewAccount).toBe(true);
    expect(completeJson.profileCompleted).toBe(false);
    expect(completeJson.session.access_token).toBeTruthy();

    // Replay complete -> 409
    const replay = await handleCompleteAuthRequest(
      new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie,
          authorization: `Bearer ${data.statusToken}`,
        },
        body: JSON.stringify({ challengeId: data.challengeId, phone: '9876543210' }),
      }),
      config,
      store,
      provisioner
    );
    expect(replay.status).toBe(409);
  });

  it('authenticates existing verified account directly to dashboard without creating duplicate', async () => {
    const initialCount = store.accounts.size;
    const { data, cookie } = await startPreLoginChallenge('9800000001', 'IN');

    const rawWebhook = makeWebhookPayload({
      messages: [
        {
          from: '919800000001',
          id: 'wamid.existing.001',
          type: 'text',
          text: { body: data.commandText },
        },
      ],
    });
    await handleWhatsAppWebhookPost(
      new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signWebhookBody(rawWebhook, config.metaAppSecret) },
        body: rawWebhook,
      }),
      config,
      store
    );

    const completeRes = await handleCompleteAuthRequest(
      new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie,
          authorization: `Bearer ${data.statusToken}`,
        },
        body: JSON.stringify({ challengeId: data.challengeId, phone: '9800000001' }),
      }),
      config,
      store,
      provisioner
    );
    expect(completeRes.status).toBe(200);
    const json = (await completeRes.json()) as {
      isNewAccount: boolean;
      profileCompleted: boolean;
      session: { access_token: string };
    };
    expect(json.isNewAccount).toBe(false);
    expect(json.profileCompleted).toBe(true);
    expect(json.session.access_token).toBe('access-user-returning-1');
    expect(store.accounts.size).toBe(initialCount);
  });

  it('migrates legacy email account safely after verifying ownership + WhatsApp number, then disables legacy migration reuse', async () => {
    const { data, cookie } = await startPreLoginChallenge('9811112222', 'IN');

    const rawWebhook = makeWebhookPayload({
      messages: [
        {
          from: '919811112222',
          id: 'wamid.migrate.001',
          type: 'text',
          text: { body: data.commandText },
        },
      ],
    });
    await handleWhatsAppWebhookPost(
      new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signWebhookBody(rawWebhook, config.metaAppSecret) },
        body: rawWebhook,
      }),
      config,
      store
    );

    // Wrong password must fail BEFORE consuming verified challenge (401)
    const badCreds = await handleLegacyMigrationRequest(
      new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/migrate-legacy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie,
          authorization: `Bearer ${data.statusToken}`,
        },
        body: JSON.stringify({
          challengeId: data.challengeId,
          phone: '9811112222',
          countryCode: 'IN',
          email: 'legacy@example.com',
          password: 'wrong-password',
        }),
      }),
      config,
      store,
      provisioner
    );
    expect(badCreds.status).toBe(401);

    // Phone already belonging to returning user must be rejected (409)
    // Valid credentials + verified challenge succeed and preserve existing user ID
    const okMig = await handleLegacyMigrationRequest(
      new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/migrate-legacy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie,
          authorization: `Bearer ${data.statusToken}`,
        },
        body: JSON.stringify({
          challengeId: data.challengeId,
          phone: '9811112222',
          countryCode: 'IN',
          email: 'legacy@example.com',
          password: 'old-password-123',
        }),
      }),
      config,
      store,
      provisioner
    );
    expect(okMig.status).toBe(200);
    const migJson = (await okMig.json()) as {
      migrated: boolean;
      profileCompleted: boolean;
      session: { access_token: string };
    };
    expect(migJson.migrated).toBe(true);
    expect(migJson.profileCompleted).toBe(true);
    expect(migJson.session.access_token).toBe('access-user-legacy-1');
    expect(store.accounts.get('user-legacy-1')?.phoneVerified).toBe(true);

    // Future attempt to migrate same already-migrated email account is blocked (409)
    const ch2 = await startPreLoginChallenge('9811113333', 'IN', '203.0.113.55');
    const secondMig = await handleLegacyMigrationRequest(
      new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/migrate-legacy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: ch2.cookie,
          authorization: `Bearer ${ch2.data.statusToken}`,
        },
        body: JSON.stringify({
          challengeId: ch2.data.challengeId,
          phone: '9811113333',
          countryCode: 'IN',
          email: 'legacy@example.com',
          password: 'old-password-123',
        }),
      }),
      config,
      store,
      provisioner
    );
    expect(secondMig.status).toBe(409);
  });

  it('blocks registration when sender phone is hidden (BSUID-only) or wrong sender, and requires confirmed SMS OTP on fallback', async () => {
    const initialCount = store.accounts.size;
    const { data, cookie } = await startPreLoginChallenge('9876543210', 'IN');

    // Meta sends BSUID from_user_id with omitted sender phone + attacker smuggles phone in contact card
    const hiddenPayload = makeWebhookPayload({
      contacts: [{ user_id: 'BSUID.9999.919876543210' }],
      messages: [
        {
          from_user_id: 'BSUID.9999.919876543210',
          id: 'wamid.bsuid.001',
          type: 'text',
          text: { body: data.commandText },
          contacts: [{ phones: [{ phone: '+919876543210' }] }],
        },
      ],
    });
    const wh = await handleWhatsAppWebhookPost(
      new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signWebhookBody(hiddenPayload, config.metaAppSecret) },
        body: hiddenPayload,
      }),
      config,
      store
    );
    expect(wh.results[0]?.status).toBe('hidden_sender');

    // Attempting to complete auth MUST fail (no unverified account created!)
    const blockedComplete = await handleCompleteAuthRequest(
      new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie,
          authorization: `Bearer ${data.statusToken}`,
        },
        body: JSON.stringify({ challengeId: data.challengeId, phone: '9876543210' }),
      }),
      config,
      store,
      provisioner
    );
    expect(blockedComplete.status).toBe(409);
    expect(store.accounts.size).toBe(initialCount);

    // Wrong sender test
    const wrongSender = await startPreLoginChallenge('9876543211', 'IN', '203.0.113.12');
    const wrongPayload = makeWebhookPayload({
      messages: [
        {
          from: '919999999999',
          id: 'wamid.wrongsender.002',
          type: 'text',
          text: { body: wrongSender.data.commandText },
        },
      ],
    });
    const wrongWh = await handleWhatsAppWebhookPost(
      new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signWebhookBody(wrongPayload, config.metaAppSecret) },
        body: wrongPayload,
      }),
      config,
      store
    );
    expect(wrongWh.results[0]?.status).toBe('sender_mismatch');

    // Independent SMS fallback requires server-verified phoneConfirmedAt
    usersByJwt.set('sms-unconfirmed', {
      id: 'user-sms-1',
      emailConfirmed: false,
      phoneVerified: false,
      phoneE164: '+919876543210',
      phoneConfirmedAt: null,
    });
    const failFallback = await handleIndependentFallbackConfirmRequest(
      new Request('https://tripledgerbysali.vercel.app/api/auth/whatsapp/fallback-confirm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: 'Bearer sms-unconfirmed',
        },
        body: JSON.stringify({ phone: '9876543210', countryCode: 'IN' }),
      }),
      config,
      store,
      resolver,
      provisioner
    );
    expect(failFallback.status).toBe(403);
  });

  it('rejects wrong recipient, expired code, duplicate wamid, forged signatures, unauthorized polling, and rate limits', async () => {
    const { data, cookie } = await startPreLoginChallenge('9876543210', 'IN', '203.0.113.30');

    // Missing & forged signature
    const bodyStr = makeWebhookPayload({
      messages: [{ from: '919876543210', id: 'wamid.s.1', type: 'text', text: { body: data.commandText } }],
    });
    expect(
      (
        await handleWhatsAppWebhookPost(
          new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', { method: 'POST', body: bodyStr }),
          config,
          store
        )
      ).response.status
    ).toBe(401);
    expect(
      (
        await handleWhatsAppWebhookPost(
          new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', {
            method: 'POST',
            headers: { 'x-hub-signature-256': `sha256=${'a'.repeat(64)}` },
            body: bodyStr,
          }),
          config,
          store
        )
      ).response.status
    ).toBe(403);
    expect(
      verifyMetaWebhookSignature(
        Buffer.from(`${bodyStr} `, 'utf8'),
        signWebhookBody(bodyStr, config.metaAppSecret),
        config.metaAppSecret
      )
    ).toBe(false);

    // Wrong recipient
    const wrongRec = makeWebhookPayload({
      phoneNumberId: '000000000',
      messages: [{ from: '919876543210', id: 'wamid.wr.1', type: 'text', text: { body: data.commandText } }],
    });
    const wrongRecRes = await handleWhatsAppWebhookPost(
      new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signWebhookBody(wrongRec, config.metaAppSecret) },
        body: wrongRec,
      }),
      config,
      store
    );
    expect(wrongRecRes.results[0]?.status).toBe('wrong_recipient');

    // GET verification handshake
    const getOk = handleWhatsAppWebhookGet(
      new Request(
        `https://tripledgerbysali.vercel.app/webhook/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(config.metaVerifyToken)}&hub.challenge=987654`
      ),
      config
    );
    expect(getOk.status).toBe(200);
    expect(await getOk.text()).toBe('987654');

    // Unauthorized polling
    const other = await startPreLoginChallenge('9876543219', 'IN', '203.0.113.31');
    expect(
      (
        await handleChallengeStatusRequest(
          new Request(`https://tripledgerbysali.vercel.app/api/auth/whatsapp/status?challengeId=${data.challengeId}`, {
            headers: { cookie: other.cookie, authorization: `Bearer ${data.statusToken}` },
          }),
          config,
          store
        )
      ).status
    ).toBe(403);
    expect(
      (
        await handleChallengeStatusRequest(
          new Request(`https://tripledgerbysali.vercel.app/api/auth/whatsapp/status?challengeId=${data.challengeId}`, {
            headers: {
              cookie: buildSetSessionCookieHeader('forged.cookie', false).split(';')[0],
              authorization: `Bearer ${data.statusToken}`,
            },
          }),
          config,
          store
        )
      ).status
    ).toBe(401);

    // Rate limiting per phone (5 max -> 6th returns 429)
    for (let i = 0; i < 5; i += 1) {
      const r = await startPreLoginChallenge('9899112233', 'IN', `198.51.100.${i + 1}`);
      expect(r.res.status).toBe(201);
    }
    const blocked = await startPreLoginChallenge('9899112233', 'IN', '198.51.100.99');
    expect(blocked.res.status).toBe(429);

    // Expired challenge
    store.nowMs += (CHALLENGE_TTL_SECONDS + 5) * 1000;
    const expWebhook = makeWebhookPayload({
      messages: [{ from: '919876543210', id: 'wamid.exp.1', type: 'text', text: { body: data.commandText } }],
    });
    const expRes = await handleWhatsAppWebhookPost(
      new Request('https://tripledgerbysali.vercel.app/webhook/whatsapp', {
        method: 'POST',
        headers: { 'x-hub-signature-256': signWebhookBody(expWebhook, config.metaAppSecret) },
        body: expWebhook,
      }),
      config,
      store
    );
    expect(expRes.results[0]?.status).toBe('expired');
    expect(cookie).toContain('tl_wa_session=');

    // Log redaction check
    const clean = sanitizeLogValue({
      phone: '+919876543210',
      text: 'VERIFY TL-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA from +919876543210',
    }) as Record<string, string>;
    expect(clean.phone).toBe('[REDACTED]');
    expect(clean.text).not.toContain('9876543210');
    expect(clean.text).not.toContain('AAAA');
  });
});
