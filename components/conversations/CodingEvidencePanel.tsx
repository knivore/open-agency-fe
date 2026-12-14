'use client';

import { useState } from 'react';
import { Button } from '@/components/library/shadcn/button';
import type { ConversationMessage } from '@/types/conversations';

type View = 'terminal' | 'diff';

function readReceipt(message: ConversationMessage) {
  if (message.message_type !== 'tool_result' || message.content?.tool_id !== 'agency.command.run') return null;
  const result = message.content.result;
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null;
  const text = [result.stdout, result.stderr]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .join('\n');
  const output = text || (typeof result.error === 'string' ? result.error : 'No output');
  return {
    id: message.id,
    label: typeof result.command === 'string' ? result.command.split('\n')[0] : 'Terminal command',
    exit: typeof result.exit_code === 'number' ? `Exit ${result.exit_code}` : 'Status unavailable',
    output,
    cwd: typeof result.cwd === 'string' ? result.cwd : null,
    diff: /^diff --git /m.test(output),
    truncated: result.truncated === true,
  };
}

export default function CodingEvidencePanel({
  messages,
  compact = false,
}: {
  messages: ConversationMessage[];
  compact?: boolean;
}) {
  const [view, setView] = useState<View>('terminal');
  const receipts = messages.flatMap((message) => readReceipt(message) ?? []).reverse();
  const visible = view === 'diff' ? receipts.filter((receipt) => receipt.diff) : receipts;
  const worktree = messages.findLast((message) => message.metadata?.coding_worktree)?.metadata?.coding_worktree;
  const details = worktree && typeof worktree === 'object' && !Array.isArray(worktree) ? worktree : undefined;
  const branch = typeof details?.branch === 'string' ? details.branch : undefined;
  const cwd = typeof details?.path === 'string' ? details.path :
    receipts.find((receipt) => receipt.cwd?.replaceAll('\\', '/').includes('/coding-worktrees/'))?.cwd;

  return (
    <section aria-label="Run evidence" className={`flex flex-col bg-card ${compact ? 'max-h-64' : 'h-full'}`}>
      <header className="shrink-0 border-b border-border px-4 py-3">
        {!compact && <h2 className="mb-2 text-sm font-semibold">Run evidence</h2>}
        {cwd && (
          <details className="mb-2 rounded-md border border-border bg-background text-xs">
            <summary className="cursor-pointer break-all px-2 py-1.5 font-mono">{branch || 'Session worktree'}</summary>
            <p className="break-all px-2 pb-2 font-mono text-muted-foreground">{cwd}</p>
          </details>
        )}
        <div className="flex gap-2" role="group" aria-label="Evidence filter">
          {(['terminal', 'diff'] as const).map((option) => (
            <Button key={option} type="button" size="sm" aria-pressed={view === option}
              variant={view === option ? 'secondary' : 'ghost'} onClick={() => setView(option)}>
              {option === 'terminal' ? 'Terminal' : 'Diffs'}
            </Button>
          ))}
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {visible.length === 0 && (
          <p className="px-1 py-2 text-sm text-muted-foreground">
            {view === 'terminal' ? 'Approved commands and their results will appear here.' : 'No Git diff has been returned in this session.'}
          </p>
        )}
        {visible.map((receipt) => (
          <details key={receipt.id} className="rounded-md border border-border bg-background">
            <summary className="cursor-pointer px-3 py-2">
              <span className="ml-1 break-words font-mono text-xs">{receipt.label}</span>
              <span className="ml-2 whitespace-nowrap text-xs text-muted-foreground">{receipt.exit}</span>
            </summary>
            {receipt.truncated && <p className="px-3 text-xs text-muted-foreground">Output truncated in the receipt.</p>}
            <pre className="max-h-96 overflow-auto border-t border-border p-3 text-xs leading-5">
              {view === 'diff' ? receipt.output.split('\n').map((line, index) => (
                <span className={line.startsWith('+') ? 'text-emerald-700 dark:text-emerald-300' :
                  line.startsWith('-') ? 'text-rose-700 dark:text-rose-300' : undefined} key={index}>
                  {line}{'\n'}
                </span>
              )) : receipt.output}
            </pre>
          </details>
        ))}
      </div>
    </section>
  );
}
