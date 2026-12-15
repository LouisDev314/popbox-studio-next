import { describe, expect, it } from 'vitest';
import { getPaginationItems, getTotalPages, type TPaginationItem } from '@/utils/pagination';

function describeItems(items: TPaginationItem[]) {
  return items.map((item) => (item.type === 'ellipsis' ? '…' : String(item.page))).join(' ');
}

describe('getPaginationItems', () => {
  it('shows the first block of five with the last page pinned', () => {
    expect(describeItems(getPaginationItems(3, 20))).toBe('1 2 3 4 5 … 20');
  });

  it('moves to the next block with the first page pinned once past page five', () => {
    expect(describeItems(getPaginationItems(6, 20))).toBe('1 … 6 7 8 9 10 … 20');
  });

  it('shows the final partial block without a trailing ellipsis', () => {
    expect(describeItems(getPaginationItems(17, 18))).toBe('1 … 16 17 18');
  });

  it('pins the last page without an ellipsis when it directly follows the block', () => {
    expect(describeItems(getPaginationItems(2, 6))).toBe('1 2 3 4 5 6');
  });

  it('lists every page when they fit in one block', () => {
    expect(describeItems(getPaginationItems(1, 3))).toBe('1 2 3');
  });

  it('points ellipses at the page just outside the block', () => {
    const ellipses = getPaginationItems(8, 20).filter((item) => item.type === 'ellipsis');

    expect(ellipses).toEqual([
      { type: 'ellipsis', position: 'start', targetPage: 5 },
      { type: 'ellipsis', position: 'end', targetPage: 11 },
    ]);
  });

  it('keeps three block pages around the current page on compact screens when both ends are pinned', () => {
    const visible = getPaginationItems(10, 20)
      .filter((item) => item.type === 'page' && !item.isCompactHidden)
      .map((item) => (item.type === 'page' ? item.page : 0));

    expect(visible).toEqual([1, 8, 9, 10, 20]);
    expect(getPaginationItems(3, 20).some((item) => item.type === 'page' && item.isCompactHidden)).toBe(false);
  });

  it('clamps an out-of-range page to the last block', () => {
    expect(describeItems(getPaginationItems(99, 12))).toBe('1 … 11 12');
  });
});

describe('getTotalPages', () => {
  it('derives the page count from the total and page size', () => {
    expect(getTotalPages(92, 20)).toBe(5);
    expect(getTotalPages(0, 20)).toBe(1);
    expect(getTotalPages(92, undefined)).toBeUndefined();
  });
});
