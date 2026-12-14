import { beforeEach, describe, expect, it } from 'vitest';
import {
  checkOtpRateLimit,
  formatPhoneForDisplay,
  OTP_COOLDOWN_SECONDS,
  recordOtpSend,
  validateAndFormatPhone,
} from './phoneAuth';

function installLocalStorageMock() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
    },
    configurable: true,
    writable: true,
  });
}

describe('Mobile Phone Auth validation & OTP rate limiting', () => {
  beforeEach(() => {
    installLocalStorageMock();
  });

  it('validates Indian +91 numbers and strips spaces, leading 0, or +91 prefix', () => {
    const valid = validateAndFormatPhone('+91', '98765 43210');
    expect(valid).toEqual({
      ok: true,
      e164: '+919876543210',
      national: '9876543210',
      display: '+91 98765 43210',
    });

    const withZero = validateAndFormatPhone('+91', '09876543210');
    expect(withZero.ok).toBe(true);
    if (withZero.ok) expect(withZero.e164).toBe('+919876543210');

    const withPrefix = validateAndFormatPhone('+91', '+91 9876543210');
    expect(withPrefix.ok).toBe(true);
    if (withPrefix.ok) expect(withPrefix.e164).toBe('+919876543210');

    const invalidShort = validateAndFormatPhone('+91', '98765');
    expect(invalidShort.ok).toBe(false);

    const invalidStart = validateAndFormatPhone('+91', '1234567890');
    expect(invalidStart.ok).toBe(false);
  });

  it('supports international country codes in E.164 format', () => {
    const uae = validateAndFormatPhone('+971', '50 123 4567');
    expect(uae.ok).toBe(true);
    if (uae.ok) expect(uae.e164).toBe('+971501234567');

    expect(formatPhoneForDisplay('+919876543210')).toBe('+91 98765 43210');
  });

  it('enforces 60s per-number resend cooldown and 15m abuse rate cap', () => {
    const phone = '+919876543210';
    const t0 = 1_700_000_000_000;

    expect(checkOtpRateLimit(phone, t0).allowed).toBe(true);
    recordOtpSend(phone, t0);

    const duringCooldown = checkOtpRateLimit(phone, t0 + 10_000);
    expect(duringCooldown.allowed).toBe(false);
    if (!duringCooldown.allowed) {
      expect(duringCooldown.retryAfterSec).toBe(OTP_COOLDOWN_SECONDS - 10);
    }

    expect(checkOtpRateLimit(phone, t0 + 61_000).allowed).toBe(true);

    // Trigger 5 total OTP requests within 15 minutes
    for (let i = 1; i <= 4; i++) {
      recordOtpSend(`+91987654321${i}`, t0 + i * 1000);
    }
    const abusive = checkOtpRateLimit('+919876543299', t0 + 5000);
    expect(abusive.allowed).toBe(false);
  });
});
