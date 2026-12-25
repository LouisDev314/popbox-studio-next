import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

describe('Accordion', () => {
  it('sends the text of closed panels with the page', () => {
    const html = renderToString(
      <Accordion>
        <AccordionItem value="shipping">
          <AccordionTrigger>Do you ship to Alberta?</AccordionTrigger>
          <AccordionContent>Yes, across Canada.</AccordionContent>
        </AccordionItem>
      </Accordion>,
    );
    const page = document.createElement('div');
    page.innerHTML = html;
    const panel = page.querySelector('[data-slot="accordion-content"]');

    expect(panel).toHaveTextContent('Yes, across Canada.');
    expect(panel).not.toHaveAttribute('hidden');
  });
});
