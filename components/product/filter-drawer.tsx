'use client';

import { type ReactNode, type RefObject, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerFooter, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { cn } from '@/lib/utils';

interface IFilterDrawerProps {
  canClear: boolean;
  children: ReactNode;
  isOpen: boolean;
  onApply: () => void;
  onClear: () => void;
  onOpenChange: (open: boolean) => void;
  /** Gets keyboard focus back when the drawer closes. */
  triggerRef: RefObject<HTMLButtonElement | null>;
}

/** Filters for screens without the sidebar. Choices inside are a draft until Apply. */
export function FilterDrawer(props: IFilterDrawerProps) {
  const [isSideDrawer, setIsSideDrawer] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 640px)');
    const syncDrawerMode = () => {
      setIsSideDrawer(mediaQuery.matches);
    };

    syncDrawerMode();
    mediaQuery.addEventListener('change', syncDrawerMode);

    return () => {
      mediaQuery.removeEventListener('change', syncDrawerMode);
    };
  }, []);

  return (
    <Drawer open={props.isOpen} direction={isSideDrawer ? 'left' : 'bottom'} onOpenChange={props.onOpenChange}>
      <DrawerContent
        // The title says it all; without this the dialog library asks for a description.
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          props.triggerRef.current?.focus();
        }}
        className={cn(
          'flex flex-col overflow-hidden overscroll-none bg-background p-0',
          isSideDrawer
            ? 'h-[100svh] w-[88vw] max-w-sm rounded-none border-r border-border/70 shadow-[20px_0_48px_-30px_rgba(15,23,42,0.35)]'
            : 'h-[100svh] w-full rounded-t-[32px] border-t border-border/70 shadow-[0_-18px_50px_-34px_rgba(15,23,42,0.28)]',
        )}
      >
        <DrawerHeader className="border-b border-border/70 px-4 py-4 text-left sm:px-5">
          <DrawerTitle className="text-xl font-semibold tracking-tight">Filters</DrawerTitle>
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">
          {props.children}
        </div>
        <DrawerFooter
          className="border-t border-border/70 bg-background/98 px-4 py-4 supports-backdrop-filter:backdrop-blur sm:px-5"
          style={{
            paddingBottom: isSideDrawer
              ? '1rem'
              : 'max(env(safe-area-inset-bottom, 0px), 1rem)',
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-12 rounded-full"
              disabled={!props.canClear}
              onClick={props.onClear}
            >
              Clear
            </Button>
            <Button type="button" className="h-12 rounded-full" onClick={props.onApply}>
              Apply
            </Button>
          </div>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
