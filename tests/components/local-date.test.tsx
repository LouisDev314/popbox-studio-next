import { act, render, screen } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalDate } from '@/components/storefront/local-date';

const ORIGINAL_TZ = process.env.TZ;

describe('LocalDate', () => {
  afterEach(() => {
    process.env.TZ = ORIGINAL_TZ;
  });

  it('renders store time on the server', () => {
    process.env.TZ = 'America/Toronto';

    expect(renderToString(<LocalDate value="2026-01-01T03:30:00.000Z" withTime />)).toBe(
      'Dec 31, 2025, 8:30 p.m.',
    );
  });

  it('renders the customer\'s local time in the browser', () => {
    process.env.TZ = 'America/Toronto';

    render(
      <p>
        Placed <LocalDate value="2026-01-01T03:30:00.000Z" withTime />
      </p>,
    );

    expect(screen.getByText('Placed Dec 31, 2025, 10:30 p.m.')).toBeInTheDocument();
  });

  it('hydrates store time without a mismatch, then switches to local time', async () => {
    process.env.TZ = 'America/Toronto';
    const element = <p>Placed <LocalDate value="2026-01-01T03:30:00.000Z" withTime /></p>;
    const container = document.createElement('div');
    container.innerHTML = renderToString(element);
    document.body.appendChild(container);
    const onRecoverableError = vi.fn();

    await act(async () => {
      hydrateRoot(container, element, { onRecoverableError });
    });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.textContent).toBe('Placed Dec 31, 2025, 10:30 p.m.');
    container.remove();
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
