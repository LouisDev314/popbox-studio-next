/* eslint-disable @next/next/no-img-element */

import { forwardRef, type ImgHTMLAttributes } from 'react';
import { render, screen, within } from '@testing-library/react';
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
  it('shows every prize in one grid in tier order, each with its tier', () => {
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
      expect.stringContaining('Prize A Plush Doll'),
      expect.stringContaining('Prize A Acrylic Stand'),
      expect.stringContaining('Prize B Figure'),
      expect.stringContaining('Last One Bonus'),
    ]);
    expect(screen.queryAllByRole('region')).toHaveLength(0);
    expect(cards[0]).toHaveAccessibleName(/^Prize A Plush Doll.*Prize A, 3 of 10 left/);
    expect(cards[3]).toHaveAccessibleName(/^Last One Bonus\s*, Last One Prize, 1 of 1 left$/);
  });

  it('explains the draw and the Last One rule only when a Last One prize exists', () => {
    const { rerender } = render(
      <KujiPrizesView prizes={[createPrize({ id: 'a-1', name: 'Prize A Plush Doll' })]} />,
    );

    expect(screen.getByText(/Each ticket draws one prize at random/)).toBeInTheDocument();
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

  it('shows remaining over initial quantity for every prize, including Last One', () => {
    render(
      <KujiPrizesView
        prizes={[
          createPrize({
            id: 'a-1',
            initialQuantity: 10,
            name: 'Prize A Plush Doll',
            prizeCode: 'A1',
            prizeTier: 'A',
            remainingQuantity: 3,
          }),
          createPrize({
            id: 'last-one',
            initialQuantity: 1,
            name: 'Last One Bonus',
            prizeCode: 'LO',
            prizeTier: 'LO',
            remainingQuantity: 1,
          }),
        ]}
      />,
    );

    expect(screen.getByText('3 of 10 left')).toBeInTheDocument();
    expect(screen.getByText('1 of 1 left')).toBeInTheDocument();
    expect(screen.queryByText(/last one left/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/the last one left/i)).not.toBeInTheDocument();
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
