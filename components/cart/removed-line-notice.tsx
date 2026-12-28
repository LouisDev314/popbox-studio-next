'use client';

import { Fragment, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { type IRemovedCartLines, useCartStore } from '@/hooks/use-cart';
import { cn } from '@/lib/utils';

interface IRemoval extends IRemovedCartLines {
  message: ReactNode;
}

const CLEAR_CART_CONTROL = 'clear-cart';

/**
 * Removing a line, or clearing the cart, is reversible: a "Removed … Undo" row takes its place and
 * focus. Undo then puts focus back on the button that was pressed, so keyboard users stay in place
 * instead of falling back to the page body.
 */
export function useUndoableCartRemove() {
  const removeItem = useCartStore((state) => state.removeItem);
  const clearCart = useCartStore((state) => state.clearCart);
  const restoreLines = useCartStore((state) => state.restoreLines);
  const [removal, setRemoval] = useState<(IRemoval & { control: string }) | null>(null);
  /** What Undo brought back: a line id, or the Clear cart button. Its button takes focus as it reappears. */
  const [restoredControl, setRestoredControl] = useState<string | null>(null);

  const remove = (cartItemId: string) => {
    const items = useCartStore.getState().items;
    const index = items.findIndex((item) => item.id === cartItemId);
    if (index < 0) return;

    const item = items[index];
    removeItem(cartItemId);

    if (!useCartStore.getState().items.some((existing) => existing.id === cartItemId)) {
      setRestoredControl(null);
      setRemoval({
        control: cartItemId,
        invalidItems: [],
        lines: [{ index, item }],
        message: <>Removed <span className="font-medium text-foreground">{item.product.name}</span>.</>,
      });
    }
  };

  const clear = () => {
    const { invalidItems, items } = useCartStore.getState();
    clearCart();

    const cleared = useCartStore.getState();
    if (cleared.items.length === 0 && cleared.invalidItems.length === 0) {
      setRestoredControl(null);
      setRemoval({
        control: CLEAR_CART_CONTROL,
        invalidItems,
        lines: items.map((item, index) => ({ index, item })),
        message: 'Your cart was cleared.',
      });
    }
  };

  const undo = () => {
    if (!removal) return;
    setRestoredControl(removal.control);
    restoreLines(removal);
    setRemoval(null);
  };

  return {
    clear,
    isCartRestored: restoredControl === CLEAR_CART_CONTROL,
    remove,
    removal,
    restoredLineId: restoredControl,
    undo,
  };
}

export function RemovedLineNotice(props: {
  className?: string;
  onUndo: () => void;
  removal: IRemoval;
}) {
  const undoRef = useRef<HTMLButtonElement>(null);

  // Layout effect: focus must land before the drawer's focus trap notices the removed button and
  // moves focus to its first control (the close button).
  useLayoutEffect(() => {
    undoRef.current?.focus();
  }, [props.removal]);

  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-2xl border border-dashed border-border/80 px-4 py-3 text-sm text-muted-foreground',
        props.className,
      )}
      data-testid="cart-removed-line"
    >
      <p aria-live="polite" className="min-w-0">
        {props.removal.message}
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
  removal: IRemoval | null;
  onUndo: () => void;
  noticeClassName?: string;
  renderItem: (item: TItem) => ReactNode;
}) {
  const notice = props.removal ? (
    <RemovedLineNotice removal={props.removal} onUndo={props.onUndo} className={props.noticeClassName} />
  ) : null;
  const noticeIndex = props.removal ? Math.min(props.removal.lines[0]?.index ?? 0, props.items.length) : -1;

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
