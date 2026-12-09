/* eslint-disable @next/next/no-img-element */

import { forwardRef, type ImgHTMLAttributes } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { KujiPrizeTiles } from '@/components/kuji/kuji-prize-tiles';

function loadImageWithNaturalSize(image: HTMLImageElement, naturalWidth: number, naturalHeight: number) {
  Object.defineProperty(image, 'naturalWidth', {
    configurable: true,
    value: naturalWidth,
  });
  Object.defineProperty(image, 'naturalHeight', {
    configurable: true,
    value: naturalHeight,
  });
  fireEvent.load(image);
}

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

describe('KujiPrizeTiles', () => {
  it('labels the prize details and restores focus to the tile after closing', async () => {
    const user = userEvent.setup();

    render(
      <KujiPrizeTiles
        compact
        items={[{
          description: 'Premium prize details',
          id: 'ticket-1',
          imageUrl: 'https://cdn.example.com/prizes/prize-one.jpg',
          kujiProductName: 'Ichiban Kuji Moonlight Parade',
          name: 'Prize One',
          prizeCode: 'A',
          prizeTier: 'A',
        }]}
      />,
    );

    const prizeTile = screen.getByRole('button', { name: /Prize One/i });

    expect(prizeTile).toHaveClass('rounded-[1.15rem]');
    expect(screen.getByText('Ichiban Kuji Moonlight Parade')).toBeInTheDocument();
    expect(within(prizeTile).getByTestId('storefront-image-skeleton')).toHaveClass(
      'absolute',
      'inset-0',
      'h-full',
      'w-full',
    );

    loadImageWithNaturalSize(within(prizeTile).getByAltText('Prize One'), 800, 800);

    expect(within(prizeTile).queryByTestId('storefront-image-skeleton')).not.toBeInTheDocument();

    prizeTile.focus();
    await user.keyboard('{Enter}');

    const dialog = await screen.findByRole('dialog', { name: 'Prize One' });
    expect(dialog).toHaveAccessibleDescription('Premium prize details');
    const titleId = dialog.getAttribute('aria-labelledby');
    const titleTargets = [...dialog.querySelectorAll('[id]')].filter((element) => element.id === titleId);
    expect(titleTargets).toHaveLength(1);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(prizeTile).toHaveFocus());

    await user.keyboard('{Enter}');
    const reopened = await screen.findByRole('dialog', { name: 'Prize One' });
    await user.click(within(reopened).getByRole('button', { name: 'Close dialog' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(prizeTile).toHaveFocus());
  });

  it('sizes regular prize image frames from the loaded image ratio instead of a fixed square crop', () => {
    render(
      <KujiPrizeTiles
        enableDialog={false}
        items={[{
          description: null,
          id: 'prize-landscape',
          imageUrl: 'https://cdn.example.com/prizes/prize-landscape.jpg',
          name: 'Landscape Prize',
          prizeCode: 'B',
          prizeTier: 'B',
        }]}
      />,
    );

    const prizeTile = screen.getByRole('article');
    const imageFrame = within(prizeTile).getByTestId('kuji-prize-image-frame');

    expect(imageFrame).toHaveClass('aspect-[4/3]');
    expect(imageFrame).not.toHaveStyle({ aspectRatio: '2' });

    loadImageWithNaturalSize(within(prizeTile).getByAltText('Landscape Prize'), 1200, 600);

    expect(imageFrame).toHaveStyle({ aspectRatio: '2' });
  });
});
