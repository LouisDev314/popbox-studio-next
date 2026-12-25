'use client';

import { Accordion as AccordionPrimitive } from '@base-ui/react/accordion';
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

function Accordion({ className, ...props }: AccordionPrimitive.Root.Props) {
  return (
    <AccordionPrimitive.Root
      data-slot="accordion"
      className={cn(
        'w-full overflow-hidden rounded-2xl border border-border/60 bg-background',
        className,
      )}
      {...props}
    />
  );
}

function AccordionItem({ className, ...props }: AccordionPrimitive.Item.Props) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={cn('border-b border-border/60 last:border-b-0', className)}
      {...props}
    />
  );
}

function AccordionTrigger({
                            className,
                            children,
                            headingLevel = 'h3',
                            ...props
                          }: AccordionPrimitive.Trigger.Props & { headingLevel?: 'h2' | 'h3' }) {
  const Heading = headingLevel;

  return (
    <AccordionPrimitive.Header render={<Heading />} className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={cn(
          'group/accordion-trigger flex min-w-0 flex-1 items-center justify-between gap-3 px-6 py-5 text-left text-base font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer',
          className,
        )}
        {...props}
      >
        <span className="min-w-0 wrap-anywhere">{children}</span>
        <ChevronDownIcon className="pointer-events-none size-5 shrink-0 text-muted-foreground group-aria-expanded/accordion-trigger:hidden" />
        <ChevronUpIcon className="pointer-events-none hidden size-5 shrink-0 text-muted-foreground group-aria-expanded/accordion-trigger:block" />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  );
}

// Closed panels stay in the page, hidden by CSS, so search engines and AI crawlers can read them without clicking.
function AccordionContent({
                            className,
                            children,
                            ...props
                          }: AccordionPrimitive.Panel.Props) {
  return (
    <AccordionPrimitive.Panel
      data-slot="accordion-content"
      keepMounted
      hidden={false}
      className="invisible grid grid-rows-[0fr] transition-[grid-template-rows,visibility] duration-200 ease-out data-open:visible data-open:grid-rows-[1fr] motion-reduce:transition-none"
      {...props}
    >
      <div className="min-h-0 overflow-hidden">
        <div
          className={cn(
            'px-6 pb-6 text-base leading-8 text-muted-foreground',
            className,
          )}
        >
          {children}
        </div>
      </div>
    </AccordionPrimitive.Panel>
  );
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
