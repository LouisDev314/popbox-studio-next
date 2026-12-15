export const PAGINATION_BLOCK_SIZE = 5;

export type TPaginationItem =
  | { type: 'page'; page: number; isCompactHidden: boolean }
  | { type: 'ellipsis'; position: 'start' | 'end'; targetPage: number };

export function getTotalPages(totalCount: number | undefined, pageSize: number | undefined) {
  if (totalCount === undefined || !pageSize) {
    return undefined;
  }

  return Math.max(Math.ceil(totalCount / pageSize), 1);
}

// Pages are shown in fixed blocks of five (1–5, 6–10, …) with the first and last
// page pinned. On narrow screens only three pages of the block stay visible when
// both ends are pinned, so the row never overflows.
export function getPaginationItems(currentPage: number, totalPages: number): TPaginationItem[] {
  const safeCurrentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const blockStart = Math.floor((safeCurrentPage - 1) / PAGINATION_BLOCK_SIZE) * PAGINATION_BLOCK_SIZE + 1;
  const blockEnd = Math.min(blockStart + PAGINATION_BLOCK_SIZE - 1, totalPages);
  const hasStartPin = blockStart > 1;
  const hasEndPin = blockEnd < totalPages;
  const isCompactable = hasStartPin && hasEndPin;
  const compactStart = Math.max(blockStart, Math.min(safeCurrentPage - 1, blockEnd - 2));
  const compactEnd = compactStart + 2;
  const items: TPaginationItem[] = [];

  if (hasStartPin) {
    items.push({ type: 'page', page: 1, isCompactHidden: false });
    items.push({ type: 'ellipsis', position: 'start', targetPage: blockStart - 1 });
  }

  for (let page = blockStart; page <= blockEnd; page += 1) {
    items.push({
      type: 'page',
      page,
      isCompactHidden: isCompactable && (page < compactStart || page > compactEnd),
    });
  }

  if (hasEndPin) {
    if (blockEnd < totalPages - 1) {
      items.push({ type: 'ellipsis', position: 'end', targetPage: blockEnd + 1 });
    }

    items.push({ type: 'page', page: totalPages, isCompactHidden: false });
  }

  return items;
}
