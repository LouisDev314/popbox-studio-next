'use client';

import { Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type TQuantityStepperSize = 'default' | 'sm';

interface IQuantityStepperProps {
  className?: string;
  decreaseDisabled?: boolean;
  decreaseLabel?: string;
  disabled?: boolean;
  increaseDisabled?: boolean;
  increaseLabel?: string;
  onDecrease: () => void;
  onIncrease: () => void;
  size?: TQuantityStepperSize;
  value: number;
}

const QUANTITY_STEPPER_SIZE_STYLES: Record<TQuantityStepperSize, string> = {
  default: 'h-10 px-1 [&_[data-slot=quantity-button]]:h-8 [&_[data-slot=quantity-button]]:w-8 [&_[data-slot=quantity-value]]:w-10',
  sm: 'h-9 px-1 [&_[data-slot=quantity-button]]:h-7 [&_[data-slot=quantity-button]]:w-7 [&_[data-slot=quantity-value]]:w-9',
};

// The visible circle stays compact; an invisible ring extends the tap target to at least 44px.
const QUANTITY_BUTTON_CLASS_NAME =
  'relative rounded-full aria-disabled:pointer-events-none aria-disabled:opacity-50 text-foreground hover:bg-primary/20 hover:text-foreground after:absolute after:-inset-2 after:rounded-full after:content-[\'\']';

/** At a limit, a button stays focusable: disabling it would drop keyboard focus to the top of the page. */
export function QuantityStepper(props: IQuantityStepperProps) {
  const size = props.size ?? 'default';

  return (
    <div
      className={cn(
        'inline-flex w-fit items-center rounded-full border border-primary/25 bg-primary/8',
        QUANTITY_STEPPER_SIZE_STYLES[size],
        props.className,
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={QUANTITY_BUTTON_CLASS_NAME}
        data-slot="quantity-button"
        disabled={props.disabled}
        aria-disabled={Boolean(props.disabled || props.decreaseDisabled)}
        onClick={props.decreaseDisabled ? undefined : props.onDecrease}
      >
        <Minus className="h-4 w-4" />
        <span className="sr-only">{props.decreaseLabel ?? 'Decrease quantity'}</span>
      </Button>
      <span
        className="text-center text-sm font-semibold text-foreground"
        data-slot="quantity-value"
        aria-live="polite"
      >
        {props.value}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={QUANTITY_BUTTON_CLASS_NAME}
        data-slot="quantity-button"
        disabled={props.disabled}
        aria-disabled={Boolean(props.disabled || props.increaseDisabled)}
        onClick={props.increaseDisabled ? undefined : props.onIncrease}
      >
        <Plus className="h-4 w-4" />
        <span className="sr-only">{props.increaseLabel ?? 'Increase quantity'}</span>
      </Button>
    </div>
  );
}
