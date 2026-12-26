/* eslint-disable @next/next/no-img-element */

import { forwardRef, type ImgHTMLAttributes } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { KujiPrizesView } from '@/components/product/kuji-prizes-view';
import { type IKujiPrize } from '@/interfaces/product';

vi.mock('next/image', () => ({
  default: forwardRef<HTMLImageElement, ImgHTMLAttributes<HTMLImageElement> & {
    fill?: boolean;
    priority?: boolean;
  }>(function MockNextImage({
    alt,
    fill: _fill,
    priority: _priority,
    ...props
  }, ref) {
    return <img ref={ref} {...props} alt={alt ?? ''} />;
  }),
}));

function createPrize(overrides: Partial<IKujiPrize>): IKujiPrize {
  return {
    description: null,
    id: overrides.id ?? 'prize',
    imageUrl: null,
    initialQuantity: 10,
    name: 'Prize',
    prizeCode: 'A1',
    prizeTier: 'A',
    remainingQuantity: 3,
    sortOrder: 0,
    ...overrides,
  };
}

describe('KujiPrizesView', () => {
  it('puts the Last One prize first, then every other prize once in tier order', () => {
    render(
      <KujiPrizesView
        prizes={[
          createPrize({
            id: 'last-one',
            initialQuantity: 1,
            name: 'Last One Bonus',
            prizeCode: 'LO',
            prizeTier: 'LO',
            remainingQuantity: 1,
            sortOrder: 0,
          }),
          createPrize({
            id: 'b-1',
            name: 'Prize B Figure',
            prizeCode: 'B1',
            prizeTier: 'B',
            sortOrder: 0,
          }),
          createPrize({
            id: 'a-2',
            name: 'Prize A Acrylic Stand',
            prizeCode: 'A2',
            prizeTier: 'A',
            sortOrder: 1,
          }),
          createPrize({
            id: 'a-1',
            name: 'Prize A Plush Doll',
            prizeCode: 'A1',
            prizeTier: 'A',
            sortOrder: 0,
          }),
        ]}
      />,
    );

    const cards = screen.getAllByRole('button');

    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining('Last One Bonus'),
      expect.stringContaining('Prize A Plush Doll'),
      expect.stringContaining('Prize A Acrylic Stand'),
      expect.stringContaining('Prize B Figure'),
    ]);
    expect(screen.queryAllByRole('region')).toHaveLength(0);
    expect(cards[0]).toHaveAccessibleName(/^Last One Prize\s*Last One Bonus.*9 tickets left$/);
    expect(cards[1]).toHaveAccessibleName(/^Prize A Plush Doll.*Prize A, 3 of 10 left/);
  });

  it('explains the draw and the Last One rule only when a Last One prize exists', () => {
    const { rerender } = render(
      <KujiPrizesView prizes={[createPrize({ id: 'a-1', name: 'Prize A Plush Doll' })]} />,
    );

    expect(screen.getByText('Each ticket wins one prize.')).toBeInTheDocument();
    expect(screen.queryByText(/whoever buys the final ticket/)).not.toBeInTheDocument();

    rerender(
      <KujiPrizesView
        prizes={[
          createPrize({ id: 'a-1', name: 'Prize A Plush Doll' }),
          createPrize({ id: 'lo', name: 'Last One Bonus', prizeCode: 'LO', prizeTier: 'LO' }),
        ]}
      />,
    );

    expect(screen.getByText(/whoever buys the final ticket/)).toBeInTheDocument();
  });

  it('counts tickets left on the Last One card instead of "1 of 1 left"', async () => {
    const user = userEvent.setup();
    const lastOne = createPrize({
      id: 'last-one', initialQuantity: 1, name: 'Last One Bonus', prizeCode: 'LO', prizeTier: 'LO', remainingQuantity: 1,
    });
    const { rerender } = render(
      <KujiPrizesView prizes={[createPrize({ id: 'a-1', name: 'Prize A Plush Doll' }), lastOne]} />,
    );

    expect(screen.getByText('3 of 10 left')).toBeInTheDocument();
    expect(screen.getByText('3 tickets left')).toBeInTheDocument();
    expect(screen.queryByText('1 of 1 left')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Last One Bonus/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('3 tickets left')).toBeInTheDocument();
    expect(within(dialog).getByText(/whoever buys the final ticket/)).toBeInTheDocument();
    await user.keyboard('{Escape}');

    rerender(<KujiPrizesView prizes={[createPrize({ id: 'a-1', remainingQuantity: 1 }), lastOne]} />);
    expect(screen.getByText('1 ticket left')).toBeInTheDocument();
  });

  it('shows the Last One prize as sold out once the set is finished', () => {
    render(
      <KujiPrizesView
        prizes={[
          createPrize({ id: 'a-1', name: 'Prize A Plush Doll', remainingQuantity: 0 }),
          createPrize({
            id: 'last-one', initialQuantity: 1, name: 'Last One Bonus', prizeCode: 'LO', prizeTier: 'LO', remainingQuantity: 0,
          }),
        ]}
      />,
    );

    const card = screen.getByRole('button', { name: /Last One Bonus/ });

    expect(card).toHaveAccessibleName(/Sold out$/);
    expect(within(card).queryByText(/tickets? left/)).not.toBeInTheDocument();
    expect(within(card).queryByText(/whoever buys the final ticket/)).not.toBeInTheDocument();
  });

  it('uses image skeletons for Kuji PDP prize images before they load', () => {
    render(
      <KujiPrizesView
        prizes={[
          createPrize({
            id: 'a-1',
            imageUrl: 'https://cdn.example.com/prizes/a-plush.jpg',
            name: 'Prize A Plush Doll',
            prizeCode: 'A1',
            prizeTier: 'A',
          }),
        ]}
      />,
    );

    const prizeCard = screen.getByRole('button', { name: /Prize A Plush Doll/i });

    expect(within(prizeCard).getByTestId('storefront-image-skeleton')).toHaveClass(
      'absolute',
      'inset-0',
      'h-full',
      'w-full',
    );
  });
});
