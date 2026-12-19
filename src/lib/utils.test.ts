import { describe, expect, it } from 'vitest';
import {
  buildTripInviteUrl,
  deriveTripStatusFromDates,
  extractInviteTokenOrCode,
  generateTripInviteToken,
  getPublicAppOrigin,
  PRODUCTION_APP_URL,
  slugifyTripName,
} from './utils';

describe('Trip Invitation URL utilities', () => {
  it('slugifies trip names cleanly and falls back to trip', () => {
    expect(slugifyTripName('Ooty')).toBe('ooty');
    expect(slugifyTripName('Kerala Group Trip 2026!')).toBe('kerala-group-trip-2026');
    expect(slugifyTripName('   ')).toBe('trip');
  });

  it('generates short slugged tokens and production /join/ URLs', () => {
    const token = generateTripInviteToken('Ooty');
    expect(token).toMatch(/^ooty-[a-z2-9]{6}$/);
    expect(getPublicAppOrigin()).toBe(PRODUCTION_APP_URL);
    expect(buildTripInviteUrl(token)).toBe(`${PRODUCTION_APP_URL}/join/${token}`);
  });

  it('extracts invite tokens from /join/ URLs, legacy ?invite= URLs, and raw codes', () => {
    expect(extractInviteTokenOrCode('https://tripledgerbysali.vercel.app/join/ooty-a8k2m9')).toBe(
      'ooty-a8k2m9'
    );
    expect(extractInviteTokenOrCode('/join/ooty-a8k2m9')).toBe('ooty-a8k2m9');
    expect(
      extractInviteTokenOrCode('https://tripledgerbysali.vercel.app/?invite=legacytok123')
    ).toBe('legacytok123');
    expect(extractInviteTokenOrCode('TL-849201')).toBe('TL-849201');
  });

  it('derives trip status accurately from start and end dates', () => {
    expect(deriveTripStatusFromDates('2026-12-25', '2026-12-28', '2026-12-19')).toBe('upcoming');
    expect(deriveTripStatusFromDates('2026-12-19', '2026-12-19', '2026-12-19')).toBe('ongoing');
    expect(deriveTripStatusFromDates('2026-12-15', '2026-12-22', '2026-12-19')).toBe('ongoing');
    expect(deriveTripStatusFromDates('2026-12-10', '2026-12-15', '2026-12-19')).toBe('completed');
  });
});
