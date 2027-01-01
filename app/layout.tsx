import './globals.css';
import localFont from 'next/font/local';

import { auth } from '@/auth';
import Providers from '@/app/providers';
import { InlineScript } from '@/app/inline-script';
import AppToaster from '@/components/app-shell/AppToaster';
import type { Metadata } from 'next';
import React from 'react';

const publicSans = localFont({
  src: './fonts/PublicSans.ttf',
  variable: '--font-agency',
  weight: '100 900',
  display: 'swap',
});
const manrope = localFont({
  src: './fonts/Manrope.ttf',
  variable: '--font-manrope',
  weight: '200 800',
  display: 'swap',
});

const themeInitScript = `
(() => {
  const storageKey = 'agency-theme';
  const root = document.documentElement;
  let theme = root.dataset.agencyTheme;
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === 'light' || stored === 'dark') theme = stored;
  } catch {
    // Storage may be disabled. Keep the server's initial appearance.
  }
  root.dataset.agencyTheme = theme;
  root.classList.toggle('dark', theme === 'dark');
})();
`;

export const metadata: Metadata = {
  title: 'Open Agency',
  description:
    'Open Agency is a local operating harness for designing, running, and inspecting agentic workflows, agents, models, tools, and integrations.',
  icons: {
    icon: {
      url: '/images/open-agency.svg',
      type: 'image/svg+xml',
    },
  },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth();
  const defaultTheme = process.env.AGENCY_DEFAULT_THEME === 'light' ? 'light' : 'dark';
  return (
    <html
      lang="en"
      data-agency-theme={defaultTheme}
      className={`${publicSans.variable} ${manrope.variable} ${defaultTheme === 'dark' ? 'dark' : ''}`}
      suppressHydrationWarning
    >
      <head>
        <InlineScript html={themeInitScript} />
        <title>Open Agency</title>
      </head>
      <body className="min-h-dvh">
        <Providers session={session} defaultTheme={defaultTheme}>
          {children}
          <AppToaster />
        </Providers>
      </body>
    </html>
  );
}
