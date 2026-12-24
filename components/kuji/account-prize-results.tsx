import { AccountPrizeTile } from '@/components/kuji/account-prize-tile';
import { RevealAllButton } from '@/components/kuji/reveal-all-button';
import type { IAccountKujiResult } from '@/interfaces/account';

interface IAccountPrizeResultsProps {
  error: string | null;
  isBusy: boolean;
  isRevealing: (resultId: string) => boolean;
  onReveal: (resultId: string) => void;
  onRevealAll: (resultIds: string[]) => void;
  productName: string;
  results: IAccountKujiResult[];
}

export function AccountPrizeResults({
  error,
  isBusy,
  isRevealing,
  onReveal,
  onRevealAll,
  productName,
  results,
}: IAccountPrizeResultsProps) {
  if (results.length === 0) return null;

  const waitingIds = results.filter((result) => !result.revealedAt && !result.voidedAt).map((result) => result.id);

  return (
    <div>
      {waitingIds.length > 1 ? (
        <RevealAllButton productName={productName} disabled={isBusy} onClick={() => onRevealAll(waitingIds)} />
      ) : null}
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {results.map((result) => (
          <AccountPrizeTile
            key={result.id}
            result={result}
            productName={productName}
            isRevealing={isRevealing(result.id)}
            onReveal={() => onReveal(result.id)}
          />
        ))}
      </div>
    </div>
  );
}
