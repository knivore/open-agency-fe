import { formatValue } from './payload';

export function DataBlock({ title, value }: { title: string; value: unknown }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-200">
        {title}
      </p>
      <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap wrap-break-word text-xs text-slate-700 dark:text-slate-50">
        {formatValue(value)}
      </pre>
    </div>
  );
}

export function DetailDataBlock({ title, value }: { title: string; value: unknown }) {
  if (value == null) {
    return null;
  }

  return (
    <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-white/5">
      <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-200">
        {title}
      </summary>
      <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap wrap-break-word text-xs text-slate-700 dark:text-slate-50">
        {formatValue(value)}
      </pre>
    </details>
  );
}
