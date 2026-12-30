import type { ApprovalRequest } from '@/types/conversations';
import { Badge } from '@/components/library/shadcn/badge';
import { approvalSourceContext } from './approvalDetails';

export function ApprovalSourceBadge({ approval }: { approval: ApprovalRequest }) {
  const source = approvalSourceContext(approval);
  if (!source) {
    return null;
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
      <Badge variant="outline" className="border-border bg-accent text-primary">
        Source: {source.label}
      </Badge>
      {source.providers.map((provider) => (
        <Badge
          key={provider}
          variant="outline"
          className="border-slate-200 bg-white text-slate-600"
        >
          {provider}
        </Badge>
      ))}
      {source.detail ? <span className="truncate">{source.detail}</span> : null}
    </div>
  );
}
