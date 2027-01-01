import type { ReactNode } from 'react';
import { TabsContent } from '@/components/library/shadcn/tabs';

export const settingsSections = [
  'General',
  'Schedules',
  'Runtime',
  'Monitoring',
  'Usage',
  'Review',
  'Queue',
  'Knowledge',
  'API & webhooks',
  'History',
] as const;

export function SettingsPanel({
  value,
  children,
}: {
  value: (typeof settingsSections)[number];
  children: ReactNode;
}) {
  return (
    // Keep partially filled forms and scroll positions when visiting a different section.
    <TabsContent
      forceMount
      value={value}
      className="max-h-[max(19rem,calc(100dvh-16rem))] min-w-0 space-y-4 overflow-auto p-1 pr-2 data-[state=inactive]:hidden"
    >
      {children}
    </TabsContent>
  );
}
