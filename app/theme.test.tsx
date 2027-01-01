import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import Providers, { useAgencyTheme } from './providers';

vi.mock('next-auth/react', () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => ({ data: null, status: 'unauthenticated' }),
}));

function Theme() {
  return <span>{useAgencyTheme().theme}</span>;
}

afterEach(() => {
  localStorage.removeItem('agency-theme');
  document.documentElement.classList.remove('dark');
  delete document.documentElement.dataset.agencyTheme;
  vi.unstubAllGlobals();
});

it.each([
  [null, 'dark'],
  ['invalid', 'dark'],
  ['dark', 'dark'],
  ['light', 'light'],
])('uses the startup theme unless a valid preference is saved (%s)', (saved, expected) => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  if (saved) localStorage.setItem('agency-theme', saved);
  render(<Providers session={null}><Theme /></Providers>);
  expect(screen.getByText(expected)).toBeVisible();
  expect(document.documentElement.dataset.agencyTheme).toBe(expected);
  expect(document.documentElement.classList.contains('dark')).toBe(expected === 'dark');
});
