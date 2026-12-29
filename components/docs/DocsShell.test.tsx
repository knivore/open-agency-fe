import Link from 'next/link';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DocsShell from './DocsShell';

const { toggleTheme, session } = vi.hoisted(() => ({
  toggleTheme: vi.fn(),
  session: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
vi.mock('next-auth/react', () => ({ useSession: session }));
vi.mock('@/app/providers', () => ({
  useOptionalAgencyTheme: () => ({ theme: 'light', toggleTheme }),
}));

function renderDocs() {
  render(
    <DocsShell
      navigation={
        <nav aria-label="Documentation guides">
          <Link href="/docs/installation">Installation</Link>
          <Link href="/docs" aria-current="page">
            Overview
          </Link>
        </nav>
      }
      entries={[]}
    >
      Guide
    </DocsShell>
  );
}

describe('Documentation header', () => {
  it('uses the app mark and shared theme control for public readers', () => {
    session.mockReturnValue({ data: null });
    renderDocs();
    const header = within(screen.getByRole('banner'));
    const brand = header.getByRole('link', { name: 'Open Agency Docs' });
    expect(brand).toHaveAttribute('href', '/docs');
    expect(brand.querySelector('svg.agency-mark')).toBeInTheDocument();
    fireEvent.click(header.getByRole('button', { name: 'Switch to dark mode' }));
    expect(toggleTheme).toHaveBeenCalledOnce();
    expect(header.getByText('Ctrl K')).toBeInTheDocument();
  });

  it('leaves branding and theme settings to the signed-in workspace', () => {
    session.mockReturnValue({ data: { user: {} } });
    renderDocs();
    expect(screen.queryByRole('link', { name: 'Open Agency Docs' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /switch to dark mode/i })).not.toBeInTheDocument();
  });

  it('shows the current guide beside the article when signed in', () => {
    session.mockReturnValue({ data: { user: {} } });
    renderDocs();
    const index = screen.getByRole('navigation', { name: 'Documentation guides' });
    expect(index.closest('dialog')).toBeNull();
    expect(within(index).getByRole('link', { current: 'page' })).toHaveTextContent('Overview');
    expect(screen.getByText('Ctrl /')).toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
  });

  it('opens the compact guide list at the current page and closes it on Escape', async () => {
    session.mockReturnValue({ data: { user: {} } });
    renderDocs();
    const trigger = screen.getByRole('button', { name: 'All guides' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(trigger);
    const menu = await screen.findByRole('dialog', { name: 'All guides' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(within(menu).getByRole('link', { current: 'page' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });
});
