import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import PageHeader from '@/components/app-shell/PageHeader';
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
      <PageHeader
        compact
        title="Observatory Builder"
        description="Select a room or item to edit it. Choose an asset or setup to place it on the floor."
        actions={
          <>
            <Button asChild variant="ghost">
              <Link href="/observatory">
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
      <ObservatoryRuntimeSurface mode="builder" />
    </main>
  );
}
