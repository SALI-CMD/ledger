import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

if (typeof window !== 'undefined') {
  (window as unknown as { __tlBooted?: boolean }).__tlBooted = true;
}

async function clearServiceWorkerCachesAndReload() {
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignore cleanup failures in restricted WebViews
  }
  window.location.reload();
}

// Recover once automatically if a stale iOS PWA / Safari cache requests a missing chunk
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    try {
      const key = 'tl_preload_retry';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        void clearServiceWorkerCachesAndReload();
      }
    } catch {
      window.location.reload();
    }
  });
}

try {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        const checkUpdate = () => {
          if (typeof navigator !== 'undefined' && !navigator.onLine) return;
          try {
            void registration.update()?.catch(() => {
              // ignore offline update check failures
            });
          } catch {
            // ignore update check errors in restricted WebViews
          }
        };
        window.addEventListener('focus', checkUpdate);
        window.addEventListener('online', checkUpdate);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkUpdate();
        });
        checkUpdate();
      },
      onRegisterError() {
        // Ignore registration errors in iOS in-app browsers or Lockdown Mode
      },
    });
  }
} catch {
  // Ignore when navigator.serviceWorker access is restricted
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : String(error ?? 'Unexpected error');
    return { hasError: true, errorMessage: message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F7F6] px-4 text-[#111815]">
          <div className="w-full max-w-sm rounded-2xl border border-[#DCE3DF] bg-white p-6 text-center shadow-sm space-y-4">
            <h1 className="text-lg font-bold text-[#134E3D]">TripLedger couldn’t load</h1>
            <p className="text-xs text-[#4A5751] break-words">
              {this.state.errorMessage || 'A browser compatibility or cache error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => void clearServiceWorkerCachesAndReload()}
              className="w-full min-h-[44px] rounded-xl bg-[#134E3D] px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              Reload App &amp; Clear Cache
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>
  );
}
