import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { Button } from '@/components/library/shadcn/button';
import ObservatoryRuntimeSurface from '@/modules/observatory/app/ObservatoryRuntimeSurface';
import StandaloneThemeToggle from '@/components/theme/StandaloneThemeToggle';

import styles from './page.module.css';

export const metadata: Metadata = {
  title: 'Observatory Builder',
  robots: {
    follow: false,
    index: false,
  },
};

export default function ObservatoryBuilderPage() {
  return (
    <main className={styles.page} aria-label="Observatory layout builder">
      <ObservatoryRuntimeSurface
        mode="builder"
        builderActions={
          <>
            <Button asChild variant="ghost">
              <Link href="/workspace">
                <ArrowLeft />
                Observatory
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/runs">Runs</Link>
            </Button>
            <StandaloneThemeToggle />
          </>
        }
      />
    </main>
  );
}
