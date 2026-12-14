import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/library/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/library/shadcn/dropdown-menu';
import { interfaceModes, type InterfaceMode } from '@/lib/userPreferences';

const modeDetails = {
  basic: { label: 'Basic', description: 'Essentials, activity and approvals' },
  intermediate: { label: 'Intermediate', description: 'Workflows, agents and integrations' },
  advanced: { label: 'Advanced', description: 'Full workspace navigation and tools' },
} satisfies Record<InterfaceMode, { label: string; description: string }>;

export function InterfaceModeMenu({
  mode,
  onChange,
}: {
  mode: InterfaceMode;
  onChange: (mode: InterfaceMode) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          type="button"
          aria-label={`Interface mode: ${modeDetails[mode].label}`}
          className="h-11 gap-1.5 whitespace-nowrap border-(--agency-control-border) bg-(--agency-control-bg) px-2.5 text-(--agency-shell-text) sm:px-3"
        >
          {modeDetails[mode].label}
          <ChevronDown className="size-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 p-1.5">
        <DropdownMenuRadioGroup value={mode} aria-label="Interface mode">
          {interfaceModes.map((option) => (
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
