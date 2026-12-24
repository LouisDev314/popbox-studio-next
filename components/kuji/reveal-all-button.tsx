import { PackageOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Opens every waiting ticket of one kuji. Sits on its own line, left-aligned, right above the tickets. */
export function RevealAllButton({ disabled, onClick, productName }: {
  disabled: boolean;
  onClick: () => void;
  productName: string;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className="mt-4 flex !border-primary-strong/40 bg-accent font-semibold text-primary-strong hover:!border-primary-strong/70 hover:bg-secondary hover:text-primary-strong"
      disabled={disabled}
      onClick={onClick}
    >
      <PackageOpen className="mr-2 h-4 w-4" aria-hidden="true" />
      Reveal All
      <span className="sr-only"> tickets for {productName}</span>
    </Button>
  );
}
