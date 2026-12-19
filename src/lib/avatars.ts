export interface SelectableAvatar {
  id: 'male' | 'female';
  label: string;
  url: string;
}

const MALE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
  <defs>
    <linearGradient id="mbg" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#383838"/>
      <stop offset="100%" stop-color="#111111"/>
    </linearGradient>
  </defs>
  <rect width="120" height="120" rx="60" fill="url(#mbg)"/>
  <circle cx="60" cy="45" r="18" fill="#EAEAEA"/>
  <path d="M43 40c2-11 11-16 18-16 9 0 16 6 17 15-4-4-10-6-17-6-7 0-13 2-18 7z" fill="#181818"/>
  <path d="M26 106c4-20 18-31 34-31s30 11 34 31" fill="#EAEAEA"/>
  <path d="M49 77l11 11 11-11" stroke="#202020" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const FEMALE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" fill="none">
  <defs>
    <linearGradient id="fbg" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#383838"/>
      <stop offset="100%" stop-color="#111111"/>
    </linearGradient>
  </defs>
  <rect width="120" height="120" rx="60" fill="url(#fbg)"/>
  <path d="M36 55c0-18 10-30 24-30s24 12 24 30v17c0 3-2 5-5 5H41c-3 0-5-2-5-5V55z" fill="#181818"/>
  <circle cx="60" cy="47" r="17" fill="#EAEAEA"/>
  <path d="M43 43c4-7 12-10 21-10 5 0 9 2 13 5-2-8-9-13-17-13-9 0-16 7-17 18z" fill="#181818"/>
  <path d="M27 106c4-19 17-30 33-30s29 11 33 30" fill="#EAEAEA"/>
  <path d="M51 77c4 4 14 4 18 0" stroke="#202020" stroke-width="3" stroke-linecap="round"/>
</svg>`;

export const MALE_AVATAR_URL = `data:image/svg+xml;utf8,${encodeURIComponent(MALE_SVG)}`;
export const FEMALE_AVATAR_URL = `data:image/svg+xml;utf8,${encodeURIComponent(FEMALE_SVG)}`;

export const PROFILE_AVATARS: SelectableAvatar[] = [
  { id: 'male', label: 'Male', url: MALE_AVATAR_URL },
  { id: 'female', label: 'Female', url: FEMALE_AVATAR_URL },
];

export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;

export function normalizeUsernameInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
}

export function suggestUsernameFromName(fullName: string): string {
  const cleaned = fullName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  if (!cleaned) return '';
  if (cleaned.length >= 3) return cleaned;
  return `${cleaned}_tl`.slice(0, 24);
}
