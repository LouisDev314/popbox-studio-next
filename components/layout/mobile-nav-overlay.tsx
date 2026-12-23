'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

interface IMobileNavOverlayProps {
  ariaLabel: string;
  children: ReactNode;
  // Null until the header has been measured; the panel stays out of the layout until then.
  headerHeight: number | null;
  initialFocusId?: string;
  isOpen: boolean;
  onClose: () => void;
  panelClassName?: string;
  containerClassName?: string;
  restoreFocusId?: string;
  // Asked on close; returning false leaves focus alone (e.g. the overlay closed because the page changed).
  shouldRestoreFocus?: () => boolean;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/**
 * The header stays usable while the panel is open (it holds the close and search controls), so
 * Tab cycles through the header and the panel instead of escaping into the page behind.
 */
function containTabFocus(event: KeyboardEvent, regions: Array<Element | null | undefined>) {
  const focusables = regions
    .flatMap((region) => (region ? Array.from(region.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)) : []))
    .filter((element) => !element.closest('[inert], [aria-hidden="true"], [hidden]'));
  if (focusables.length === 0) return;

  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;

  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

export function MobileNavOverlay(props: IMobileNavOverlayProps) {
  const ariaLabel = props.ariaLabel;
  const children = props.children;
  const initialFocusId = props.initialFocusId;
  const isOpen = props.isOpen;
  const onClose = props.onClose;
  const panelClassName = props.panelClassName;
  const containerClassName = props.containerClassName;
  const restoreFocusId = props.restoreFocusId;
  const shouldRestoreFocus = props.shouldRestoreFocus;
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const previouslyFocusedElement =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousBodyOverflow = document.body.style.overflow;
    const previousBodyTouchAction = document.body.style.touchAction;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    const trigger = restoreFocusId ? document.getElementById(restoreFocusId) : null;
    const header = trigger?.closest('header');
    let restoreTriggerFocus = true;

    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';
    document.documentElement.style.overflow = 'hidden';

    const initialFocusFrame = window.requestAnimationFrame(() => {
      const focusTarget =
        (initialFocusId ? document.getElementById(initialFocusId) : null) ?? panelRef.current;
      focusTarget?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'Tab') {
        containTabFocus(event, [header, panelRef.current]);
      }
    };
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || panelRef.current?.contains(target) || header?.contains(target)) {
        return;
      }

      restoreTriggerFocus = false;
      onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);

    return () => {
      window.cancelAnimationFrame(initialFocusFrame);
      document.body.style.overflow = previousBodyOverflow;
      document.body.style.touchAction = previousBodyTouchAction;
      document.documentElement.style.overflow = previousHtmlOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);

      if (restoreTriggerFocus && (shouldRestoreFocus?.() ?? true)) {
        window.requestAnimationFrame(() => {
          const focusTarget =
            (restoreFocusId ? document.getElementById(restoreFocusId) : null) ??
            previouslyFocusedElement;
          focusTarget?.focus();
        });
      }
    };
  }, [initialFocusId, isOpen, onClose, restoreFocusId, shouldRestoreFocus]);

  return (
    <div
      className={cn(
        'fixed inset-x-0 bottom-0 z-40',
        isOpen ? 'pointer-events-auto' : 'pointer-events-none',
        containerClassName,
      )}
      style={props.headerHeight === null ? { display: 'none' } : { top: props.headerHeight }}
      aria-hidden={!isOpen}
      inert={!isOpen}
    >
      <div
        className={cn(
          'absolute inset-0 bg-black/20 backdrop-blur-sm backdrop-saturate-150 transition-opacity duration-300',
          isOpen ? 'opacity-100' : 'opacity-0',
        )}
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-label={ariaLabel}
        tabIndex={-1}
        className={cn(
          'absolute inset-x-0 top-0 will-change-transform will-change-opacity transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-none',
          isOpen ? 'translate-y-0 opacity-100' : '-translate-y-3 opacity-0',
          panelClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}
