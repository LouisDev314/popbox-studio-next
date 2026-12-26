import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AdminLoginPage from '@/app/(admin)/admin/login/page';

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => null }));

describe('AdminLoginPage', () => {
  it('posts the form, so submitting before hydration never puts the password in the URL', () => {
    render(<AdminLoginPage />);

    expect(screen.getByLabelText('Password').closest('form')).toHaveAttribute('method', 'post');
  });
});
