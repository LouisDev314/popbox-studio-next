import { describe, expect, it } from 'vitest';
import { getPrizeStockClasses } from '@/lib/utils';

describe('getPrizeStockClasses', () => {
  it('uses one neutral style for every prize still in stock', () => {
    const inStock = 'border-border bg-background text-muted-foreground';

    expect(getPrizeStockClasses(1)).toBe(inStock);
    expect(getPrizeStockClasses(2)).toBe(inStock);
    expect(getPrizeStockClasses(60)).toBe(inStock);
  });

  it('marks sold-out prizes', () => {
    expect(getPrizeStockClasses(0)).toBe('border-border bg-muted text-foreground');
  });
});
