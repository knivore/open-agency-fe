import { cn } from '@/lib/utils';
import { Button } from '../../library/shadcn/button';

export function SectionJumpChips({
  sections,
  onJump,
}: {
  sections: Array<{ id: string; label: string; count: number; targetPage: number }>;
  onJump: (sectionId: string, targetPage: number) => void;
}) {
  if (sections.length <= 1) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {sections.map((section) => (
        <Button
          key={section.id}
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onJump(section.id, section.targetPage)}
        >
          {section.label} ({section.count})
        </Button>
      ))}
    </div>
  );
}

export function CategoryPagination({
  categoryId,
  currentPage,
  totalPages,
  totalItems,
  onChange,
}: {
  categoryId: string;
  currentPage: number;
  totalPages: number;
  totalItems: number;
  onChange: (page: number) => void;
}) {
  if (totalPages <= 1) {
    return null;
  }

  return (
    <div className="mb-24 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white/90 px-4 py-3 pr-24 shadow-sm dark:border-white/10 dark:bg-slate-950/70 dark:shadow-none md:pr-28">
      <p className="text-sm text-neutral-500 dark:text-slate-300">
        {totalItems} integration{totalItems === 1 ? '' : 's'} across {totalPages} pages.
      </p>
      <p className="text-sm text-neutral-500 dark:text-slate-300">
        Page {currentPage} of {totalPages}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange(currentPage - 1)}
          disabled={currentPage <= 1}
        >
          Previous
        </Button>
        <Button
          type="button"
          data-testid={`category-next-page-${categoryId}`}
          variant="outline"
          size="sm"
          onClick={() => onChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export function CategorySummaryTile({
  label,
  value,
  tone = 'default',
}: {
  label: string;
  value: string | number;
  tone?: 'default' | 'primary' | 'success' | 'warning';
}) {
  const toneClassName = {
    default: 'border-neutral-200 bg-white/85 dark:border-white/10 dark:bg-white/4',
    primary: 'border-primary-200 bg-primary-50/80 dark:border-sky-400/25 dark:bg-sky-500/10',
    success:
      'border-emerald-200 bg-emerald-50/80 dark:border-emerald-400/25 dark:bg-emerald-500/10',
    warning: 'border-amber-200 bg-amber-50/85 dark:border-amber-300/25 dark:bg-amber-400/10',
  }[tone];

  return (
    <div className={cn('rounded-2xl border px-4 py-3 shadow-sm dark:shadow-none', toneClassName)}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500 dark:text-slate-400">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold text-neutral-950 dark:text-slate-50">{value}</p>
    </div>
  );
}
