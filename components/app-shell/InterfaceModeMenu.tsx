import { AudioLines, ChevronDown, PanelsTopLeft } from 'lucide-react';

import { Button } from '@/components/library/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/library/shadcn/dropdown-menu';
import { homes, type Home } from '@/lib/userPreferences';

const modeDetails = {
  voice: { label: 'Voice', description: 'Talk, type and open pages in windows' },
  workspace: { label: 'Workspace', description: 'Browse pages with Voice in the corner' },
} satisfies Record<Home, { label: string; description: string }>;

export function InterfaceModeMenu({
  mode,
  onChange,
  compact = false,
}: {
  mode: Home;
  compact?: boolean;
  onChange: (mode: Home) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          type="button"
          aria-label={`Home: ${modeDetails[mode].label}`}
          className="h-11 gap-1.5 whitespace-nowrap border-(--agency-control-border) bg-(--agency-control-bg) px-2.5 text-(--agency-shell-text) sm:px-3"
        >
          {compact ? (
            mode === 'voice' ? (
              <AudioLines aria-hidden />
            ) : (
              <PanelsTopLeft aria-hidden />
            )
          ) : (
            <>
              {modeDetails[mode].label}
              <ChevronDown className="size-4" aria-hidden="true" />
            </>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 p-1.5">
        <DropdownMenuRadioGroup value={mode} aria-label="Home">
          {homes.map((option) => (
            <DropdownMenuRadioItem
              key={option}
              value={option}
              onSelect={() => onChange(option)}
              className="min-h-11 py-2 pl-8 pr-3"
            >
              <span className="flex flex-col">
                <span className="font-medium">{modeDetails[option].label}</span>
                <span className="text-xs text-muted-foreground">
                  {modeDetails[option].description}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
