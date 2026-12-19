import { CheckCircle2, AlertCircle, RotateCcw, X } from 'lucide-react';
import { useTripLedger } from '@/context/TripLedgerContext';

export function Toaster() {
  const { toasts, dismissToast } = useTripLedger();

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-50 flex flex-col items-center gap-2 sm:bottom-5 sm:left-auto sm:right-5 sm:w-96">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] px-4 py-3 shadow-lg transition-smooth"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {t.variant === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#111111] dark:text-white" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{t.title}</p>
              {t.description && (
                <p className="text-xs text-[var(--muted-foreground)] line-clamp-2">
                  {t.description}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {t.undoAction && (
              <button
                type="button"
                onClick={() => {
                  t.undoAction?.();
                  dismissToast(t.id);
                }}
                className="inline-flex items-center gap-1 rounded-full bg-[#F3F3F3] px-2.5 py-1 text-xs font-semibold text-[#111111] hover:bg-[#E5E5E5] dark:bg-[#292929] dark:text-white cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
