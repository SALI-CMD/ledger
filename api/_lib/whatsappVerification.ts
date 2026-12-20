import crypto from 'node:crypto';
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

export const CHALLENGE_TTL_SECONDS = 600; // 10 minutes
export const DEFAULT_COUNTRY_CODE: CountryCode = 'IN';
export const MAX_WEBHOOK_BODY_BYTES = 1_048_576; // 1 MB
export const MAX_JSON_BODY_BYTES = 16_384; // 16 KB
export const WA_SESSION_COOKIE_NAME = 'tl_wa_session';

export type ChallengeStatus =
  | 'pending'
  | 'verified'
  | 'hidden_sender'
  | 'sender_mismatch'
  | 'expired'
  | 'consumed'
  | 'failed';

export type RateLimitDecision = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export type WhatsAppWebhookProcessResult = {
  status:
    | 'verified'
    | 'duplicate'
    | 'no_match'
    | 'hidden_sender'
    | 'sender_mismatch'
    | 'expired'
    | 'already_consumed'
    | 'already_verified'
    | 'wrong_recipient'
    | 'ignored'
    | 'error';
  challengeId?: string;
};

export type ChallengeRecord = {
  id: string;
  status: ChallengeStatus;
  statusReason: string | null;
  expiresAt: string;
  verifiedAt: string | null;
  consumedAt: string | null;
  requestedUsername: string | null;
};

export type ConsumeChallengeResult =
  | {
      ok: true;
      challengeId: string;
      userId: string | null;
      phoneE164Hash: string;
      requestedUsername: string | null;
    }
  | {
      ok: false;
      error: string;
      status?: ChallengeStatus;
    };

export type AuthenticatedAppUser = {
  id: string;
  emailConfirmed: boolean;
  phoneVerified: boolean;
  phoneE164: string | null;
  phoneConfirmedAt: string | null;
};

export interface UserSessionResolver {
  resolveUserFromAccessToken(accessToken: string): Promise<AuthenticatedAppUser | null>;
}

export interface WhatsAppAuthProvisioner {
  resolveOrCreateAndIssueSession(input: {
    phoneE164: string;
    phoneE164Hash: string;
    targetUserId?: string | null;
    method: 'whatsapp_inbound' | 'independent_sms';
  }): Promise<
    | {
        ok: true;
        userId: string;
        isNewAccount: boolean;
        profileCompleted: boolean;
        session: { access_token: string; refresh_token: string };
      }
    | { ok: false; status: number; error: string }
  >;
  verifyLegacyCredentials(
    email: string,
    password: string
  ): Promise<
    | { ok: true; userId: string }
    | { ok: false; status: number; error: string }
  >;
}

export interface WhatsAppStore {
  consumeRateLimit(bucketKey: string, limit: number, windowSeconds: number): Promise<RateLimitDecision>;
  isPhoneHashRegisteredVerified(phoneE164Hash: string, excludeUserId?: string): Promise<boolean>;
  createChallenge(input: {
    userId: string | null;
    codeHash: string;
    phoneE164Hash: string;
    originSessionHash: string;
    requestedUsername: string | null;
    expiresAt: string;
  }): Promise<{ id: string; expiresAt: string }>;
  getChallengeForSession(
    challengeId: string,
    originSessionHash: string,
    userId?: string | null
  ): Promise<ChallengeRecord | null>;
  processInboundWebhookMessage(input: {
    wamid: string;
    recipientPhoneNumberId: string;
    codeHash: string | null;
    senderPhoneHash: string | null;
    hasSenderPhone: boolean;
    senderKind: 'phone' | 'bsuid_hidden' | 'missing' | 'non_text' | 'invalid_command';
    isTextCommand: boolean;
  }): Promise<WhatsAppWebhookProcessResult>;
  recordWebhookFailure(input: {
    wamid: string;
    recipientPhoneNumberId: string;
    errorDetail: string;
  }): Promise<void>;
  consumeVerifiedChallenge(
    challengeId: string,
    originSessionHash: string,
    userId?: string | null
  ): Promise<ConsumeChallengeResult>;
  markUserPhoneVerified(input: {
    userId: string;
    phoneE164: string;
    phoneE164Hash: string;
    method: 'whatsapp_inbound' | 'independent_sms';
  }): Promise<{ ok: true } | { ok: false; error: string }>;
  purgeExpiredData(): Promise<void>;
}

export type WhatsAppServerConfig = {
  metaAppSecret: string;
  metaVerifyToken: string;
  metaPhoneNumberId: string;
  metaWabaId: string;
  businessPhoneE164: string;
  hmacSecret: string;
  isProduction: boolean;
};

export function readWhatsAppConfigFromEnv(
  env: Record<string, string | undefined> = process.env
): WhatsAppServerConfig {
  const metaAppSecret = (env.META_APP_SECRET || '').trim();
  const metaVerifyToken = (env.META_WEBHOOK_VERIFY_TOKEN || '').trim();
  const metaPhoneNumberId = (env.META_PHONE_NUMBER_ID || '').trim();
  const metaWabaId = (env.META_WABA_ID || '').trim();
  const businessPhoneE164 = (env.WHATSAPP_BUSINESS_E164 || '').trim();
  const hmacSecret = (
    env.WHATSAPP_CHALLENGE_HMAC_SECRET ||
    env.SUPABASE_SECRET_KEY ||
    env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  const isProduction = env.VERCEL_ENV === 'production' || env.NODE_ENV === 'production';

  return {
    metaAppSecret,
    metaVerifyToken,
    metaPhoneNumberId,
    metaWabaId,
    businessPhoneE164,
    hmacSecret,
    isProduction,
  };
}

/**
 * Redacting structured logger: ensures secrets, raw codes, auth tokens, and E.164 phones
 * are never emitted to logs or monitoring streams.
 */
export function sanitizeLogValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/TL-[A-F0-9]{16,}/gi, '[REDACTED_CODE]')
      .replace(/sb_secret_[A-Za-z0-9_-]+/gi, '[REDACTED_SECRET_KEY]')
      .replace(/\+\d{7,15}/g, '[REDACTED_PHONE]')
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
      .replace(/sha256=[0-9a-f]{16,}/gi, 'sha256=[REDACTED]');
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeLogValue);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (/(secret|token|password|phone|code|signature|cookie|authorization|wame)/i.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeLogValue(v);
      }
    }
    return out;
  }
  return value;
}

