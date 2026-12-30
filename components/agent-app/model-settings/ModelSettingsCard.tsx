import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Badge } from '../../library/shadcn/badge';
import type { llmCardTone } from './providerSettings';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '../../library/shadcn/card';

export function ModelSettingsCard({
  isEditing,
  tone,
  title,
  description,
  badge,
  children,
}: {
  isEditing: boolean;
  tone: ReturnType<typeof llmCardTone>;
  title: string;
  description: string;
  badge: string;
  children: ReactNode;
}) {
  return (
    <Card
      className={cn(
        'relative overflow-hidden rounded-none border-0 border-b border-neutral-200 bg-transparent shadow-none transition-colors last:border-b-0 dark:border-white/10 dark:bg-transparent dark:shadow-none',
        !isEditing && 'hover:bg-neutral-50/75 dark:hover:bg-white/[0.025]'
      )}
    >
      <span className={cn('absolute inset-y-0 left-0 w-1', tone.accent)} />
      {isEditing ? (
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg dark:text-slate-50">{title}</CardTitle>
              <CardDescription className="dark:text-slate-300">{description}</CardDescription>
            </div>
            <Badge variant="outline" className={tone.badge}>
              {badge}
            </Badge>
          </div>
        </CardHeader>
      ) : null}
      <CardContent
        className={cn(
          'text-sm text-neutral-600 dark:text-slate-200',
          isEditing ? 'space-y-3' : 'p-0'
        )}
      >
        {children}
      </CardContent>
    </Card>
  );
}
