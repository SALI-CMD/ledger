export interface CountryDialOption {
  code: string;
  name: string;
  dialCode: string;
  placeholder: string;
}

export const DEFAULT_COUNTRY_DIAL_CODE = '+91';

export const COUNTRY_DIAL_OPTIONS: CountryDialOption[] = [
  { code: 'IN', name: 'India', dialCode: '+91', placeholder: '98765 43210' },
  { code: 'US', name: 'United States', dialCode: '+1', placeholder: '415 555 0123' },
  { code: 'GB', name: 'United Kingdom', dialCode: '+44', placeholder: '7700 900077' },
  { code: 'AE', name: 'UAE', dialCode: '+971', placeholder: '50 123 4567' },
  { code: 'SG', name: 'Singapore', dialCode: '+65', placeholder: '8123 4567' },
  { code: 'AU', name: 'Australia', dialCode: '+61', placeholder: '412 345 678' },
  { code: 'CA', name: 'Canada', dialCode: '+1', placeholder: '416 555 0199' },
  { code: 'MY', name: 'Malaysia', dialCode: '+60', placeholder: '12 345 6789' },
  { code: 'SA', name: 'Saudi Arabia', dialCode: '+966', placeholder: '50 123 4567' },
  { code: 'DE', name: 'Germany', dialCode: '+49', placeholder: '151 2345678' },
];

export type PhoneValidationResult =
  | { ok: true; e164: string; national: string; display: string }
  | { ok: false; error: string };

/**
 * Validates and normalizes a mobile number + country dial code into strict E.164 format.
 */
export function validateAndFormatPhone(
  dialCode: string,
  rawPhone: string
): PhoneValidationResult {
  const dialDigits = dialCode.replace(/\D/g, '');
  if (!dialDigits) {
    return { ok: false, error: 'Select a valid country code.' };
  }

  let digits = rawPhone.replace(/\D/g, '');
  if (!digits) {
    return { ok: false, error: 'Enter your mobile number.' };
  }

  // Strip country code if user pasted full international number into national field
  if (rawPhone.trim().startsWith('+') && digits.startsWith(dialDigits)) {
    digits = digits.slice(dialDigits.length);
  } else if (
    dialDigits === '91' &&
    digits.length === 12 &&
    digits.startsWith('91')
  ) {
    digits = digits.slice(2);
  }

  // Strip leading national trunk 0 (e.g. 09876543210 -> 9876543210)
  if (digits.startsWith('0') && digits.length > 6) {
    digits = digits.replace(/^0+/, '');
  }

  if (dialDigits === '91') {
    if (!/^[6-9]\d{9}$/.test(digits)) {
      return {
        ok: false,
        error: 'Enter a valid 10-digit Indian mobile number.',
      };
    }
    return {
      ok: true,
      e164: `+91${digits}`,
      national: digits,
      display: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`,
    };
  }

  const totalLen = dialDigits.length + digits.length;
  if (digits.length < 6 || totalLen < 7 || totalLen > 15) {
    return {
      ok: false,
      error: 'Enter a valid mobile number for the selected country.',
    };
  }

  return {
    ok: true,
    e164: `+${dialDigits}${digits}`,
    national: digits,
    display: `+${dialDigits} ${digits}`,
  };
}

export function formatPhoneForDisplay(phone?: string): string {
  if (!phone) return '';
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 12 && cleaned.startsWith('91')) {
    return `+91 ${cleaned.slice(2, 7)} ${cleaned.slice(7)}`;
  }
  return phone.startsWith('+') ? phone : `+${cleaned}`;
}

export const OTP_COOLDOWN_SECONDS = 60;
const OTP_MAX_SENDS_PER_WINDOW = 5;
const OTP_RATE_WINDOW_MS = 15 * 60 * 1000;
const OTP_GUARD_STORAGE_KEY = 'triple_ledger_otp_guard_v1';

interface OtpGuardState {
  lastSentByPhone: Record<string, number>;
  recentTimestamps: number[];
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    return null;
  } catch {
    return null;
  }
}

function readOtpGuard(): OtpGuardState {
  try {
    const storage = getSafeStorage();
    if (!storage) {
      return { lastSentByPhone: {}, recentTimestamps: [] };
    }
    const raw = storage.getItem(OTP_GUARD_STORAGE_KEY);
    if (!raw) return { lastSentByPhone: {}, recentTimestamps: [] };
    const parsed = JSON.parse(raw) as Partial<OtpGuardState>;
    return {
      lastSentByPhone:
        parsed.lastSentByPhone && typeof parsed.lastSentByPhone === 'object'
          ? parsed.lastSentByPhone
          : {},
      recentTimestamps: Array.isArray(parsed.recentTimestamps)
        ? parsed.recentTimestamps.filter((n) => typeof n === 'number')
        : [],
    };
  } catch {
    return { lastSentByPhone: {}, recentTimestamps: [] };
  }
}

function writeOtpGuard(state: OtpGuardState): void {
  try {
    const storage = getSafeStorage();
    if (!storage) return;
    storage.setItem(OTP_GUARD_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore restricted storage errors
  }
}

export function checkOtpRateLimit(
  e164Phone: string,
  nowMs = Date.now()
): { allowed: true } | { allowed: false; retryAfterSec: number; message: string } {
  const state = readOtpGuard();
  const lastSent = state.lastSentByPhone[e164Phone] ?? 0;
  const elapsedSec = Math.floor((nowMs - lastSent) / 1000);
  if (lastSent > 0 && elapsedSec < OTP_COOLDOWN_SECONDS) {
    const waitSec = OTP_COOLDOWN_SECONDS - Math.max(0, elapsedSec);
    return {
      allowed: false,
      retryAfterSec: waitSec,
      message: `Please wait ${waitSec}s before requesting another OTP.`,
    };
  }

  const activeWindow = state.recentTimestamps.filter((t) => nowMs - t < OTP_RATE_WINDOW_MS);
  if (activeWindow.length >= OTP_MAX_SENDS_PER_WINDOW) {
    const oldest = Math.min(...activeWindow);
    const retryAfterSec = Math.max(1, Math.ceil((OTP_RATE_WINDOW_MS - (nowMs - oldest)) / 1000));
    const waitMins = Math.ceil(retryAfterSec / 60);
    return {
      allowed: false,
      retryAfterSec,
      message: `Too many OTP requests. Please try again in ${waitMins} minute${waitMins === 1 ? '' : 's'}.`,
    };
  }

  return { allowed: true };
}

export function recordOtpSend(e164Phone: string, nowMs = Date.now()): void {
  const state = readOtpGuard();
  const pruned = state.recentTimestamps.filter((t) => nowMs - t < OTP_RATE_WINDOW_MS);
  pruned.push(nowMs);
  writeOtpGuard({
    lastSentByPhone: {
      ...state.lastSentByPhone,
      [e164Phone]: nowMs,
    },
    recentTimestamps: pruned,
  });
}
