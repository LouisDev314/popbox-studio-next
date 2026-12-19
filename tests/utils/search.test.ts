import { describe, expect, it } from 'vitest';
import { getSearchQueryState } from '@/utils/search';

describe('getSearchQueryState', () => {
  it('maps the trimmed query length to the default, too-short and search states', () => {
    expect(getSearchQueryState('')).toBe('empty');
    expect(getSearchQueryState('   ')).toBe('empty');
    expect(getSearchQueryState('g')).toBe('too_short');
    expect(getSearchQueryState(' go ')).toBe('too_short');
    expect(getSearchQueryState('goj')).toBe('ready');
    expect(getSearchQueryState('  one piece ')).toBe('ready');
  });
});
