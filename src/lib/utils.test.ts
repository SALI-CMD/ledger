import { describe, expect, it } from 'vitest';
import {
  buildTripInviteUrl,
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
    expect(token).toMatch(/^ooty-[a-z2-9]{8}$/);
    expect(getPublicAppOrigin()).toBe(PRODUCTION_APP_URL);
    expect(buildTripInviteUrl(token)).toBe(`${PRODUCTION_APP_URL}/join/${token}`);
  });

  it('extracts invite tokens from /join/ URLs, legacy ?invite= URLs, and raw codes', () => {
    expect(extractInviteTokenOrCode('https://ledger-delta-sable.vercel.app/join/ooty-a8k2m9x7')).toBe(
      'ooty-a8k2m9x7'
    );
    expect(extractInviteTokenOrCode('/join/ooty-a8k2m9x7')).toBe('ooty-a8k2m9x7');
    expect(
      extractInviteTokenOrCode('https://ledger-delta-sable.vercel.app/?invite=legacytok123')
    ).toBe('legacytok123');
    expect(extractInviteTokenOrCode('TL-849201')).toBe('TL-849201');
  });
});