export function safeMonitorLog(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, unknown> = {}
) {
  const entry = JSON.stringify({
    ts: new Date().toISOString(),
    component: 'whatsapp_verification',
    event,
    ...((sanitizeLogValue(meta) as Record<string, unknown>) || {}),
  });
  if (level === 'error') {
    console.error(entry);
  } else if (level === 'warn') {
    console.warn(entry);
  } else {
    console.info(entry);
  }
}

export function sha256Hex(input: string | Uint8Array): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function hmacSha256Hex(secret: string, input: string | Uint8Array): string {
  if (!secret) {
    throw new Error('Missing HMAC secret');
  }
  return crypto.createHmac('sha256', secret).update(input).digest('hex');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

/**
 * Generates a cryptographically random 128-bit single-use verification token:
 * Format: TL-<32 uppercase hex characters> (128 bits entropy).
 */
export function generateVerificationCode(): string {
  return `TL-${crypto.randomBytes(16).toString('hex').toUpperCase()}`;
}

/**
 * Extracts exact challenge code ONLY if the message matches the strict challenge command.
 * Does not inspect shared contacts, captions, or loose substrings.
 */
export function parseExactChallengeCommand(textBody: string): string | null {
  const trimmed = textBody.trim();
  const match = /^VERIFY\s+(TL-[A-F0-9]{32})$/i.exec(trimmed);
  if (!match) return null;
  return match[1].toUpperCase();
}

export function buildWaMeUrl(businessPhoneE164: string, commandText: string): string {
  const digitsOnly = businessPhoneE164.replace(/\D/g, '');
  if (!/^\d{7,15}$/.test(digitsOnly)) {
    throw new Error('Invalid configured WhatsApp business phone number');
  }
  return `https://wa.me/${digitsOnly}?text=${encodeURIComponent(commandText)}`;
}

export function normalizeE164Phone(rawInput: string, defaultCountry?: CountryCode): string | null {
  const cleaned = rawInput.trim();
  if (!cleaned) return null;
  const parsed = parsePhoneNumberFromString(cleaned, defaultCountry);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/**
 * Verifies Meta X-Hub-Signature-256 against the exact raw unparsed request bytes.
 */
export function verifyMetaWebhookSignature(
  rawBody: Uint8Array,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!appSecret || !signatureHeader) return false;
  const match = /^sha256=([0-9a-f]{64})$/i.exec(signatureHeader.trim());
  if (!match) return false;

  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return constantTimeEqual(expectedHex.toLowerCase(), match[1].toLowerCase());
}

/**
 * Extracts a trusted client IP address for distributed rate limiting.
 * Never trusts spoofable leftmost X-Forwarded-For values.
 */
export function extractTrustedClientIp(headers: Headers): string {
  const vercelForwarded = headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const cfConnectingIp = headers.get('cf-connecting-ip')?.trim();
  if (cfConnectingIp) return cfConnectingIp;

  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // Rightmost non-empty hop appended by the outermost proxy is hardest for client to spoof
    if (hops.length > 0) return hops[hops.length - 1];
  }

  return 'unknown';
}

export function isHttpsOrLocalDev(request: Request, isProduction: boolean): boolean {
  if (!isProduction) return true;
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (proto === 'https') return true;
  try {
    const url = new URL(request.url);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function readBoundedRawBytes(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: number; error: string }> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false, status: 413, error: 'Payload too large' };
    }
  }

  const buf = new Uint8Array(await request.arrayBuffer());
  if (buf.byteLength > maxBytes) {
    return { ok: false, status: 413, error: 'Payload too large' };
  }
  return { ok: true, bytes: buf };
}

/**
 * Signed session cookie + separate Bearer statusToken bound to the originating session.
 */
export function createSessionNonce(): string {
  return crypto.randomBytes(16).toString('base64url');
}

export function signSessionCookieValue(sessionNonce: string, hmacSecret: string): string {
  const sig = hmacSha256Hex(hmacSecret, `wa_cookie:${sessionNonce}`);
  return `${sessionNonce}.${sig}`;
}

export function verifySessionCookieHeader(
  cookieHeader: string | null,
  hmacSecret: string
): { valid: true; sessionNonce: string; sessionHash: string } | { valid: false } {
  if (!cookieHeader || !hmacSecret) return { valid: false };
  const parts = cookieHeader.split(';');
  let rawCookie = '';
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const name = part.slice(0, eqIdx).trim();
    if (name === WA_SESSION_COOKIE_NAME) {
      rawCookie = decodeURIComponent(part.slice(eqIdx + 1).trim());
      break;
    }
  }
  const dotIdx = rawCookie.indexOf('.');
  if (dotIdx <= 0) return { valid: false };
  const nonce = rawCookie.slice(0, dotIdx);
  const sig = rawCookie.slice(dotIdx + 1);
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(nonce) || !/^[0-9a-f]{64}$/i.test(sig)) {
    return { valid: false };
  }
  const expected = hmacSha256Hex(hmacSecret, `wa_cookie:${nonce}`);
  if (!constantTimeEqual(expected.toLowerCase(), sig.toLowerCase())) {
    return { valid: false };
  }
  return {
    valid: true,
    sessionNonce: nonce,
    sessionHash: hmacSha256Hex(hmacSecret, `wa_session:${nonce}`),
  };
}

