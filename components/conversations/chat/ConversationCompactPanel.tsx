import { Sparkles, Copy, Archive, Clipboard } from 'lucide-react';
import type {
  Conversation,
  ConversationMessage,
  ConversationCompactResponse,
  ConversationCompactMode,
  ConversationCompactSourceRange,
} from '@/types/conversations';
import type { MemoryRecord } from '@/types/memory';
import { Button } from '@/components/library/shadcn/button';
import { NativeSelect } from '@/components/library/shadcn/select';
import { Input } from '@/components/library/shadcn/input';
import { Textarea } from '@/components/library/shadcn/textarea';
import { Badge } from '@/components/library/shadcn/badge';
import {
  type CompactFormState,
  compactTokenBudget,
  compactModeOptions,
  type CompactTokenBudgetPreset,
  compactTokenBudgetOptions,
  compactSourceRangeOptions,
  compactPackTitle,
  compactPackMode,
} from './compactContext';
import { formatTimestamp } from './conversationLabels';

export function ConversationCompactPanel({
  conversation,
  messages,
  compactPacks,
  compactPacksLoading,
  form,
  compactResult,
  compactError,
  compactWorking,
  onFormChange,
  onPreview,
  onSave,
  onCopyContent,
  onUseContentInNewChat,
  onCopyPack,
  onUsePackInNewChat,
  onCreateWorkflowFromPack,
  onRefreshPacks,
  onClose,
}: {
  conversation: Conversation | null;
  messages: ConversationMessage[];
  compactPacks: MemoryRecord[];
  compactPacksLoading: boolean;
  form: CompactFormState;
  compactResult: ConversationCompactResponse | null;
  compactError: string | null;
  compactWorking: boolean;
  onFormChange: (patch: Partial<CompactFormState>) => void;
  onPreview: () => void;
  onSave: () => void;
  onCopyContent: (content: string) => void;
  onUseContentInNewChat: (content: string) => void;
  onCopyPack: (pack: MemoryRecord) => void;
  onUsePackInNewChat: (pack: MemoryRecord) => void;
  onCreateWorkflowFromPack: (pack: MemoryRecord) => void;
  onRefreshPacks: () => void;
  onClose: () => void;
}) {
  const selectedRangeNeedsMessages = form.sourceRange === 'selected';
  const selectedRangeReady =
    !selectedRangeNeedsMessages || (form.sourceMessageStartId && form.sourceMessageEndId);
  const canRun = Boolean(conversation?.id && messages.length > 0 && selectedRangeReady);
  const tokenBudget = compactTokenBudget(form);

  return (
    <section className="border-t border-slate-200 bg-slate-50 px-4 py-4 dark:border-white/10 dark:bg-[#07111f]">
      <div className="mx-auto grid max-w-6xl gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-cyan-500/15 dark:bg-[#08101d] dark:shadow-[0_18px_40px_rgba(2,8,23,0.42)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary-600 dark:text-cyan-300" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Compact conversation
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
                Create a reusable context pack from the active conversation.
              </p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <label className="space-y-1 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200">Mode</span>
              <NativeSelect
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                value={form.mode}
                onChange={(event) =>
                  onFormChange({ mode: event.target.value as ConversationCompactMode })
                }
              >
                {compactModeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
            </label>

            <label className="space-y-1 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200">Token budget</span>
              <NativeSelect
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                value={form.tokenBudgetPreset}
                onChange={(event) =>
                  onFormChange({
                    tokenBudgetPreset: event.target.value as CompactTokenBudgetPreset,
                  })
                }
              >
                {compactTokenBudgetOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                    {option.value === 'custom' ? '' : ` (${option.tokens})`}
                  </option>
                ))}
              </NativeSelect>
            </label>

            {form.tokenBudgetPreset === 'custom' ? (
              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Custom tokens
                </span>
                <Input
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                  inputMode="numeric"
                  value={form.customTokenBudget}
                  onChange={(event) => onFormChange({ customTokenBudget: event.target.value })}
                />
              </label>
            ) : (
              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-cyan-500/15 dark:bg-[#0d1a2a]">
                <span className="block font-medium text-slate-700 dark:text-slate-100">
                  Resolved budget
                </span>
                <span className="text-slate-500 dark:text-cyan-200">{tokenBudget} tokens</span>
              </div>
            )}

            <label className="space-y-1 text-sm">
              <span className="font-medium text-slate-700 dark:text-slate-200">Source range</span>
              <NativeSelect
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                value={form.sourceRange}
                onChange={(event) =>
                  onFormChange({
                    sourceRange: event.target.value as ConversationCompactSourceRange,
                  })
                }
              >
                {compactSourceRangeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </NativeSelect>
            </label>

            {form.sourceRange === 'selected' ? (
              <>
                <label className="space-y-1 text-sm">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    Start message
                  </span>
                  <NativeSelect
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                    value={form.sourceMessageStartId}
                    onChange={(event) => onFormChange({ sourceMessageStartId: event.target.value })}
                  >
                    <option value="">Select start</option>
                    {messages.map((message) => (
                      <option key={message.id} value={message.id}>
                        {message.role} · {formatTimestamp(message.created_at)}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label className="space-y-1 text-sm">
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    End message
                  </span>
                  <NativeSelect
                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                    value={form.sourceMessageEndId}
                    onChange={(event) => onFormChange({ sourceMessageEndId: event.target.value })}
                  >
                    <option value="">Select end</option>
                    {messages.map((message) => (
                      <option key={message.id} value={message.id}>
                        {message.role} · {formatTimestamp(message.created_at)}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              </>
            ) : null}

            {form.sourceRange === 'older_than_recent' ? (
              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Recent raw turns
                </span>
                <Input
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                  inputMode="numeric"
                  value={form.recentMessageLimit}
                  onChange={(event) => onFormChange({ recentMessageLimit: event.target.value })}
                />
              </label>
            ) : null}
          </div>

          {form.mode === 'custom' ? (
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-200">Keep</span>
                <Textarea
                  className="min-h-24 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                  value={form.customKeep}
                  onChange={(event) => onFormChange({ customKeep: event.target.value })}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span className="font-medium text-slate-700 dark:text-slate-200">Drop</span>
                <Textarea
                  className="min-h-24 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100"
                  value={form.customDrop}
                  onChange={(event) => onFormChange({ customDrop: event.target.value })}
                />
              </label>
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <Input
                type="checkbox"
                checked={form.persist}
                onChange={(event) => onFormChange({ persist: event.target.checked })}
              />
              Save to memory
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <Input
                type="checkbox"
                checked={form.confirmed}
                onChange={(event) => onFormChange({ confirmed: event.target.checked })}
              />
              Confirm sensitive save
            </label>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canRun || compactWorking}
                onClick={onPreview}
              >
                Preview
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!canRun || !form.persist || compactWorking}
                onClick={onSave}
              >
                {compactWorking ? 'Compacting...' : 'Save pack'}
              </Button>
            </div>
          </div>

          {compactError ? (
            <p className="mt-3 text-sm text-red-600 dark:text-red-300">{compactError}</p>
          ) : null}

          {compactResult ? (
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-cyan-500/15 dark:bg-[#0b1523]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{compactResult.status}</Badge>
                  <Badge variant="secondary">{compactResult.mode}</Badge>
                  <span className="text-xs text-slate-500 dark:text-slate-300">
                    {compactResult.estimated_compact_tokens} compact tokens
                  </span>
                  {compactResult.sensitive ? <Badge variant="destructive">Sensitive</Badge> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onCopyContent(compactResult.content)}
                  >
                    <Copy className="mr-2 h-4 w-4" />
                    Copy
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onUseContentInNewChat(compactResult.content)}
                  >
                    Use in new chat
                  </Button>
                </div>
              </div>
              {compactResult.progress ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-300">
                  {compactResult.progress.completed_steps} steps completed ·{' '}
                  {compactResult.progress.failed_steps} failed
                </p>
              ) : null}
              <pre className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap rounded-md bg-white p-3 text-sm leading-6 text-slate-800 dark:border dark:border-white/10 dark:bg-[#0f172a] dark:text-slate-100">
                {compactResult.content}
              </pre>
            </div>
          ) : null}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm dark:border-cyan-500/15 dark:bg-[#0c1624] dark:shadow-[0_18px_40px_rgba(2,8,23,0.42)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Archive className="h-4 w-4 text-slate-500 dark:text-cyan-300" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Compact packs
              </h3>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={onRefreshPacks}>
              Refresh
            </Button>
          </div>
          <div className="mt-3 space-y-3">
            {!conversation ? (
              <p className="text-sm text-slate-500 dark:text-slate-300">
                Open or create a conversation first.
              </p>
            ) : compactPacksLoading ? (
              <p className="text-sm text-slate-500 dark:text-slate-300">Loading compact packs...</p>
            ) : compactPacks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-300">
                No compact packs saved yet.
              </p>
            ) : (
              compactPacks.map((pack) => (
                <div
                  key={pack.id}
                  className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-white/10 dark:bg-[#0f172a]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="line-clamp-2 text-sm font-medium text-slate-900 dark:text-slate-100">
                        {compactPackTitle(pack)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
                        {compactPackMode(pack)} · {pack.status ?? 'active'}
                      </p>
                    </div>
                    {pack.sensitive ? <Badge variant="destructive">Sensitive</Badge> : null}
                  </div>
                  <p className="mt-2 line-clamp-3 text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {pack.content}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onCopyPack(pack)}
                    >
                      <Clipboard className="mr-2 h-4 w-4" />
                      Copy
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onUsePackInNewChat(pack)}
                    >
                      Use in new chat
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={compactWorking}
                      onClick={() => onCreateWorkflowFromPack(pack)}
                    >
                      Create workflow
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
