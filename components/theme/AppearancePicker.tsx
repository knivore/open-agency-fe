'use client';

import { Moon, Sun } from 'lucide-react';
import { useOptionalAgencyTheme } from '@/app/providers';
import { Button } from '@/components/library/shadcn/button';

const appearances = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
] as const;

export default function AppearancePicker() {
  const appearance = useOptionalAgencyTheme();
  if (!appearance) return null;
  return (
    <fieldset className="min-w-0 max-w-sm">
      <legend className="mb-2 text-sm font-medium">Appearance</legend>
      <div className="grid grid-cols-2 gap-1 rounded-2xl border bg-muted p-1">
        {appearances.map(({ value, label, Icon }) => (
          <Button
            key={value}
            type="button"
            variant="ghost"
            aria-pressed={appearance.theme === value}
            onClick={() => appearance.setTheme(value)}
            className="min-h-11 px-2 text-muted-foreground aria-pressed:bg-card aria-pressed:font-semibold aria-pressed:text-primary aria-pressed:shadow-sm"
          >
            <Icon aria-hidden />
            {label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
