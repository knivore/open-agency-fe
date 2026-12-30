import { Eye } from 'lucide-react';
import { type MemoryRecord, memoryTypeLabel } from '@/types/memory';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { Badge } from '@/components/library/shadcn/badge';
import { Button } from '@/components/library/shadcn/button';
import { titleCase, formatDateTime } from './labels';

export function MaintenanceReviewCard({
  title,
  description,
  memories,
  emptyLabel,
  onOpenMemory,
}: {
  title: string;
  description: string;
  memories: MemoryRecord[];
  emptyLabel: string;
  onOpenMemory: (memoryId: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {memories.length === 0 ? (
          <p className="rounded-md border border-neutral-200 bg-neutral-50 px-3 py-4 text-sm text-neutral-500">
            {emptyLabel}
          </p>
        ) : (
          <div className="space-y-3">
            {memories.map((memory) => (
              <div key={memory.id} className="rounded-md border border-neutral-200 bg-white p-3">
                <div className="flex flex-wrap items-center gap-2">
                  {memory.memory_type ? (
                    <Badge variant="outline">{memoryTypeLabel(memory.memory_type)}</Badge>
                  ) : null}
                  {memory.status ? (
                    <Badge variant={memory.status === 'active' ? 'successful' : 'secondary'}>
                      {titleCase(memory.status)}
                    </Badge>
                  ) : null}
                  {memory.sensitive ? <Badge variant="destructive">Sensitive</Badge> : null}
                </div>
                <p className="mt-2 line-clamp-2 text-sm font-medium text-neutral-900">
                  {memory.summary || memory.content || memory.id}
                </p>
                <p className="mt-1 truncate text-xs text-neutral-500">{memory.id}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-xs text-neutral-500">
                    Updated {formatDateTime(memory.updated_at)}
                  </span>
                  <Button type="button" variant="outline" onClick={() => onOpenMemory(memory.id)}>
                    <Eye className="mr-2 h-4 w-4" />
                    Open
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
