import { act, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalDate } from '@/components/storefront/local-date';

const ORIGINAL_TZ = process.env.TZ;

async function hydrate(element: React.ReactElement, serverHtml: string) {
  const container = document.createElement('div');
  container.innerHTML = serverHtml;
  document.body.appendChild(container);
  const onRecoverableError = vi.fn();

  await act(async () => {
    hydrateRoot(container, element, { onRecoverableError });
  });

  const text = container.textContent;
  container.remove();
  return { onRecoverableError, text };
}

describe('LocalDate', () => {
  afterEach(() => {
    process.env.TZ = ORIGINAL_TZ;
  });

  it('renders store time on the server', () => {
    process.env.TZ = 'America/Toronto';

    expect(renderToString(<LocalDate value="2026-01-01T03:30:00.000Z" withTime />)).toBe(
      '<span>Dec 31, 2025, 8:30 p.m.</span>',
    );
  });

  it('renders the customer\'s local time in the browser', () => {
    process.env.TZ = 'America/Toronto';

    render(
      <p>
        Placed <LocalDate value="2026-01-01T03:30:00.000Z" withTime />
      </p>,
    );

    expect(screen.getByText('Dec 31, 2025, 10:30 p.m.')).toBeInTheDocument();
  });

  it('hydrates store time without a mismatch, then switches to local time', async () => {
    process.env.TZ = 'America/Toronto';
    const element = <p>Placed <LocalDate value="2026-01-01T03:30:00.000Z" withTime /></p>;

    const { onRecoverableError, text } = await hydrate(element, renderToString(element));

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(text).toBe('Placed Dec 31, 2025, 10:30 p.m.');
  });

  it('accepts server text that the browser words differently, and replaces it', async () => {
    // In the store's own zone the browser's two texts are equal, so only a remount replaces the server's.
    process.env.TZ = 'America/Edmonton';
    const element = <p>Placed <LocalDate value="2026-01-01T03:30:00.000Z" withTime /></p>;
    const serverHtml = renderToString(element).replace('2025, 8:30 p.m.', '2025 at 8:30 PM');
    expect(serverHtml).toContain('Dec 31, 2025 at 8:30 PM');

    const { onRecoverableError, text } = await hydrate(element, serverHtml);

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(text).toBe('Placed Dec 31, 2025, 8:30 p.m.');
  });

  it('shows the fallback for a missing or invalid value', () => {
    render(
      <p>
        <LocalDate value="not-a-date" fallback="N/A" />
      </p>,
    );

    expect(screen.getByText('N/A')).toBeInTheDocument();
  });
});
