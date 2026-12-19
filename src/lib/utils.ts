import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateId(_prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC 4122 UUID v4 so Postgres UUID primary keys always accept generated IDs
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic hash for non-HTTPS local contexts
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(16);
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '';
  const d = new Date(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(isoStr: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function deriveTripStatusFromDates(
  startDate: string,
  endDate: string,
  referenceDate: string = todayIsoDate()
): 'upcoming' | 'ongoing' | 'completed' {
  if (!startDate || !endDate) return 'upcoming';
  if (referenceDate < startDate) return 'upcoming';
  if (referenceDate > endDate) return 'completed';
  return 'ongoing';
}

export interface TripProgressInfo {
  totalDays: number;
  currentDay: number;
  daysLeft: number;
  phase: 'upcoming' | 'active' | 'ended';
  label: string;
  tileLabel: string;
  isLastDayOrPast: boolean;
}

export function getTripProgress(startDate: string, endDate: string): TripProgressInfo {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  const today = new Date(`${todayIsoDate()}T00:00:00`);
  const msPerDay = 86_400_000;

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return {
      totalDays: 1,
      currentDay: 1,
      daysLeft: 0,
      phase: 'active',
      label: 'Active trip',
      tileLabel: 'Active trip',
      isLastDayOrPast: false,
    };
  }

  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / msPerDay) + 1);

  if (today.getTime() < start.getTime()) {
    const daysUntil = Math.max(1, Math.round((start.getTime() - today.getTime()) / msPerDay));
    return {
      totalDays,
      currentDay: 0,
      daysLeft: totalDays,
      phase: 'upcoming',
      label: `Starts in ${daysUntil} ${daysUntil === 1 ? 'day' : 'days'}`,
      tileLabel: `${totalDays}-day trip`,
      isLastDayOrPast: false,
    };
  }

  if (today.getTime() > end.getTime()) {
    return {
      totalDays,
      currentDay: totalDays,
      daysLeft: 0,
      phase: 'ended',
      label: `Ended · ${totalDays} ${totalDays === 1 ? 'day' : 'days'}`,
      tileLabel: 'Trip ended',
      isLastDayOrPast: true,
    };
  }

  const currentDay = Math.max(1, Math.round((today.getTime() - start.getTime()) / msPerDay) + 1);
  const daysLeft = Math.max(0, totalDays - currentDay);
  return {
    totalDays,
    currentDay,
    daysLeft,
    phase: 'active',
    label: `Day ${currentDay} of ${totalDays}`,
    tileLabel:
      daysLeft === 0
        ? 'Last day of trip'
        : `${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to go`,
    isLastDayOrPast: daysLeft === 0,
  };
}

export function nowLocalDateTimeInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function fileToDataUrl(file: File, maxDimension = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const result = reader.result as string;
      if (!file.type.startsWith('image/')) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export const PRODUCTION_APP_URL = 'https://tripledgerbysali.vercel.app';

export function getPublicAppOrigin(): string {
  const configured =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_SITE_URL
      ? String(import.meta.env.VITE_PUBLIC_SITE_URL).trim().replace(/\/+$/, '')
      : '';
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return window.location.origin;
    }
  }
  return PRODUCTION_APP_URL;
}

export function slugifyTripName(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/g, '');
  return slug || 'trip';
}

export function generateShortSecureSuffix(length = 6): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function generateTripInviteToken(tripName: string): string {
  return `${slugifyTripName(tripName)}-${generateShortSecureSuffix(6)}`;
}

export function buildTripInviteUrl(inviteToken: string): string {
  return `${getPublicAppOrigin()}/join/${encodeURIComponent(inviteToken)}`;
}

export function extractInviteTokenOrCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://') || trimmed.startsWith('/') || trimmed.includes('?')) {
      const parsed = new URL(
        trimmed.startsWith('http')
          ? trimmed
          : `https://example.com/${trimmed.replace(/^\/+/, '')}`
      );
      const pathMatch = parsed.pathname.match(/^\/join\/([^/?#]+)/i);
      if (pathMatch?.[1]) {
        return decodeURIComponent(pathMatch[1]).trim();
      }
      const qToken = parsed.searchParams.get('invite') || parsed.searchParams.get('join');
      if (qToken) return qToken.trim();
    }
  } catch {
    // Fallback to raw value
  }
  return trimmed;
}
