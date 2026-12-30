import { renderToStaticMarkup } from 'react-dom/server';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import Login from './page';

const { router, signIn, authEnabled } = vi.hoisted(() => ({
  router: { replace: vi.fn(), refresh: vi.fn() },
  signIn: vi.fn(),
  authEnabled: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () =>
    new URLSearchParams({ email: 'admin@example.com', callbackUrl: '/runs?view=recent' }),
}));
vi.mock('next-auth/react', () => ({
  signIn,
  useSession: () => ({ status: 'unauthenticated' }),
}));
vi.mock('@/lib/api/config', () => ({ isAgencyDevAuthEnabled: authEnabled }));
vi.mock('@/app/providers', () => ({
  useOptionalAgencyTheme: () => ({ theme: 'light' }),
}));

function enterPassword() {
  const input = screen.getByLabelText('Password');
  fireEvent.change(input, { target: { value: 'sample password' } });
  return input;
}

describe('Open Agency login', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authEnabled.mockReturnValue(true);
  });

  it('prevents native credential submission while the page is hydrating', () => {
    const markup = new DOMParser().parseFromString(renderToStaticMarkup(<Login />), 'text/html');
    expect(markup.querySelector('form')?.method).toBe('post');
    for (const selector of ['#email', '#password', 'button[type="submit"]']) {
      expect(markup.querySelector(selector)?.hasAttribute('disabled')).toBe(true);
    }

    render(<Login />);
    expect(screen.getByLabelText('Password')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it('reveals and hides the password without changing the value or submitting', () => {
    render(<Login />);
    const input = enterPassword();
    expect(input).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveValue('sample password');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('clears a failed sign-in message when credentials change', async () => {
    signIn.mockResolvedValueOnce({ error: 'CredentialsSignin' });
    render(<Login />);
    const input = enterPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/email or password/i);
    fireEvent.change(input, { target: { value: 'updated password' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('allows a retry after a network error and returns to the requested page', async () => {
    signIn.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ ok: true });
    render(<Login />);
    enterPassword();
    const submit = screen.getByRole('button', { name: 'Sign in' });
    fireEvent.click(submit);
    expect(submit).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent(/try again/i);
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/runs?view=recent'));
    expect(signIn).toHaveBeenCalledWith('credentials', {
      email: 'admin@example.com',
      password: 'sample password',
      callbackUrl: '/runs?view=recent',
      redirect: false,
    });
  });

  it('keeps setup and documentation available when local sign-in is disabled', () => {
    authEnabled.mockReturnValue(false);
    render(<Login />);
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/disabled/i);
    expect(screen.getByRole('link', { name: /set up/i })).toHaveAttribute('href', '/setup');
    expect(screen.getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', '/docs');
  });
});
