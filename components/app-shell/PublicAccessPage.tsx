import type { ReactNode } from 'react';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { AgencyWordmark, PublicThemeToggle } from './PublicBrand';
import brand from './publicBrand.module.css';
import styles from './publicAccessPage.module.css';

export function PublicAccessPage({
  children,
  setup = false,
  wide = false,
}: {
  children: ReactNode;
  setup?: boolean;
  wide?: boolean;
}) {
  return (
    <div className={`${styles.page} ${brand.landscape}`}>
      <header className="flex items-center justify-between gap-2 px-4 py-3 sm:px-10 sm:py-6">
        <AgencyWordmark />
        <div className="flex items-center gap-2 sm:gap-6">
          <Link
            href={setup ? '/docs/installation' : '/docs'}
            className="inline-flex size-11 items-center justify-center gap-2 rounded-lg text-sm font-medium underline-offset-4 hover:underline sm:w-auto"
          >
            <BookOpen className="size-5 sm:size-[18px]" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">
              {setup ? 'Installation guide' : 'Documentation'}
            </span>
          </Link>
          <PublicThemeToggle />
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-5 pt-2 sm:pb-20 sm:pt-3">
        <section
          className={wide ? `${styles.panel} ${styles.wide}` : styles.panel}
          aria-labelledby={setup ? 'setup-title' : 'login-title'}
        >
          {children}
        </section>
      </main>
    </div>
  );
}
