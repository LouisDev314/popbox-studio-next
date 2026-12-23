import { describe, expect, it } from 'vitest';
import { getVariantDisplayName } from '@/utils/product-variant';

describe('getVariantDisplayName', () => {
  it('hides the placeholder name and keeps real ones', () => {
    expect(getVariantDisplayName('Default')).toBeNull();
    expect(getVariantDisplayName(' default ')).toBeNull();
    expect(getVariantDisplayName(null)).toBeNull();
    expect(getVariantDisplayName('')).toBeNull();
    expect(getVariantDisplayName(' My Melody ')).toBe('My Melody');
  });
});
