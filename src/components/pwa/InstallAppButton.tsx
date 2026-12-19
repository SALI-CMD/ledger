import { useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share, Smartphone } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { usePwaInstall } from '@/hooks/usePwaInstall';
import { cn } from '@/lib/utils';

interface InstallAppButtonProps {
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  className?: string;
  label?: string;
  compactOnMobile?: boolean;
}

export function InstallAppButton({
  variant = 'outline',
  size = 'default',
  className,
  label = 'Install App',
  compactOnMobile = false,
}: InstallAppButtonProps) {
  const { canInstall, hasNativePrompt, isIos, triggerNativeInstall } = usePwaInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (!canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      await triggerNativeInstall();
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={() => void handleClick()}
        className={cn(className)}
      >
        <Download className="h-4 w-4 shrink-0" />
        {compactOnMobile ? (
          <>
            <span className="sm:hidden">Install</span>
            <span className="hidden sm:inline">{label}</span>
          </>
        ) : (
          <span>{label}</span>
        )}
      </Button>

      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F3F3F3] text-[#111111] dark:bg-[#292929] dark:text-white">
                <Smartphone className="h-4 w-4" />
              </div>
              <DialogTitle>Install TripLedger App</DialogTitle>
            </div>
            <DialogDescription>
              Install Ledger to your home screen for quick launch, full-screen view, and offline access.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            {/* iPhone / iOS Safari instructions */}
            <div
              className={cn(
                'rounded-xl border p-3.5 space-y-1.5',
                isIos
                  ? 'border-[#111111] bg-[#F3F3F3] dark:border-white dark:bg-[#222222]'
                  : 'border-[var(--border)]'
              )}
            >
              <div className="flex items-center gap-2 font-bold text-[#111111] dark:text-white">
                <Share className="h-4 w-4 shrink-0" />
                <span>iPhone (Safari)</span>
              </div>
              <p className="text-xs text-[var(--foreground)]">
                Tap <strong>Share</strong> → <strong>Add to Home Screen</strong>
              </p>
              <p className="text-[11px] text-[var(--muted-foreground)] flex items-center gap-1">
                <PlusSquare className="h-3.5 w-3.5 shrink-0" />
                Then tap <strong>Add</strong> in the top-right corner.
              </p>
            </div>

            {/* Android / Chrome instructions */}
            <div
              className={cn(
                'rounded-xl border p-3.5 space-y-1.5',
                !isIos
                  ? 'border-[#111111] bg-[#F3F3F3] dark:border-white dark:bg-[#222222]'
                  : 'border-[var(--border)]'
              )}
            >
              <div className="flex items-center gap-2 font-bold text-[#111111] dark:text-white">
                <MoreVertical className="h-4 w-4 shrink-0" />
                <span>Android (Chrome / Browser)</span>
              </div>
              <p className="text-xs text-[var(--foreground)]">
                Tap the browser menu <strong>(⋮)</strong> → <strong>Install App</strong>
              </p>
              <p className="text-[11px] text-[var(--muted-foreground)]">
                If using an in-app browser (WhatsApp/Instagram), open this page in Chrome or Safari first.
              </p>
            </div>
          </div>

          <Button className="w-full mt-4" onClick={() => setGuideOpen(false)}>
            Got It
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
