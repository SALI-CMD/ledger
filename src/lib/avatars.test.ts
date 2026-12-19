import { describe, expect, it } from 'vitest';
import {
  normalizeUsernameInput,
  PROFILE_AVATARS,
  suggestUsernameFromName,
  USERNAME_REGEX,
} from './avatars';

describe('avatars and username helpers', () => {
  it('provides exactly two selectable avatars (male and female)', () => {
    expect(PROFILE_AVATARS).toHaveLength(2);
    expect(PROFILE_AVATARS.map((a) => a.id)).toEqual(['male', 'female']);
    expect(PROFILE_AVATARS[0].url.startsWith('data:image/svg+xml')).toBe(true);
    expect(PROFILE_AVATARS[1].url.startsWith('data:image/svg+xml')).toBe(true);
  });

  it('suggests valid lowercase usernames from full names', () => {
    const suggested = suggestUsernameFromName('Arjun Nair');
    expect(suggested).toBe('arjun_nair');
    expect(USERNAME_REGEX.test(suggested)).toBe(true);
  });

  it('pads short names and sanitizes disallowed characters', () => {
    expect(suggestUsernameFromName('Al')).toBe('al_tl');
    expect(normalizeUsernameInput('Sali-Cmd! 208')).toBe('salicmd208');
  });
});
