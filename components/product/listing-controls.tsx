'use client';

import type { Ref } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

const toolbarControlClassName =
  'h-11 rounded-full border-border/70 bg-background/95 px-4 text-sm font-medium text-foreground shadow-[0_10px_30px_-20px_rgba(15,23,42,0.35)]';

interface IFiltersButtonProps {
  appliedCount: number;
  isOpen: boolean;
  onClick: () => void;
  ref: Ref<HTMLButtonElement>;
}

/** Opens the filter drawer below `lg`, where the filter sidebar doesn't fit. */
export function FiltersButton({ appliedCount, isOpen, onClick, ref }: IFiltersButtonProps) {
  return (
    <Button
      type="button"
      variant="outline"
      className={cn('lg:hidden', toolbarControlClassName)}
      aria-haspopup="dialog"
      ref={ref}
      aria-expanded={isOpen}
      onClick={onClick}
    >
      <SlidersHorizontal className="mr-2 h-4 w-4" />
      Filters
      {appliedCount > 0 ? (
        <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-foreground">
          {appliedCount}
        </span>
      ) : null}
    </Button>
  );
}

interface ISortSelectProps {
  id: string;
  items: ReadonlyArray<{ label: string; value: string }>;
  label: string;
  onChange: (value: string | null) => void;
  value: string;
}

export function SortSelect(props: ISortSelectProps) {
  const selectedLabel = props.items.find((item) => item.value === props.value)?.label ?? props.items[0]?.label;

  return (
    <Select id={props.id} value={props.value} onValueChange={props.onChange} modal={false}>
      <SelectTrigger
        className={cn(
          'min-w-[min(11.25rem,100%)] min-h-11 w-fit max-w-full justify-between gap-2 pl-4 pr-3.5',
          toolbarControlClassName,
          'hover:bg-accent/55',
        )}
        aria-label={props.label}
      >
        <SelectValue className="pl-0 font-medium text-foreground">{selectedLabel}</SelectValue>
      </SelectTrigger>
      <SelectContent className="min-w-45 w-fit max-w-full p-1 rounded-2xl" alignItemWithTrigger={false}>
        <SelectGroup>
          {props.items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
