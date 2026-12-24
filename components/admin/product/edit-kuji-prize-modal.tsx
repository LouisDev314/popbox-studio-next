'use client';

import { IKujiPrize } from '@/interfaces/product';
import { getAdminPrizeTierLabel } from '@/lib/kuji-prize-codes';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { EditKujiPrizeForm } from './edit-kuji-prize-form';

type EditKujiPrizeNotification = {
  type: 'success' | 'error';
  message: string;
};

interface IEditKujiPrizeModalProps {
  open: boolean;
  prize: IKujiPrize | null;
  prizes: IKujiPrize[];
  productId: string;
  onOpenChange: (open: boolean) => void;
  onNotify: (notification: EditKujiPrizeNotification) => void;
}

export function EditKujiPrizeModal({
  open,
  prize,
  prizes,
  productId,
  onOpenChange,
  onNotify,
}: IEditKujiPrizeModalProps) {
  if (!prize) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[min(calc(100vw-1.5rem),52rem)] rounded-3xl p-0"
        aria-describedby={undefined}
        onInteractOutside={(event) => {
          // Tapping or swiping away a pop-up must not close the dialog and lose the edits.
          if (event.target instanceof Element && event.target.closest('[data-sonner-toaster]')) {
            event.preventDefault();
          }
        }}
      >
        <div className="max-h-[calc(100vh-1.5rem)] overflow-y-auto p-6 sm:p-8">
          <DialogHeader className="mb-6 pr-12">
            <DialogTitle className="text-xl font-semibold text-foreground">
              Edit {prize.prizeCode} · {getAdminPrizeTierLabel(prize.prizeTier)}
            </DialogTitle>
          </DialogHeader>

          <EditKujiPrizeForm
            key={prize.id}
            productId={productId}
            prize={prize}
            prizes={prizes}
            onCancel={() => onOpenChange(false)}
            onSuccess={() => onOpenChange(false)}
            onNotify={onNotify}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