export function buildSetSessionCookieHeader(
  signedValue: string,
  isProduction: boolean,
  maxAgeSeconds = CHALLENGE_TTL_SECONDS
): string {
  const attrs = [
    `${WA_SESSION_COOKIE_NAME}=${encodeURIComponent(signedValue)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isProduction) {
    attrs.push('Secure');
  }
  return attrs.join('; ');
}

export function createStatusToken(
  payload: { cid: string; sh: string; uid?: string | null; exp: number },
  hmacSecret: string
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = hmacSha256Hex(hmacSecret, `wa_status:${encoded}`);
  return `${encoded}.${sig}`;
}

export function verifyStatusToken(
  authHeader: string | null,
  hmacSecret: string
): { valid: true; cid: string; sh: string; uid: string | null; exp: number } | { valid: false } {
  if (!authHeader || !hmacSecret) return { valid: false };
  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[0-9a-f]{64})$/i.exec(authHeader.trim());
  if (!match) return { valid: false };

  const token = match[1];
  const dotIdx = token.indexOf('.');
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = hmacSha256Hex(hmacSecret, `wa_status:${encoded}`);
  if (!constantTimeEqual(expectedSig.toLowerCase(), sig.toLowerCase())) {
    return { valid: false };
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      cid?: unknown;
      sh?: unknown;
      uid?: unknown;
      exp?: unknown;
    };
    if (
      typeof parsed.cid !== 'string' ||
      typeof parsed.sh !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return { valid: false };
    }
    if (Date.now() > parsed.exp + 300_000) {
      return { valid: false };
    }
    const uid = typeof parsed.uid === 'string' && parsed.uid.length > 0 ? parsed.uid : null;
    return { valid: true, cid: parsed.cid, sh: parsed.sh, uid, exp: parsed.exp };
  } catch {
    return { valid: false };
  }
}

export function extractBearerToken(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(headerValue.trim());
  return match ? match[1] : null;
}

export function authenticatePendingChallengeRequest(
  request: Request,
  challengeId: string,
  hmacSecret: string
): { ok: true; sessionHash: string; uid: string | null } | { ok: false; status: number; error: string } {
  if (!/^[0-9a-f-]{36}$/i.test(challengeId)) {
    return { ok: false, status: 400, error: 'Invalid challenge ID' };
  }
  const cookieAuth = verifySessionCookieHeader(request.headers.get('cookie'), hmacSecret);
  const tokenAuth = verifyStatusToken(request.headers.get('authorization'), hmacSecret);

  if (!cookieAuth.valid || !tokenAuth.valid) {
    return { ok: false, status: 401, error: 'Unauthorized verification session' };
  }

  if (
    !constantTimeEqual(cookieAuth.sessionHash, tokenAuth.sh) ||
    !constantTimeEqual(challengeId.toLowerCase(), tokenAuth.cid.toLowerCase())
  ) {
    return { ok: false, status: 403, error: 'Session mismatch for verification challenge' };
  }
  return { ok: true, sessionHash: cookieAuth.sessionHash, uid: tokenAuth.uid };
}

// Meta Cloud API webhook payload shapes (minimal structural types)
type MetaWebhookContact = {
  wa_id?: unknown;
  user_id?: unknown; // BSUID when WhatsApp username/privacy mode is used
};

type MetaWebhookMessage = {
  id?: unknown;
  from?: unknown;
  from_user_id?: unknown; // BSUID
  type?: unknown;
  text?: { body?: unknown } | null;
};

type MetaWebhookPayload = {
  object?: unknown;
  entry?: Array<{
    id?: unknown;
    changes?: Array<{
      field?: unknown;
      value?: {
        metadata?: {
          phone_number_id?: unknown;
          display_phone_number?: unknown;
        };
        contacts?: MetaWebhookContact[];
        messages?: MetaWebhookMessage[];
      };
    }>;
  }>;
};

/**
 * Extracts verified E.164 sender phone ONLY from Meta-supplied sender fields (`message.from`
 * or direct matching `contact.wa_id` when phone-based).
 * NEVER infers a phone number from BSUID (`from_user_id` / `contacts[].user_id`),
 * message text body, or shared contact cards.
 */
export function resolveMetaSenderPhone(
  msg: MetaWebhookMessage,
  contacts: MetaWebhookContact[] | undefined
):
  | { kind: 'phone'; e164: string }
  | { kind: 'bsuid_hidden' | 'missing'; e164: null } {
  const fromRaw = typeof msg.from === 'string' ? msg.from.trim() : '';
  const hasBsuid =
    (typeof msg.from_user_id === 'string' && msg.from_user_id.trim().length > 0) ||
    (Array.isArray(contacts) &&
      contacts.some(
        (c) => typeof c?.user_id === 'string' && c.user_id.trim().length > 0 && !c.wa_id
      ));

  if (/^\d{7,15}$/.test(fromRaw)) {
    const normalized = normalizeE164Phone(`+${fromRaw}`);
    if (normalized) {
      return { kind: 'phone', e164: normalized };
    }
  }

  // If `msg.from` is empty/omitted (e.g., hidden-sender BSUID mode), only check `wa_id` if
  // Meta explicitly populated a valid E.164 wa_id AND did not replace it with a BSUID.
  if (!hasBsuid && Array.isArray(contacts) && contacts.length === 1) {
    const waId = typeof contacts[0]?.wa_id === 'string' ? contacts[0].wa_id.trim() : '';
    if (/^\d{7,15}$/.test(waId)) {
      const normalized = normalizeE164Phone(`+${waId}`);
      if (normalized) {
        return { kind: 'phone', e164: normalized };
      }
    }
  }

  if (hasBsuid) {
    return { kind: 'bsuid_hidden', e164: null };
  }
  return { kind: 'missing', e164: null };
}

/**
 * GET /webhook/whatsapp handler: verifies hub.mode === 'subscribe' and constant-time verify_token.
 */
export function handleWhatsAppWebhookGet(
  request: Request,
  config: WhatsAppServerConfig
): Response {
  const url = new URL(request.url, 'https://localhost');
  const mode = url.searchParams.get('hub.mode') || '';
  const verifyToken = url.searchParams.get('hub.verify_token') || '';
  const challenge = url.searchParams.get('hub.challenge') || '';

  if (!config.metaVerifyToken) {
    safeMonitorLog('error', 'webhook_verify_missing_config');
    return new Response('Webhook verification unavailable', { status: 503 });
  }

  if (
    mode === 'subscribe' &&
    constantTimeEqual(verifyToken, config.metaVerifyToken) &&
    challenge.length > 0 &&
    challenge.length <= 256
  ) {
    safeMonitorLog('info', 'webhook_verify_succeeded');
    return new Response(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  safeMonitorLog('warn', 'webhook_verify_failed');
  return new Response('Forbidden', { status: 403 });
}

/**
 * POST /webhook/whatsapp handler:
 * 1. Enforces max body bytes and reads exact raw bytes BEFORE JSON parsing
 * 2. Verifies X-Hub-Signature-256 over raw bytes in constant time
 * 3. Validates expected WABA ID (if configured) and phone_number_id per change
 * 4. Iterates EVERY entry, change, and message
 * 5. Deduplicates by message.id (wamid), verifies exact challenge command + real Meta sender phone
 * 6. Commits DB transaction BEFORE returning 200 OK; returns 500 on transient storage errors so Meta retries
 */
export async function handleWhatsAppWebhookPost(
  request: Request,
  config: WhatsAppServerConfig,
  store: WhatsAppStore
): Promise<{ response: Response; results: WhatsAppWebhookProcessResult[] }> {
  if (!isHttpsOrLocalDev(request, config.isProduction)) {
    return {
      response: new Response('HTTPS required', { status: 403 }),
      results: [],
    };
  }

  if (!config.metaAppSecret || !config.metaPhoneNumberId || !config.hmacSecret) {
    safeMonitorLog('error', 'webhook_post_missing_config');
    return {
      response: new Response('Service misconfigured', { status: 503 }),
      results: [],
    };
  }

  const rawRead = await readBoundedRawBytes(request, MAX_WEBHOOK_BODY_BYTES);
  if ('error' in rawRead) {
    safeMonitorLog('warn', 'webhook_payload_rejected', { status: rawRead.status });
    return {
      response: new Response(rawRead.error, { status: rawRead.status }),
      results: [],
    };
  }

  const sigHeader = request.headers.get('x-hub-signature-256');
  if (!sigHeader) {
    safeMonitorLog('warn', 'webhook_missing_signature');
    return {
      response: new Response('Missing X-Hub-Signature-256', { status: 401 }),
      results: [],
    };
  }

  if (!verifyMetaWebhookSignature(rawRead.bytes, sigHeader, config.metaAppSecret)) {
    safeMonitorLog('warn', 'webhook_invalid_signature');
    return {
      response: new Response('Invalid signature', { status: 403 }),
      results: [],
    };
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(Buffer.from(rawRead.bytes).toString('utf8')) as MetaWebhookPayload;
  } catch {
    safeMonitorLog('warn', 'webhook_invalid_json');
    return {
      response: new Response('Invalid JSON', { status: 400 }),
      results: [],
    };
  }

  if (payload.object !== 'whatsapp_business_account' || !Array.isArray(payload.entry)) {
    return {
      response: new Response(JSON.stringify({ received: true, processed: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
      results: [],
    };
  }

  const results: WhatsAppWebhookProcessResult[] = [];

  for (const entry of payload.entry) {
    const entryWabaId = typeof entry?.id === 'string' ? entry.id.trim() : '';
    if (config.metaWabaId && entryWabaId !== config.metaWabaId) {
      safeMonitorLog('warn', 'webhook_wrong_waba', { expectedConfigured: true });
      results.push({ status: 'wrong_recipient' });
      continue;
    }

    if (!Array.isArray(entry?.changes)) continue;

    for (const change of entry.changes) {
      if (change?.field !== 'messages') continue;
      const value = change.value;
      if (!value) continue;

      const recipientPhoneNumberId =
        typeof value.metadata?.phone_number_id === 'string'
          ? value.metadata.phone_number_id.trim()
          : '';

      if (recipientPhoneNumberId !== config.metaPhoneNumberId) {
        safeMonitorLog('warn', 'webhook_wrong_phone_number_id');
        results.push({ status: 'wrong_recipient' });
        continue;
      }

      const messages = Array.isArray(value.messages) ? value.messages : [];
      const contacts = Array.isArray(value.contacts) ? value.contacts : undefined;

      for (const msg of messages) {
        const wamid = typeof msg?.id === 'string' ? msg.id.trim() : '';
        if (!wamid) continue;

        const msgType = typeof msg.type === 'string' ? msg.type : 'unknown';
        const textBody =
          msgType === 'text' && typeof msg.text?.body === 'string' ? msg.text.body : '';
        const matchedCode = msgType === 'text' ? parseExactChallengeCommand(textBody) : null;

        const sender = resolveMetaSenderPhone(msg, contacts);
        const senderKind: 'phone' | 'bsuid_hidden' | 'missing' | 'non_text' | 'invalid_command' =
          msgType !== 'text'
            ? 'non_text'
            : !matchedCode
              ? 'invalid_command'
              : sender.kind;

        const codeHash = matchedCode ? hmacSha256Hex(config.hmacSecret, `code:${matchedCode}`) : null;
        const senderPhoneHash = sender.e164
          ? hmacSha256Hex(config.hmacSecret, `phone:${sender.e164}`)
          : null;

        try {
          const outcome = await store.processInboundWebhookMessage({
            wamid,
            recipientPhoneNumberId,
            codeHash,
            senderPhoneHash,
            hasSenderPhone: sender.kind === 'phone' && Boolean(senderPhoneHash),
            senderKind,
            isTextCommand: Boolean(matchedCode),
          });
          results.push(outcome);
          safeMonitorLog('info', 'webhook_message_processed', {
            outcome: outcome.status,
            senderKind,
          });
        } catch (err) {
          safeMonitorLog('error', 'webhook_storage_failure', {
            message: err instanceof Error ? err.message : 'unknown_error',
          });
          try {
            await store.recordWebhookFailure({
              wamid,
              recipientPhoneNumberId,
              errorDetail: 'storage_processing_failure',
            });
          } catch {
            // Secondary failure log failed; returning 500 still triggers Meta retry
          }
          // Return 500 so Meta retries delivery instead of losing verification state
          return {
            response: new Response('Temporary storage error', { status: 500 }),
            results,
          };
        }
      }
    }
  }

  return {
    response: new Response(JSON.stringify({ received: true, processed: results.length }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
    results,
  };
}

/**
 * Pre-login inbound WhatsApp challenge creation handler for POST /api/auth/whatsapp/challenge.
 * Binds to a cryptographic pending authentication session cookie + statusToken BEFORE login,
 * with no email, password, or confirmed-email requirement.
 */
export async function handleCreateChallengeRequest(
  request: Request,
  config: WhatsAppServerConfig,
  store: WhatsAppStore,
  userResolver?: UserSessionResolver
): Promise<Response> {
  if (!isHttpsOrLocalDev(request, config.isProduction)) {
    return jsonResponse({ error: 'HTTPS is required.' }, 403);
  }
  if (!config.businessPhoneE164 || !config.hmacSecret) {
    return jsonResponse({ error: 'WhatsApp verification is not configured on this server.' }, 503);
  }

  // Optional session binding only when an existing unverified account is migrating in-session
  let optionalUserId: string | null = null;
  const migrationJwt = (request.headers.get('x-supabase-access-token') || '').trim();
  if (migrationJwt && userResolver) {
    const resolved = await userResolver.resolveUserFromAccessToken(migrationJwt);
    if (resolved && !resolved.phoneVerified) {
      optionalUserId = resolved.id;
    }
  }

  const rawRead = await readBoundedRawBytes(request, MAX_JSON_BODY_BYTES);
  if ('error' in rawRead) {
    return jsonResponse({ error: rawRead.error }, rawRead.status);
  }

  let body: { phone?: unknown; countryCode?: unknown };
  try {
    body = JSON.parse(Buffer.from(rawRead.bytes).toString('utf8'));
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const rawPhone = typeof body.phone === 'string' ? body.phone : '';
  const countryCode: CountryCode =
    typeof body.countryCode === 'string' && /^[A-Z]{2}$/i.test(body.countryCode)
      ? (body.countryCode.toUpperCase() as CountryCode)
      : DEFAULT_COUNTRY_CODE;

  const normalizedPhone = normalizeE164Phone(rawPhone, countryCode);
  if (!normalizedPhone) {
    return jsonResponse({ error: 'Enter a valid mobile number including country code.' }, 400);
  }

  // Reuse existing valid pending auth cookie or issue a fresh HttpOnly pending auth session
  const existingCookie = verifySessionCookieHeader(request.headers.get('cookie'), config.hmacSecret);
  const sessionNonce = existingCookie.valid ? existingCookie.sessionNonce : createSessionNonce();
  const originSessionHash = existingCookie.valid
    ? existingCookie.sessionHash
    : hmacSha256Hex(config.hmacSecret, `wa_session:${sessionNonce}`);

  const trustedIp = extractTrustedClientIp(request.headers);
  const ipHash = hmacSha256Hex(config.hmacSecret, `ip:${trustedIp}`);
  const phoneHash = hmacSha256Hex(config.hmacSecret, `phone:${normalizedPhone}`);
  const sessionScopeHash = hmacSha256Hex(
    config.hmacSecret,
    `session:${optionalUserId || originSessionHash}`
  );

  // Distributed rate limiting across trusted IP, phone, and pending auth session
  const [ipLimit, phoneLimit, sessionLimit] = await Promise.all([
    store.consumeRateLimit(`ip:${ipHash}`, 20, 900),
    store.consumeRateLimit(`phone:${phoneHash}`, 5, 900),
    store.consumeRateLimit(`session:${sessionScopeHash}`, 5, 900),
  ]);

  const blocked = [ipLimit, phoneLimit, sessionLimit].find((r) => !r.allowed);
  if (blocked) {
    safeMonitorLog('warn', 'challenge_rate_limited', {
      retryAfterSeconds: blocked.retryAfterSeconds,
    });
    return new Response(
      JSON.stringify({
        error: `Too many verification attempts. Please wait ${blocked.retryAfterSeconds}s and try again.`,
        retryAfterSeconds: blocked.retryAfterSeconds,
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(blocked.retryAfterSeconds),
        },
      }
    );
  }

  const code = generateVerificationCode();
  const codeHash = hmacSha256Hex(config.hmacSecret, `code:${code}`);
  const expiresAtIso = new Date(Date.now() + CHALLENGE_TTL_SECONDS * 1000).toISOString();

  const created = await store.createChallenge({
    userId: optionalUserId,
    codeHash,
    phoneE164Hash: phoneHash,
    originSessionHash,
    requestedUsername: null,
    expiresAt: expiresAtIso,
  });

  // Periodic lightweight cleanup (non-blocking)
  void store.purgeExpiredData().catch(() => {});

  const commandText = `VERIFY ${code}`;
  const waMeUrl = buildWaMeUrl(config.businessPhoneE164, commandText);
  const expMs = new Date(created.expiresAt).getTime();
  const statusToken = createStatusToken(
    { cid: created.id, sh: originSessionHash, uid: optionalUserId, exp: expMs },
    config.hmacSecret
  );
  const signedCookie = signSessionCookieValue(sessionNonce, config.hmacSecret);

  safeMonitorLog('info', 'challenge_created', { challengeId: created.id });

  return new Response(
    JSON.stringify({
      challengeId: created.id,
      phoneE164: normalizedPhone,
      commandText,
      waMeUrl,
      statusToken,
      expiresAt: created.expiresAt,
      ttlSeconds: CHALLENGE_TTL_SECONDS,
    }),
    {
      status: 201,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Set-Cookie': buildSetSessionCookieHeader(signedCookie, config.isProduction),
      },
    }
  );
}

/**
 * Authenticated polling handler for GET /api/auth/whatsapp/status?challengeId=...
 * Requires both the originating HttpOnly pending-session cookie and Bearer statusToken.
 */
export async function handleChallengeStatusRequest(
  request: Request,
  config: WhatsAppServerConfig,
  store: WhatsAppStore
): Promise<Response> {
  if (!isHttpsOrLocalDev(request, config.isProduction)) {
    return jsonResponse({ error: 'HTTPS is required.' }, 403);
  }
  if (!config.hmacSecret) {
    return jsonResponse({ error: 'Service misconfigured.' }, 503);
  }

  const url = new URL(request.url, 'https://localhost');
  const challengeId = (url.searchParams.get('challengeId') || '').trim();
  const auth = authenticatePendingChallengeRequest(request, challengeId, config.hmacSecret);
  if ('error' in auth) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const trustedIp = extractTrustedClientIp(request.headers);
  const ipHash = hmacSha256Hex(config.hmacSecret, `ip:${trustedIp}`);
  const pollLimit = await store.consumeRateLimit(`poll:${ipHash}`, 240, 600);
  if (!pollLimit.allowed) {
    return new Response(
      JSON.stringify({
        error: 'Polling rate limit exceeded. Please wait briefly.',
        retryAfterSeconds: pollLimit.retryAfterSeconds,
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(pollLimit.retryAfterSeconds),
        },
      }
    );
  }

  const challenge = await store.getChallengeForSession(
    challengeId,
    auth.sessionHash,
    auth.uid
  );
  if (!challenge) {
    return jsonResponse({ error: 'Verification challenge not found.' }, 404);
  }

  const isExpiredNow =
    challenge.status === 'pending' && new Date(challenge.expiresAt).getTime() <= Date.now();
  const effectiveStatus: ChallengeStatus = isExpiredNow ? 'expired' : challenge.status;

  return new Response(
    JSON.stringify({
      challengeId: challenge.id,
      status: effectiveStatus,
      statusReason: challenge.statusReason,
      expiresAt: challenge.expiresAt,
      verifiedAt: challenge.verifiedAt,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    }
  );
}

/**
 * Passwordless auth completion handler for POST /api/auth/whatsapp/complete.
 * Atomically consumes a verified challenge bound to the pending session cookie + statusToken:
 * - Never allows unverified registration when sender phone is hidden or mismatches.
 * - Authenticates existing verified account if one exists for the phone hash.
 * - Otherwise creates a new confirmed phone account + issues a genuine Supabase session.
 */
export async function handleCompleteAuthRequest(
  request: Request,
  config: WhatsAppServerConfig,
  store: WhatsAppStore,
  provisioner: WhatsAppAuthProvisioner
): Promise<Response> {
  if (!isHttpsOrLocalDev(request, config.isProduction)) {
    return jsonResponse({ error: 'HTTPS is required.' }, 403);
  }
  if (!config.hmacSecret) {
    return jsonResponse({ error: 'Service misconfigured.' }, 503);
  }

  const rawRead = await readBoundedRawBytes(request, MAX_JSON_BODY_BYTES);
  if ('error' in rawRead) {
    return jsonResponse({ error: rawRead.error }, rawRead.status);
  }

  let body: {
    challengeId?: unknown;
    phone?: unknown;
    countryCode?: unknown;
  };
  try {
    body = JSON.parse(Buffer.from(rawRead.bytes).toString('utf8'));
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
  const auth = authenticatePendingChallengeRequest(request, challengeId, config.hmacSecret);
  if ('error' in auth) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const trustedIp = extractTrustedClientIp(request.headers);
  const ipHash = hmacSha256Hex(config.hmacSecret, `ip:${trustedIp}`);
  const completeLimit = await store.consumeRateLimit(`complete:${ipHash}`, 20, 900);
  if (!completeLimit.allowed) {
    return new Response(
      JSON.stringify({
        error: `Too many attempts. Please wait ${completeLimit.retryAfterSeconds}s and try again.`,
        retryAfterSeconds: completeLimit.retryAfterSeconds,
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(completeLimit.retryAfterSeconds),
        },
      }
    );
  }

  const rawPhone = typeof body.phone === 'string' ? body.phone : '';
  const countryCode: CountryCode =
    typeof body.countryCode === 'string' && /^[A-Z]{2}$/i.test(body.countryCode)
      ? (body.countryCode.toUpperCase() as CountryCode)
      : DEFAULT_COUNTRY_CODE;

  const normalizedPhone = normalizeE164Phone(rawPhone, countryCode);
  if (!normalizedPhone) {
    return jsonResponse({ error: 'Invalid mobile number.' }, 400);
  }
  const submittedPhoneHash = hmacSha256Hex(config.hmacSecret, `phone:${normalizedPhone}`);

  const consumed = await store.consumeVerifiedChallenge(
    challengeId,
    auth.sessionHash,
    auth.uid
  );
  if ('error' in consumed) {
    const statusMap: Record<string, number> = {
      challenge_not_found: 404,
      challenge_user_mismatch: 403,
      challenge_already_consumed: 409,
      challenge_expired: 410,
      challenge_not_verified: 409,
    };
    return jsonResponse(
      {
        error:
          consumed.error === 'challenge_already_consumed'
            ? 'This verification challenge has already been used.'
            : consumed.error === 'challenge_expired'
              ? 'This verification challenge expired. Please start a new check.'
              : consumed.status === 'hidden_sender'
                ? 'WhatsApp hid your sender phone number, so verification could not be completed.'
                : 'WhatsApp verification has not completed for this session.',
        code: consumed.error,
      },
      statusMap[consumed.error] || 400
    );
  }

  if (!constantTimeEqual(consumed.phoneE164Hash, submittedPhoneHash)) {
    safeMonitorLog('warn', 'complete_phone_mismatch', { challengeId });
    return jsonResponse(
      { error: 'Submitted phone number does not match the verified WhatsApp challenge.' },
      403
    );
  }

  const issued = await provisioner.resolveOrCreateAndIssueSession({
    phoneE164: normalizedPhone,
    phoneE164Hash: consumed.phoneE164Hash,
    targetUserId: consumed.userId ?? auth.uid,
    method: 'whatsapp_inbound',
  });
  if ('error' in issued) {
    return jsonResponse({ error: issued.error }, issued.status);
  }

  safeMonitorLog('info', 'whatsapp_auth_completed', {
    challengeId,
    isNewAccount: issued.isNewAccount,
    method: 'whatsapp_inbound',
  });

  return new Response(
    JSON.stringify({
      ok: true,
      phoneVerified: true,
      isNewAccount: issued.isNewAccount,
      profileCompleted: issued.profileCompleted,
      phoneE164: normalizedPhone,
      session: issued.session,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Set-Cookie': buildSetSessionCookieHeader('', config.isProduction, 0),
      },
    }
  );
}

/**
 * Legacy email account migration handler for POST /api/auth/whatsapp/migrate-legacy.
 * Allows pre-existing unverified email/password accounts to prove credential ownership,
 * bind a verified inbound WhatsApp number permanently (without losing trips/members/expenses),
 * and receive a persistent passwordless session. Rejects accounts already migrated.
 */
export async function handleLegacyMigrationRequest(
  request: Request,
  config: WhatsAppServerConfig,
  store: WhatsAppStore,
  provisioner: WhatsAppAuthProvisioner
): Promise<Response> {
  if (!isHttpsOrLocalDev(request, config.isProduction)) {
    return jsonResponse({ error: 'HTTPS is required.' }, 403);
  }
  if (!config.hmacSecret) {
    return jsonResponse({ error: 'Service misconfigured.' }, 503);
  }

  const rawRead = await readBoundedRawBytes(request, MAX_JSON_BODY_BYTES);
  if ('error' in rawRead) {
    return jsonResponse({ error: rawRead.error }, rawRead.status);
  }

  let body: {
    challengeId?: unknown;
    phone?: unknown;
    countryCode?: unknown;
    email?: unknown;
    password?: unknown;
  };
  try {
    body = JSON.parse(Buffer.from(rawRead.bytes).toString('utf8'));
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
  const auth = authenticatePendingChallengeRequest(request, challengeId, config.hmacSecret);
  if ('error' in auth) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const trustedIp = extractTrustedClientIp(request.headers);
  const ipHash = hmacSha256Hex(config.hmacSecret, `ip:${trustedIp}`);
  const limitRes = await store.consumeRateLimit(`migrate:${ipHash}`, 10, 900);
  if (!limitRes.allowed) {
    return new Response(
      JSON.stringify({
        error: `Too many migration attempts. Please wait ${limitRes.retryAfterSeconds}s.`,
        retryAfterSeconds: limitRes.retryAfterSeconds,
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(limitRes.retryAfterSeconds),
        },
      }
    );
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const rawPhone = typeof body.phone === 'string' ? body.phone : '';
  const countryCode: CountryCode =
    typeof body.countryCode === 'string' && /^[A-Z]{2}$/i.test(body.countryCode)
      ? (body.countryCode.toUpperCase() as CountryCode)
      : DEFAULT_COUNTRY_CODE;

  if (!email || !password) {
    return jsonResponse({ error: 'Enter your legacy account email and password.' }, 400);
  }
  const normalizedPhone = normalizeE164Phone(rawPhone, countryCode);
  if (!normalizedPhone) {
    return jsonResponse({ error: 'Invalid mobile number.' }, 400);
  }
  const submittedPhoneHash = hmacSha256Hex(config.hmacSecret, `phone:${normalizedPhone}`);

  // Prove legacy account ownership first (and reject already-migrated accounts)
  const credCheck = await provisioner.verifyLegacyCredentials(email, password);
  if ('error' in credCheck) {
    return jsonResponse({ error: credCheck.error }, credCheck.status);
  }

  // Ensure phone isn't already bound to a different user
  const phoneTakenByOther = await store.isPhoneHashRegisteredVerified(
    submittedPhoneHash,
    credCheck.userId
  );
  if (phoneTakenByOther) {
    return jsonResponse(
      { error: 'This WhatsApp number is already linked to another TripLedger account.' },
      409
    );
  }

  const consumed = await store.consumeVerifiedChallenge(
    challengeId,
    auth.sessionHash,
    auth.uid
  );
  if ('error' in consumed) {
    return jsonResponse(
      {
        error: 'Verify your WhatsApp message before completing legacy account migration.',
        code: consumed.error,
      },
      409
    );
  }

  if (!constantTimeEqual(consumed.phoneE164Hash, submittedPhoneHash)) {
    return jsonResponse(
      { error: 'Submitted phone number does not match the verified WhatsApp challenge.' },
      403
    );
  }

  const issued = await provisioner.resolveOrCreateAndIssueSession({
    phoneE164: normalizedPhone,
    phoneE164Hash: consumed.phoneE164Hash,
    targetUserId: credCheck.userId,
    method: 'whatsapp_inbound',
  });
  if ('error' in issued) {
    return jsonResponse({ error: issued.error }, issued.status);
  }

  safeMonitorLog('info', 'legacy_account_migrated', { challengeId });

  return new Response(
    JSON.stringify({
      ok: true,
      migrated: true,
      phoneVerified: true,
      profileCompleted: issued.profileCompleted,
      phoneE164: normalizedPhone,
      session: issued.session,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Set-Cookie': buildSetSessionCookieHeader('', config.isProduction, 0),
      },
    }
  );
}

/**
 * Independent SMS OTP confirmation fallback (POST /api/auth/whatsapp/fallback-confirm).
 * Used ONLY after genuine Supabase Phone SMS OTP verification (`phone_confirmed_at` present)
 * when WhatsApp hides the sender phone number (BSUID privacy mode). Never allows unverified signup.
 */
export async function handleIndependentFallbackConfirmRequest(
  request: Request,
  config: WhatsAppServerConfig,
  store: WhatsAppStore,
  userResolver: UserSessionResolver,
  provisioner: WhatsAppAuthProvisioner
): Promise<Response> {
  if (!isHttpsOrLocalDev(request, config.isProduction)) {
    return jsonResponse({ error: 'HTTPS is required.' }, 403);
  }
  if (!config.hmacSecret) {
    return jsonResponse({ error: 'Service misconfigured.' }, 503);
  }

  const supabaseJwt = extractBearerToken(request.headers.get('authorization'));
  if (!supabaseJwt) {
    return jsonResponse({ error: 'SMS OTP verification session required.' }, 401);
  }
  const authUser = await userResolver.resolveUserFromAccessToken(supabaseJwt);
  if (!authUser) {
    return jsonResponse({ error: 'Invalid or expired account session.' }, 401);
  }

  const rawRead = await readBoundedRawBytes(request, MAX_JSON_BODY_BYTES);
  if ('error' in rawRead) {
    return jsonResponse({ error: rawRead.error }, rawRead.status);
  }

  let body: { phone?: unknown; countryCode?: unknown };
  try {
    body = JSON.parse(Buffer.from(rawRead.bytes).toString('utf8'));
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  const trustedIp = extractTrustedClientIp(request.headers);
  const ipHash = hmacSha256Hex(config.hmacSecret, `ip:${trustedIp}`);
  const accountHash = hmacSha256Hex(config.hmacSecret, `fallback:${authUser.id}`);
  const [ipLimit, acctLimit] = await Promise.all([
    store.consumeRateLimit(`fallback_ip:${ipHash}`, 20, 900),
    store.consumeRateLimit(`fallback_acct:${accountHash}`, 5, 900),
  ]);
  const blocked = [ipLimit, acctLimit].find((r) => !r.allowed);
  if (blocked) {
    return new Response(
      JSON.stringify({
        error: `Too many verification attempts. Please wait ${blocked.retryAfterSeconds}s.`,
        retryAfterSeconds: blocked.retryAfterSeconds,
      }),
      {
        status: 429,
        headers: {
          'Content-Type': 'application/json',
          'Retry-After': String(blocked.retryAfterSeconds),
        },
      }
    );
  }

  const rawPhone = typeof body.phone === 'string' ? body.phone : '';
  const countryCode: CountryCode =
    typeof body.countryCode === 'string' && /^[A-Z]{2}$/i.test(body.countryCode)
      ? (body.countryCode.toUpperCase() as CountryCode)
      : DEFAULT_COUNTRY_CODE;
  const normalizedPhone = normalizeE164Phone(rawPhone, countryCode);
  if (!normalizedPhone) {
    return jsonResponse({ error: 'Enter a valid E.164 phone number.' }, 400);
  }

  const confirmedPhoneE164 = authUser.phoneE164 ? normalizeE164Phone(authUser.phoneE164) : null;
  if (!authUser.phoneConfirmedAt || !confirmedPhoneE164 || confirmedPhoneE164 !== normalizedPhone) {
    safeMonitorLog('warn', 'fallback_sms_not_confirmed');
    return jsonResponse(
      {
        error:
          'Phone number has not been independently confirmed via SMS OTP yet.',
      },
      403
    );
  }

  const phoneHash = hmacSha256Hex(config.hmacSecret, `phone:${normalizedPhone}`);
  const issued = await provisioner.resolveOrCreateAndIssueSession({
    phoneE164: normalizedPhone,
    phoneE164Hash: phoneHash,
    targetUserId: authUser.id,
    method: 'independent_sms',
  });

  if ('error' in issued) {
    return jsonResponse({ error: issued.error }, issued.status);
  }

  safeMonitorLog('info', 'whatsapp_phone_verified', { method: 'independent_sms' });
  return jsonResponse({
    ok: true,
    phoneVerified: true,
    profileCompleted: issued.profileCompleted,
    method: 'independent_sms',
    phoneE164: normalizedPhone,
    session: issued.session,
  });
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}
