import { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone } from 'lucide-react';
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
}

export function InstallAppButton({
  variant = 'outline',
  size = 'default',
  className,
  label = 'Install App',
}: InstallAppButtonProps) {
  const { canInstall, hasNativePrompt, isIos, triggerNativeInstall } = usePwaInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (!canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      await triggerNativeInstall();
      return;
    }
    if (isIos) {
      setIosGuideOpen(true);
    }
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
        <span>{label}</span>
      </Button>

      <Dialog open={iosGuideOpen} onOpenChange={setIosGuideOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#DCEFE5] text-[#134E3D]">
                <Smartphone className="h-4 w-4" />
              </div>
              <DialogTitle>Install Ledger on iOS</DialogTitle>
            </div>
            <DialogDescription>
              Add Ledger to your iPhone or iPad Home Screen for a full-screen native app experience.
            </DialogDescription>
          </DialogHeader>

          <ol className="space-y-3 text-sm">
            <li className="flex items-start gap-3 rounded-xl border border-[var(--border)] p-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#DCEFE5] text-[#134E3D]">
                <Share className="h-4 w-4" />
              </div>
              <div>
                <p className="font-semibold">1. Tap the Share button</p>
                <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                  Tap the Share icon in Safari&apos;s bottom or top toolbar.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-[var(--border)] p-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#DCEFE5] text-[#134E3D]">
                <PlusSquare className="h-4 w-4" />
              </div>
              <div>
                <p className="font-semibold">2. Tap &ldquo;Add to Home Screen&rdquo;</p>
                <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                  Scroll down in the share sheet, select <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                </p>
              </div>
            </li>
          </ol>

          <Button className="w-full mt-4" onClick={() => setIosGuideOpen(false)}>
            Got It
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
