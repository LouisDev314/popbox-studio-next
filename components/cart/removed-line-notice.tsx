'use client';

import { Fragment, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useCartStore } from '@/hooks/use-cart';
import { type ICartItem } from '@/interfaces/cart';
import { cn } from '@/lib/utils';

interface IRemovedLine {
  index: number;
  item: ICartItem;
}

/**
 * Removing a cart line is reversible: the line is replaced by a "Removed … Undo" row that takes
 * focus, so keyboard users stay in place instead of falling back to the page body.
 */
export function useUndoableCartRemove() {
  const removeItem = useCartStore((state) => state.removeItem);
  const restoreItem = useCartStore((state) => state.restoreItem);
  const [removed, setRemoved] = useState<IRemovedLine | null>(null);

  const remove = (cartItemId: string) => {
    const items = useCartStore.getState().items;
    const index = items.findIndex((item) => item.id === cartItemId);
    if (index < 0) return;

    const item = items[index];
    removeItem(cartItemId);

    if (!useCartStore.getState().items.some((existing) => existing.id === cartItemId)) {
      setRemoved({ index, item });
    }
  };

  const undo = () => {
    if (!removed) return;
    restoreItem(removed.item, removed.index);
    setRemoved(null);
  };

  return { removed, remove, undo, dismiss: () => setRemoved(null) };
}

export function RemovedLineNotice(props: {
  className?: string;
  item: ICartItem;
  onUndo: () => void;
}) {
  const undoRef = useRef<HTMLButtonElement>(null);

  // Layout effect: focus must land before the drawer's focus trap notices the removed button and
  // moves focus to its first control (the close button).
  useLayoutEffect(() => {
    undoRef.current?.focus();
  }, [props.item.id]);

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-2xl border border-dashed border-border/80 px-4 py-3 text-sm text-muted-foreground',
        props.className,
      )}
      data-testid="cart-removed-line"
    >
      <p aria-live="polite" className="min-w-0">
        Removed <span className="font-medium text-foreground">{props.item.product.name}</span>.
      </p>
      <Button ref={undoRef} type="button" variant="outline" size="sm" className="h-9 shrink-0 rounded-full px-4" onClick={props.onUndo}>
        Undo
      </Button>
    </div>
  );
}

/** Renders the lines with the Undo row in the removed line's place (or last, if it was last). */
export function CartLinesWithUndo<TItem extends { id: string }>(props: {
  items: TItem[];
  removed: IRemovedLine | null;
  onUndo: () => void;
  noticeClassName?: string;
  renderItem: (item: TItem) => ReactNode;
}) {
  const notice = props.removed ? (
    <RemovedLineNotice item={props.removed.item} onUndo={props.onUndo} className={props.noticeClassName} />
  ) : null;
  const noticeIndex = props.removed ? Math.min(props.removed.index, props.items.length) : -1;

  return (
    <>
      {props.items.map((item, index) => (
        <Fragment key={item.id}>
          {index === noticeIndex ? notice : null}
          {props.renderItem(item)}
        </Fragment>
      ))}
      {noticeIndex === props.items.length ? notice : null}
    </>
  );
}
