import { Button } from '@/components/ui/button';

interface IAdminLoadErrorProps {
  message: string;
  isRetrying: boolean;
  onRetry: () => void;
}

/** Shown instead of an empty list, so a failed request never looks like missing data. */
export function AdminLoadError({ message, isRetrying, onRetry }: IAdminLoadErrorProps) {
  return (
    <div role="alert" className="px-6 py-12 text-center">
      <p className="text-sm font-medium text-destructive">{message}</p>
      <Button type="button" variant="outline" className="mt-4" disabled={isRetrying} onClick={onRetry}>
        {isRetrying ? 'Trying again…' : 'Try again'}
      </Button>
    </div>
  );
}
