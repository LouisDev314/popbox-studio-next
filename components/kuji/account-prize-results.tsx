import { AccountPrizeTile } from '@/components/kuji/account-prize-tile';
import type { IAccountKujiResult } from '@/interfaces/account';

interface IAccountPrizeResultsProps {
  isRevealing: (resultId: string) => boolean;
  onReveal: (resultId: string) => void;
  productName: string;
  results: IAccountKujiResult[];
}

export function AccountPrizeResults({
  isRevealing,
  onReveal,
  productName,
  results,
}: IAccountPrizeResultsProps) {
  if (results.length === 0) return null;

  return (
    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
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
  );
}
