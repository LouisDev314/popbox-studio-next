'use client';

import { useState } from 'react';
import { Copy, ExternalLink, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface ITrackPackageButtonProps {
  className?: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
}

/**
 * Opens the carrier's tracking page (number already filled in) and quietly copies
 * the tracking number too, in case the carrier's page asks for it again. Only the
 * copy-only fallback confirms the copy, since the customer stays on this page.
 */
export function TrackPackageButton(props: ITrackPackageButtonProps) {
  const [copied, setCopied] = useState(false);
  const trackingNumber = props.trackingNumber?.trim() || null;

  if (!props.trackingUrl && !trackingNumber) {
    return null;
  }

  const copyTrackingNumber = (confirm: boolean) => {
    if (!trackingNumber || !navigator.clipboard) return;
    navigator.clipboard.writeText(trackingNumber).then(() => setCopied(confirm), () => setCopied(false));
  };

  return (
    <div className={cn('flex flex-col items-start gap-1.5', props.className)}>
      {props.trackingUrl ? (
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <a href={props.trackingUrl} target="_blank" rel="noreferrer" onClick={() => copyTrackingNumber(false)}>
            <Truck aria-hidden="true" className="mr-1.5 h-4 w-4" />
            Track package
            <ExternalLink aria-hidden="true" className="ml-1.5 h-3.5 w-3.5" />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </Button>
      ) : (
        <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => copyTrackingNumber(true)}>
          <Copy aria-hidden="true" className="mr-1.5 h-4 w-4" />
          Copy tracking number
        </Button>
      )}
      <p aria-live="polite" className="text-xs text-muted-foreground empty:hidden">
        {copied ? 'Tracking number copied.' : null}
      </p>
    </div>
  );
}
