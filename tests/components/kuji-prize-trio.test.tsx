import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { KujiPrizeTrio } from '@/components/kuji/kuji-prize-trio';

describe('KujiPrizeTrio', () => {
  it('downloads the picture ahead of scripts only where it leads the page', () => {
    const { rerender } = render(<KujiPrizeTrio alt="Three Kuji prizes" sizes="100vw" priority />);
    expect(screen.getByAltText('Three Kuji prizes')).toHaveAttribute('fetchpriority', 'high');

    rerender(<KujiPrizeTrio alt="Three Kuji prizes" sizes="100vw" />);
    expect(screen.getByAltText('Three Kuji prizes')).not.toHaveAttribute('fetchpriority');
  });
});
