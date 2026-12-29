'use client';

import { useSession } from 'next-auth/react';
import { AppInlineState } from '@/components/app-shell/AppState';
import { LiveObservatory } from '@/modules/observatory/live/LiveObservatory';
import { useDashboard } from './useDashboard';

function Office() {
  const activity = useDashboard(true);
  return <LiveObservatory activity={activity} />;
}

export default function WorkspaceHome() {
  const { data, status } = useSession();
  if (status === 'loading')
    return <AppInlineState variant="loading" title="Loading workspace" />;
  return <Office key={data?.user?.id} />;
}
