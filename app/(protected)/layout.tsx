import React from 'react';
import { headers } from 'next/headers';
import AppShell from '../../components/app-shell/AppShell';

const ProtectedLayout = async ({ children }: Readonly<{ children: React.ReactNode }>) => {
  // Supply the page on its own from the first render. A nested shell would
  // mount a second assistant and compete with the parent for voice capture.
  const request = await headers();
  const embedded =
    request.get('sec-fetch-dest') === 'iframe' && request.get('sec-fetch-site') === 'same-origin';
  return <AppShell embedded={embedded}>{children}</AppShell>;
};

export default ProtectedLayout;
