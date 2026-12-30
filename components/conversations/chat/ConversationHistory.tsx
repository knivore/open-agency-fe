import { ChevronLeft } from 'lucide-react';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '@/components/library/shadcn/tooltip';
import { Button } from '@/components/library/shadcn/button';
import WorkspaceSearch from '@/components/app-shell/WorkspaceSearch';
import { Badge } from '@/components/library/shadcn/badge';
import type { ConversationState } from './useConversationState';
import type { ConversationNavigation } from './useConversationNavigation';
import type { ConversationQueries } from './useConversationQueries';
import { conversationDisplayTitle, formatConversationTimestamp } from './conversationLabels';

export function ConversationHistory({
  sessionState,
  navigation,
  queries,
}: {
  sessionState: ConversationState;
  navigation: ConversationNavigation;
  queries: ConversationQueries;
}) {
  const {
    companion,
    desktopHistoryOpen,
    setDesktopHistoryOpen,
    historySearch,
    setHistorySearch,
    conversation,
  } = sessionState;
  const { handleNewConversation, handleOpenConversation } = navigation;
  const { conversationsQuery, visibleConversationItems } = queries;
  return (
    <div
      className={`relative flex h-full min-h-0 flex-col border-border bg-card transition-opacity duration-300 ${
        companion || desktopHistoryOpen ? 'opacity-100' : 'md:opacity-0'
      }`}
    >
      {!companion && (
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className={`absolute top-1/2 right-0 z-10 hidden h-10 w-6 -translate-y-1/2 translate-x-1/2 items-center justify-center rounded-r-full border border-border bg-card text-muted-foreground shadow-sm transition-all duration-300 hover:text-foreground dark:shadow-none md:flex ${
                  desktopHistoryOpen
                    ? 'pointer-events-auto opacity-100'
                    : 'pointer-events-none opacity-0'
                }`}
                onClick={() => setDesktopHistoryOpen(false)}
                aria-label="Minimize history sidebar"
                title="Minimize history sidebar"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>Minimize history sidebar</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      <div className="border-b border-border px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">Conversation history</p>
            <p className="mt-1 text-xs text-muted-foreground">Recent threads and agent context</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="dark:border-border"
            aria-label="New conversation"
            onClick={handleNewConversation}
          >
            New Chat
          </Button>
        </div>
        <WorkspaceSearch
          label="Search conversation history"
          placeholder="Search conversations"
          value={historySearch}
          onChange={setHistorySearch}
          className="mt-3"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {conversationsQuery.isLoading ? (
          <p className="px-2 text-sm text-muted-foreground">Loading history...</p>
        ) : conversationsQuery.isError ? (
          <p className="px-2 text-sm text-red-600">Conversation history could not be loaded.</p>
        ) : visibleConversationItems.length === 0 ? (
          <p className="px-2 text-sm text-muted-foreground">
            {historySearch ? 'No conversations match this search.' : 'No saved conversations yet.'}
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {visibleConversationItems.map((item) => {
              const isActive = item.id === conversation?.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={conversationDisplayTitle(item)}
                  className={`w-full border-b border-border px-3 py-3 text-left transition last:border-b-0 ${
                    isActive
                      ? 'bg-accent font-semibold'
                      : 'bg-card hover:bg-muted dark:bg-transparent'
                  }`}
                  onClick={() => void handleOpenConversation(item.id)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="line-clamp-2 text-sm font-medium text-foreground">
                      {conversationDisplayTitle(item)}
                    </p>
                    {isActive ? (
                      <Badge variant="outline" className="dark:border-border">
                        Open
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {formatConversationTimestamp(item.updated_at)}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
