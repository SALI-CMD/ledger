import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

let savedPrompt: BeforeInstallPromptEvent | null = null;
let installedState = false;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const nav = window.navigator as Navigator & { standalone?: boolean };
    const matchesStandalone =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches;
    return matchesStandalone || nav.standalone === true;
  } catch {
    return false;
  }
}

function checkIsIos(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const ua = window.navigator?.userAgent ?? '';
    const isAppleMobile = /iphone|ipad|ipod/i.test(ua);
    const isIpadOs =
      window.navigator?.platform === 'MacIntel' && (window.navigator?.maxTouchPoints ?? 0) > 1;
    return isAppleMobile || isIpadOs;
  } catch {
    return false;
  }
}

if (typeof window !== 'undefined') {
  try {
    installedState = checkIsStandalone();

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      savedPrompt = e as BeforeInstallPromptEvent;
      notifyListeners();
    });

    window.addEventListener('appinstalled', () => {
      savedPrompt = null;
      installedState = true;
      notifyListeners();
    });

    if (typeof window.matchMedia === 'function') {
      const mediaQuery = window.matchMedia('(display-mode: standalone)');
      mediaQuery?.addEventListener?.('change', () => {
        installedState = checkIsStandalone();
        notifyListeners();
      });
    }
  } catch {
    // Ignore restricted WebView environments on iOS
  }
}

export function usePwaInstall() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const rerender = () => setTick((t) => t + 1);
    listeners.add(rerender);
    return () => {
      listeners.delete(rerender);
    };
  }, []);

  const isStandalone = installedState || checkIsStandalone();
  const isIos = checkIsIos();
  const hasNativePrompt = Boolean(savedPrompt);
  // Always show in normal browsers; hide only when running in installed/standalone mode
  const canInstall = !isStandalone;

  const triggerNativeInstall = useCallback(async () => {
    if (!savedPrompt) return false;
    await savedPrompt.prompt();
    const choice = await savedPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      savedPrompt = null;
      installedState = true;
      notifyListeners();
      return true;
    }
    return false;
  }, []);

  return {
    isStandalone,
    isIos,
    hasNativePrompt,
    canInstall,
    triggerNativeInstall,
  };
}
