import { X, FileOutput } from 'lucide-react';
import type { Conversation } from '@/types/conversations';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/library/shadcn/tooltip';
import { Button } from '@/components/library/shadcn/button';
import UploadedDocumentsList from '@/components/memory-app/UploadedDocumentsList';
import { Badge } from '@/components/library/shadcn/badge';
import type { GeneratedConversationFile } from './documents';
import { formatConversationTimestamp } from './conversationLabels';

export function ConversationDocumentsDrawer({
  conversation,
  generatedFiles,
  onClose,
}: {
  conversation: Conversation | null;
  generatedFiles: GeneratedConversationFile[];
  onClose: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-white dark:bg-[#08101d]">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-4 dark:border-white/10">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Conversation files
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-300">
            Uploaded and generated files for this chat.
          </p>
        </div>
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 w-9 shrink-0 p-0"
                onClick={onClose}
                aria-label="Close conversation files"
                title="Close conversation files"
              >
                <X className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Close conversation files</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-slate-50 p-4 dark:bg-[#07111f]">
        {conversation ? (
          <UploadedDocumentsList
            scope="conversation"
            conversationId={conversation.id}
            tagFilter={`conversation:${conversation.id}`}
            title="Uploaded"
            description="Files attached to this conversation."
            emptyMessage="No files have been attached to this conversation yet."
          />
        ) : (
          <section className="rounded-lg border border-slate-200 bg-white p-3 dark:border-white/10 dark:bg-[#0c1624]">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Uploaded</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">
              Start or open a conversation to see attached files.
            </p>
          </section>
        )}

        <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-cyan-500/15 dark:bg-[#0c1624]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Generated
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Files and outputs produced during this conversation.
              </p>
            </div>
            <Badge variant="outline">{generatedFiles.length}</Badge>
          </div>

          {generatedFiles.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-300">No generated files yet.</p>
          ) : (
            <div className="space-y-2">
              {generatedFiles.map((file) => (
                <div
                  key={file.id}
                  className="min-w-0 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-[#0f172a]"
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <FileOutput className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-cyan-300" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                        {file.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-300">
                        {file.type} · {formatConversationTimestamp(file.createdAt)}
                      </p>
                      {file.detail ? (
                        <p
                          className="mt-1 truncate font-mono text-xs text-slate-500 dark:text-slate-400"
                          title={file.detail}
                        >
                          {file.detail}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
