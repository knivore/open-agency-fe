import React, {ButtonHTMLAttributes, ComponentProps} from 'react';
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';
import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {formatAssistantMarkdownText} from '@/components/conversations/AssistantMarkdown';
import ConversationWorkspace from '@/components/conversations/ConversationWorkspace';
import {ApiError} from '@/lib/api/errors';
import {queryKeys} from '@/lib/react-query/queryKeys';

function speechFile() {
  return new Response(new Uint8Array(1), {headers: {'content-type': 'audio/wav'}});
}

const {
  conversationsApi,
  agentsApi,
  documentsApi,
  logsApi,
  memoriesApi,
  personasApi,
  goalsApi,
  runsApi,
  runtimeAdaptersApi,
  workflowsApi,
  pushMock,
} = vi.hoisted(() => ({
  conversationsApi: {
    listConversations: vi.fn(),
    getMainAgent: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    updateConversation: vi.fn(),
    listMessages: vi.fn(),
    compactConversation: vi.fn(),
    listCompactPacks: vi.fn(),
    getContextUsage: vi.fn(),
    listApprovalRequests: vi.fn(),
    postMessage: vi.fn(),
    postAudioMessage: vi.fn(),
    getMessageSpeech: vi.fn(),
    previewLiveSpeech: vi.fn(),
    prepareLiveVoice: vi.fn().mockResolvedValue(undefined),
    stopTurn: vi.fn(),
    approveApprovalRequest: vi.fn(),
    rejectApprovalRequest: vi.fn(),
    getStreamUrl: vi.fn(),
    parseStreamEvent: vi.fn((data: string) => JSON.parse(data)),
  },
  agentsApi: {
    getAgentCatalogItem: vi.fn(),
  },
  documentsApi: {
    ingestDocument: vi.fn(),
  },
  logsApi: {
    getRunTimeline: vi.fn(),
  },
  memoriesApi: {
    listMemories: vi.fn(),
    deleteDocumentMemories: vi.fn(),
  },
  personasApi: {
    listPersonas: vi.fn(),
  },
  goalsApi: {
    getOperatorView: vi.fn(),
    updateGoal: vi.fn(),
    pauseGoal: vi.fn(),
    resumeGoal: vi.fn(),
    cancelGoal: vi.fn(),
  },
  runsApi: {
    listActiveRuns: vi.fn(async () => []),
    executeWorkflow: vi.fn(),
  },
  runtimeAdaptersApi: {
    listRuntimeAdapters: vi.fn(),
  },
  workflowsApi: {
    createWorkflow: vi.fn(),
    getWorkflow: vi.fn(),
    listWorkflows: vi.fn(),
  },
  pushMock: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: pushMock,
  }),
}));

vi.mock('next-auth/react', () => ({
  useSession: () => ({
    data: {
      user: {
        id: 'dev-user',
        email: 'dev@example.com',
        name: 'Dev User',
      },
    },
  }),
}));

vi.mock('@/lib/api/backend/conversations', () => ({
  conversationsApi,
}));

vi.mock('@/lib/api/backend/agents', () => ({
  agentsApi,
}));

vi.mock('@/lib/api/backend/documents', () => ({
  documentsApi,
}));

vi.mock('@/lib/api/backend/logs', () => ({
  logsApi,
}));

vi.mock('@/lib/api/backend/memory', () => ({
  memoriesApi,
}));

vi.mock('@/lib/api/backend/personas', () => ({
  personasApi,
}));

vi.mock('@/lib/api/backend/goals', () => ({
  goalsApi,
}));

vi.mock('@/lib/api/backend/runs', () => ({
  runsApi,
}));

vi.mock('@/lib/api/backend/runtimeAdapters', () => ({
  runtimeAdaptersApi,
}));

vi.mock('@/lib/api/backend/workflows', () => ({
  workflowsApi,
}));

vi.mock('@/components/conversations/TextMessage', () => ({
  default: ({content}: { content: string }) => <div>{content}</div>,
}));

vi.mock('@/components/library/shadcn/button', async () => {
  const ReactModule = await import('react');
  const Button = ReactModule.forwardRef<
    HTMLButtonElement,
    ButtonHTMLAttributes<HTMLButtonElement> & {
    asChild?: boolean;
    variant?: string;
    size?: string;
  }
  >(({children, asChild, variant, size, ...props}, ref) => {
    void asChild;
    void variant;
    void size;
    return (
      <button ref={ref} type="button" {...props}>
        {children}
      </button>
    );
  });
  Button.displayName = 'MockButton';

  return {Button, buttonVariants: () => ''};
});

vi.mock('@/components/library/shadcn/tooltip', () => ({
  TooltipProvider: ({children}: { children: React.ReactNode }) => <>{children}</>,
  Tooltip: ({children}: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({children}: { children: React.ReactNode }) => <>{children}</>,
  TooltipContent: ({children}: { children: React.ReactNode }) => <>{children}</>,
}));

type MockMessageEvent = { data: string };
type MockEventHandler = (event: MockMessageEvent) => void;

class MockEventSource {
  static instances: MockEventSource[] = [];

  readonly url: string;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MockMessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closed = false;
  private listeners = new Map<string, MockEventHandler[]>();

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, handler: MockEventHandler) {
    const handlers = this.listeners.get(type) || [];
    handlers.push(handler);
    this.listeners.set(type, handlers);
  }

  close() {
    this.closed = true;
  }

  emit(type: string, payload: unknown) {
    const event = {data: JSON.stringify(payload)};
    if (type === 'message') {
      this.onmessage?.(event);
    }
    for (const handler of this.listeners.get(type) || []) {
      handler(event);
    }
  }

  open() {
    this.onopen?.(new Event('open'));
  }

  fail() {
    this.onerror?.(new Event('error'));
  }
}

function renderConversationWorkspace(props: ComponentProps<typeof ConversationWorkspace> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
      mutations: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ConversationWorkspace {...props} />
    </QueryClientProvider>
  );
}

describe('ConversationWorkspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    MockEventSource.instances = [];
    window.localStorage.clear();
    window.localStorage.setItem('agency.active_conversation_id', 'conversation-1');
    vi.stubGlobal('EventSource', MockEventSource);

    conversationsApi.getMainAgent.mockResolvedValue({
      id: 'main-profile-1',
      name: 'Main',
      description: 'Main Agent',
      agent_id: 'agent-main-1',
      default_workflow_id: 'workflow-main-1',
    });
    agentsApi.getAgentCatalogItem.mockResolvedValue({
      id: 'agent-main-1',
      name: 'Open Agency Assistant',
      description: 'Default assistant',
      config: {
        toolIds: [],
        handoffAgentIds: [],
      },
    });
    conversationsApi.getConversation.mockResolvedValue({
      id: 'conversation-1',
      title: 'Reconnect Test',
      status: 'open',
      channel_type: 'web',
      created_at: '2026-05-06T00:00:00.000Z',
      updated_at: '2026-05-06T00:00:00.000Z',
    });
    conversationsApi.updateConversation.mockResolvedValue({
      id: 'conversation-1',
      title: 'Reconnect Test',
      status: 'open',
      channel_type: 'discord',
      channel_thread_id: 'discord-channel-1',
      channel_user_id: 'discord-user-1',
      channel_display_name: 'Discord Operator',
      metadata: {guild_id: 'guild-1'},
      created_at: '2026-05-06T00:00:00.000Z',
      updated_at: '2026-05-06T00:01:00.000Z',
    });
    conversationsApi.listConversations.mockResolvedValue({
      items: [
        {
          id: 'conversation-2',
          title: 'Earlier Conversation',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-05T00:00:00.000Z',
          updated_at: '2026-05-05T00:30:00.000Z',
        },
        {
          id: 'conversation-1',
          title: 'Reconnect Test',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:00:00.000Z',
        },
      ],
    });
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-1',
          conversation_id: 'conversation-1',
          role: 'user',
          message_type: 'user_text',
          plain_text: 'Initial user message',
          content: {text: 'Initial user message'},
          created_at: '2026-05-06T00:00:00.000Z',
        },
        {
          id: 'message-2',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'Initial assistant reply',
          content: {text: 'Initial assistant reply'},
          created_at: '2026-05-06T00:00:01.000Z',
        },
      ],
    });
    conversationsApi.listCompactPacks.mockResolvedValue({items: []});
    conversationsApi.getContextUsage.mockResolvedValue(null);
    personasApi.listPersonas.mockResolvedValue({items: []});
    goalsApi.getOperatorView.mockResolvedValue({items: []});
    conversationsApi.compactConversation.mockResolvedValue({
      status: 'preview',
      memory_id: null,
      mode: 'handoff',
      format: 'markdown',
      scope: 'conversation',
      source_range: 'full',
      content: 'Compact preview content',
      summary: 'Compact preview',
      structured: {},
      source_message_count: 2,
      estimated_source_tokens: 120,
      estimated_compact_tokens: 80,
      sensitive: false,
      warnings: [],
      progress: {
        completed_steps: 6,
        failed_steps: 0,
        events: [],
      },
    });
    conversationsApi.listApprovalRequests.mockResolvedValue({items: []});
    documentsApi.ingestDocument.mockResolvedValue({
      filename: 'brief.pdf',
      chunks_created: 2,
      document_id: 'document-1',
      upload_mode: 'vector',
      context_attachment_id: null,
    });
    memoriesApi.listMemories.mockResolvedValue({items: []});
    conversationsApi.approveApprovalRequest.mockResolvedValue({
      approval_request: {
        id: 'approval-1',
        approval_type: 'workflow_create',
        status: 'approved',
        target_type: 'workflow',
        target_id: 'workflow-1',
        requested_by_agent_id: 'agent-main-1',
        conversation_id: 'conversation-1',
        origin_message_id: 'message-approval',
        summary: 'Approved',
        proposed_payload: {},
        created_at: '2026-05-06T00:00:00.000Z',
        updated_at: '2026-05-06T00:00:02.000Z',
      },
    });
    conversationsApi.rejectApprovalRequest.mockResolvedValue({
      approval_request: {
        id: 'approval-1',
        approval_type: 'workflow_create',
        status: 'rejected',
        target_type: 'workflow',
        target_id: 'workflow-1',
        requested_by_agent_id: 'agent-main-1',
        conversation_id: 'conversation-1',
        origin_message_id: 'message-approval',
        summary: 'Rejected',
        proposed_payload: {},
        created_at: '2026-05-06T00:00:00.000Z',
        updated_at: '2026-05-06T00:00:02.000Z',
      },
    });
    conversationsApi.getStreamUrl.mockImplementation((conversationId: string, after?: string) =>
      after
        ? `/conversations/${conversationId}/stream?after=${after}`
        : `/conversations/${conversationId}/stream`
    );
    runtimeAdaptersApi.listRuntimeAdapters.mockResolvedValue({
      items: [
        {
          id: 'native',
          name: 'Native Runtime',
          adapter_type: 'native',
        },
        {
          id: 'crewai',
          name: 'CrewAI',
          adapter_type: 'framework',
        },
      ],
    });
    workflowsApi.getWorkflow.mockResolvedValue({
      id: 'workflow-1',
      name: 'Workflow One',
      default_runtime_adapter_id: 'crewai',
      allowed_runtime_adapter_ids: ['native', 'crewai'],
    });
    workflowsApi.listWorkflows.mockResolvedValue({items: []});
    workflowsApi.createWorkflow.mockResolvedValue({
      id: 'workflow-from-pack',
      name: 'Workflow from compact pack',
    });
    logsApi.getRunTimeline.mockResolvedValue({
      execution: {
        id: 'run-1',
        status: 'completed',
      },
      execution_duration_ms: 1200,
      events: [],
    });
    runsApi.executeWorkflow.mockResolvedValue({
      id: 'run-1',
      status: 'created',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reconnects the stream and backfills missed messages after an error', async () => {
    renderConversationWorkspace();

    await waitFor(() => {
      expect(conversationsApi.getConversation).toHaveBeenCalledWith('conversation-1');
    });
    await waitFor(() => {
      expect(screen.getByRole('heading', {name: 'Main Chat'})).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText('Chat with Main.')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText('Main Agent')).toBeInTheDocument();
    });
    expect(screen.queryByText('Runs as Open Agency Assistant')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Initial assistant reply')).toBeInTheDocument();
    });
    expect(screen.getByText('Conversation files')).toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Files'})).toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Record voice message'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button', {name: 'Start live voice'})).not.toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'Attach document or audio'})).toBeInTheDocument();
    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });

    vi.useFakeTimers();

    act(() => {
      MockEventSource.instances[0].fail();
    });

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });

    expect(MockEventSource.instances).toHaveLength(2);
    expect(conversationsApi.getStreamUrl).toHaveBeenLastCalledWith('conversation-1', 'message-2', undefined);

    await act(async () => {
      MockEventSource.instances[1].open();
      await Promise.resolve();
    });
    expect(conversationsApi.listApprovalRequests).toHaveBeenCalledTimes(2);

    act(() => {
      MockEventSource.instances[1].emit('message.created', {
        id: 'event-1',
        conversation_id: 'conversation-1',
        event_type: 'message.created',
        occurred_at: '2026-05-06T00:00:02.000Z',
        message: {
          id: 'message-3',
          conversation_id: 'conversation-1',
          role: 'user',
          message_type: 'user_text',
          plain_text: 'Post-restart reconnect smoke test.',
          content: {text: 'Post-restart reconnect smoke test.'},
          created_at: '2026-05-06T00:00:02.000Z',
        },
      });
      MockEventSource.instances[1].emit('message.created', {
        id: 'event-2',
        conversation_id: 'conversation-1',
        event_type: 'message.created',
        occurred_at: '2026-05-06T00:00:03.000Z',
        message: {
          id: 'message-4',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'I received your message: Post-restart reconnect smoke test.',
          content: {text: 'I received your message: Post-restart reconnect smoke test.'},
          created_at: '2026-05-06T00:00:03.000Z',
        },
      });
    });

    expect(screen.getByText('Post-restart reconnect smoke test.')).toBeInTheDocument();
    expect(
      screen.getByText('I received your message: Post-restart reconnect smoke test.')
    ).toBeInTheDocument();
  }, 10000);

  it('backs off repeated stream reconnect failures', async () => {
    renderConversationWorkspace();

    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });

    vi.useFakeTimers();

    act(() => {
      MockEventSource.instances[0].fail();
    });
    await act(async () => {
      vi.advanceTimersByTime(999);
      await Promise.resolve();
    });
    expect(MockEventSource.instances).toHaveLength(1);

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(MockEventSource.instances).toHaveLength(2);

    act(() => {
      MockEventSource.instances[1].fail();
    });
    await act(async () => {
      vi.advanceTimersByTime(1999);
      await Promise.resolve();
    });
    expect(MockEventSource.instances).toHaveLength(2);

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(MockEventSource.instances).toHaveLength(3);

    act(() => {
      MockEventSource.instances[2].fail();
    });
    await act(async () => {
      vi.advanceTimersByTime(4999);
      await Promise.resolve();
    });
    expect(MockEventSource.instances).toHaveLength(3);

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
    });
    expect(MockEventSource.instances).toHaveLength(4);
  });

  it('backfills an async assistant response after two seconds when streaming is unavailable', async () => {
    const userMessage = {
      id: 'message-backfill-user',
      conversation_id: 'conversation-1',
      role: 'user' as const,
      message_type: 'user_text' as const,
      plain_text: 'Hi',
      content: {text: 'Hi'},
      created_at: '2026-05-06T00:00:02.000Z',
    };
    const assistantMessage = {
      id: 'message-backfill-assistant',
      conversation_id: 'conversation-1',
      role: 'assistant' as const,
      message_type: 'assistant_text' as const,
      plain_text: 'Hello!',
      content: {text: 'Hello!'},
      created_at: '2026-05-06T00:00:03.000Z',
    };

    conversationsApi.postMessage.mockResolvedValue({
      message: userMessage,
      stream_url: '/conversations/conversation-1/stream?after=message-backfill-user',
    });
    conversationsApi.listMessages
      .mockResolvedValueOnce({
        items: [
          {
            id: 'message-1',
            conversation_id: 'conversation-1',
            role: 'user',
            message_type: 'user_text',
            plain_text: 'Initial user message',
            content: {text: 'Initial user message'},
            created_at: '2026-05-06T00:00:00.000Z',
          },
          {
            id: 'message-2',
            conversation_id: 'conversation-1',
            role: 'assistant',
            message_type: 'assistant_text',
            plain_text: 'Initial assistant reply',
            content: {text: 'Initial assistant reply'},
            created_at: '2026-05-06T00:00:01.000Z',
          },
        ],
      })
      .mockResolvedValue({
        items: [userMessage, assistantMessage],
      });

    renderConversationWorkspace();

    await waitFor(() => {
      expect(screen.getByText('Initial assistant reply')).toBeInTheDocument();
    });

    vi.useFakeTimers();

    await act(async () => {
      fireEvent.change(screen.getByLabelText('Message Main'), {
        target: {value: 'Hi'},
      });
      fireEvent.click(screen.getByRole('button', {name: /Send/i}));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText('Waiting for Main')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1999);
      await Promise.resolve();
    });
    expect(screen.queryByText('Hello!')).not.toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText('Hello!')).toBeInTheDocument();
    expect(screen.queryByText('Waiting for Main')).not.toBeInTheDocument();
  });

  it('renders a submitted user message before the async request resolves', async () => {
    let resolvePostMessage: ((value: unknown) => void) | undefined;
    conversationsApi.postMessage.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePostMessage = resolve;
        })
    );

    renderConversationWorkspace();

    await waitFor(() => {
      expect(screen.getByText('Initial assistant reply')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Message Main'), {
      target: {value: 'Show this immediately.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    expect(await screen.findByText('Show this immediately.')).toBeInTheDocument();
    expect(conversationsApi.postMessage).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePostMessage?.({
        message: {
          id: 'message-immediate-user',
          conversation_id: 'conversation-1',
          role: 'user',
          message_type: 'user_text',
          plain_text: 'Show this immediately.',
          content: {text: 'Show this immediately.'},
          created_at: '2026-05-06T00:00:02.000Z',
        },
      });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getAllByText('Show this immediately.')).toHaveLength(1);
  });

  it('updates the pending-turn elapsed time every second', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    vi.setSystemTime(new Date('2026-05-06T00:00:10.000Z'));

    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-timer-user',
        conversation_id: 'conversation-1',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Keep working.',
        content: {text: 'Keep working.'},
        created_at: '2026-05-06T00:00:02.000Z',
      },
      stream_url: '/conversations/conversation-1/stream?after=message-timer-user',
    });

    renderConversationWorkspace();

    await waitFor(() => {
      expect(screen.getByText('Initial assistant reply')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Message Main'), {
      target: {value: 'Keep working.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(screen.getByText('0s')).toBeInTheDocument();
    });

    await act(async () => {
      vi.setSystemTime(new Date('2026-05-06T00:00:11.000Z'));
      vi.advanceTimersByTime(1000);
      await Promise.resolve();
    });

    expect(screen.getByText('1s')).toBeInTheDocument();
  });

  it('saves a conversation channel delivery target', async () => {
    conversationsApi.listMessages.mockResolvedValueOnce({
      items: [
        {
          id: 'message-1',
          conversation_id: 'conversation-1',
          role: 'user',
          message_type: 'user_text',
          plain_text: 'Send this workflow result to Discord.',
          content: {text: 'Send this workflow result to Discord.'},
          created_at: '2026-05-06T00:00:00.000Z',
        },
        {
          id: 'message-channel-target-prompt',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'I need the Discord channel target before I update the integration.',
          content: {text: 'I need the Discord channel target before I update the integration.'},
          metadata: {channel_target_prompt: true},
          created_at: '2026-05-06T00:00:01.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    const dialog = await screen.findByRole('dialog', {name: 'Channel Target'});
    const scoped = within(dialog);

    expect(scoped.getByRole('button', {name: 'Discord'})).toBeInTheDocument();
    expect(scoped.queryByRole('button', {name: 'Telegram'})).not.toBeInTheDocument();
    expect(scoped.queryByRole('button', {name: 'WhatsApp'})).not.toBeInTheDocument();
    fireEvent.change(scoped.getByLabelText('Discord channel ID'), {
      target: {value: 'discord-channel-1'},
    });
    fireEvent.change(scoped.getByLabelText('Discord user ID'), {
      target: {value: 'discord-user-1'},
    });
    fireEvent.change(scoped.getByLabelText('Guild ID'), {target: {value: 'guild-1'}});
    fireEvent.change(scoped.getByLabelText('Display name'), {
      target: {value: 'Discord Operator'},
    });
    fireEvent.click(scoped.getByRole('button', {name: 'Save target'}));

    await waitFor(() => {
      expect(conversationsApi.updateConversation).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({
          channel_type: 'discord',
          channel_thread_id: 'discord-channel-1',
          channel_user_id: 'discord-user-1',
          channel_display_name: 'Discord Operator',
          metadata: expect.objectContaining({guild_id: 'guild-1'}),
        })
      );
    });
    await waitFor(() => {
      expect(screen.queryByText('Channel Target')).not.toBeInTheDocument();
    });
  });

  it('does not prompt for a channel target when the requested provider is already configured', async () => {
    conversationsApi.getConversation.mockResolvedValueOnce({
      id: 'conversation-1',
      title: 'Reconnect Test',
      status: 'open',
      channel_type: 'discord',
      channel_thread_id: 'discord-channel-1',
      channel_user_id: null,
      channel_display_name: 'Discord Support',
      metadata: {},
      created_at: '2026-05-06T00:00:00.000Z',
      updated_at: '2026-05-06T00:00:00.000Z',
    });
    conversationsApi.listMessages.mockResolvedValueOnce({
      items: [
        {
          id: 'message-1',
          conversation_id: 'conversation-1',
          role: 'user',
          message_type: 'user_text',
          plain_text: 'Send this workflow result to Discord.',
          content: {text: 'Send this workflow result to Discord.'},
          created_at: '2026-05-06T00:00:00.000Z',
        },
        {
          id: 'message-channel-target-prompt',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'I need the Discord channel target before I update the integration.',
          content: {text: 'I need the Discord channel target before I update the integration.'},
          metadata: {channel_target_prompt: true},
          created_at: '2026-05-06T00:00:01.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    expect(
      await screen.findByText('I need the Discord channel target before I update the integration.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog', {name: 'Channel Target'})).not.toBeInTheDocument();
  });

  it('keeps the channel target editor hidden until the agent asks for delivery setup', async () => {
    renderConversationWorkspace();

    expect(await screen.findByText('Initial assistant reply')).toBeInTheDocument();
    expect(screen.queryByText('Channel Target')).not.toBeInTheDocument();
  });

  it('opens the channel target modal immediately from streamed activity', async () => {
    renderConversationWorkspace();

    expect(await screen.findByText('Initial assistant reply')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', {name: 'Channel Target'})).not.toBeInTheDocument();
    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });

    act(() => {
      MockEventSource.instances[0].emit('assistant.summary', {
        id: 'activity-channel-target',
        conversation_id: 'conversation-1',
        turn_id: 'turn-channel-target',
        event_type: 'assistant.summary',
        occurred_at: '2026-05-06T00:00:03.000Z',
        title: 'Discord channel target required',
        detail: 'I need the Discord channel target before I update the integration.',
        metadata: {
          channel_target: {provider: 'discord', required: true},
        },
      });
    });

    const dialog = await screen.findByRole('dialog', {name: 'Channel Target'});
    const scoped = within(dialog);
    expect(scoped.getByRole('button', {name: 'Discord'})).toBeInTheDocument();
    expect(scoped.queryByRole('button', {name: 'Telegram'})).not.toBeInTheDocument();
    expect(scoped.queryByRole('button', {name: 'WhatsApp'})).not.toBeInTheDocument();
  });

  it('expands long chat replies without a nested vertical scrollbar', async () => {
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-1',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text:
            'This is a very long assistant reply. '.repeat(40) +
            'It should expand inside the conversation without a nested scrollbar.',
          content: {
            text:
              'This is a very long assistant reply. '.repeat(40) +
              'It should expand inside the conversation without a nested scrollbar.',
          },
          created_at: '2026-05-06T00:00:01.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    const body = await waitFor(() =>
      screen
        .getAllByTestId('message-body')
        .find(
          (element) =>
            element.textContent?.includes('This is a very long assistant reply.') &&
            element.textContent?.includes(
              'expand inside the conversation without a nested scrollbar.'
            )
        )
    );
    expect(body).not.toBeNull();
    expect(body).not.toHaveClass('max-h-80', 'overflow-y-auto', 'overscroll-contain');
  });

  it('preserves assistant whitespace formatting in the transcript', async () => {
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-1',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'First line\n\n  Second line\n\tThird line',
          content: {
            text: 'First line\n\n  Second line\n\tThird line',
          },
          created_at: '2026-05-06T00:00:01.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    const body = await screen.findByTestId('message-body');
    expect(body).toHaveClass('whitespace-pre-wrap');
    expect(body).toHaveStyle({tabSize: '8'});
    expect(formatAssistantMarkdownText('First\tline\n\n\nSecond')).toBe(
      'First\u00A0\u00A0\u00A0\u00A0line\n\nSecond'
    );
    expect(formatAssistantMarkdownText('First\\tline\n\n\nSecond')).toBe(
      'First\u00A0\u00A0\u00A0\u00A0line\n\nSecond'
    );
    expect(body.textContent).toContain('\u00A0');
    expect(body.textContent).toContain('First line');
    expect(body.textContent).toContain('Second line');
    expect(body.textContent).toContain('Third line');
  });

  it('shows the channel target modal in a workflow-scoped popup chat', async () => {
    conversationsApi.listConversations.mockResolvedValue({
      items: [
        {
          id: 'conversation-1',
          title: 'Workflow One chat',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:00:00.000Z',
          metadata: {
            workflow_id: 'workflow-1',
            page_context: {
              surface: 'workflow.detail',
              title: 'Workflow One',
              entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
              selection: {workflowId: 'workflow-1'},
            },
          },
        },
      ],
    });
    conversationsApi.getConversation.mockResolvedValue({
      id: 'conversation-1',
      title: 'Workflow One chat',
      status: 'open',
      channel_type: 'web',
      created_at: '2026-05-06T00:00:00.000Z',
      updated_at: '2026-05-06T00:00:00.000Z',
      metadata: {
        workflow_id: 'workflow-1',
        page_context: {
          surface: 'workflow.detail',
          title: 'Workflow One',
          entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
          selection: {workflowId: 'workflow-1'},
        },
      },
    });
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-1',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'I need the Discord channel target before I update the integration.',
          content: {text: 'I need the Discord channel target before I update the integration.'},
          metadata: {channel_target_prompt: true},
          created_at: '2026-05-06T00:00:01.000Z',
        },
      ],
    });

    renderConversationWorkspace({
      mode: 'popup',
      contextMetadata: () => ({
        page_context: {
          surface: 'workflow.detail',
          route: '/workflows/workflow-1',
          pathname: '/workflows/workflow-1',
          title: 'Workflow One',
          entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
          selection: {workflowId: 'workflow-1'},
          summary: {workflowId: 'workflow-1'},
          updatedAt: '2026-05-27T00:00:00.000Z',
        },
      }),
    });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/channel target/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', {name: 'Discord'})).toBeInTheDocument();
  });

  it('shows the linked request only when the server references a user turn in this thread', async () => {
    const row = (id: string, text: string, role: 'user' | 'assistant', link?: string) => ({
      id,
      conversation_id: 'conversation-1',
      role,
      message_type: role === 'user' ? 'user_text' : 'assistant_text',
      plain_text: text,
      content: {text},
      metadata: link ? {clarification_request_id: link} : {},
      created_at: `2026-05-06T00:00:0${id}.000Z`,
    });
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        row('1', 'Check ticket prices', 'user'),
        row('2', 'Which venue?', 'assistant'),
        row('3', 'North Pier', 'user'),
        row('4', 'The price is $15.', 'assistant', '1'),
        row('5', 'Another reply', 'assistant', '2'),
        row('6', 'Missing context', 'assistant', 'unknown'),
      ],
    });
    renderConversationWorkspace();
    const label = await screen.findByText('Original request');
    expect(screen.getAllByText('Original request')).toHaveLength(1);
    fireEvent.click(label);
    expect(label.closest('details')).toHaveTextContent('Check ticket prices');
    expect(screen.getByText('North Pier')).toBeVisible();
  });

  it('renders live turn activity and collapses it under the final assistant message', async () => {
    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-activity-user',
        conversation_id: 'conversation-1',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Plan my next workflow.',
        content: {text: 'Plan my next workflow.'},
        created_at: '2026-05-06T00:00:02.000Z',
      },
      stream_url: '/conversations/conversation-1/stream',
    });

    renderConversationWorkspace();

    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });

    fireEvent.change(screen.getByLabelText('Message Main'), {
      target: {value: 'Plan my next workflow.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(screen.getByText('Waiting for Main')).toBeInTheDocument();
    });

    act(() => {
      MockEventSource.instances[0].emit('assistant.summary', {
        id: 'activity-load',
        conversation_id: 'conversation-1',
        turn_id: 'turn:message-activity-user',
        event_type: 'assistant.summary',
        occurred_at: '2026-05-06T00:00:02.500Z',
        status: 'running',
        metadata: {phase: 'model_loading'},
      });
    });
    expect(screen.getByText('Loading the local model')).toBeInTheDocument();

    act(() => {
      MockEventSource.instances[0].emit('turn.started', {
        id: 'activity-1',
        conversation_id: 'conversation-1',
        turn_id: 'turn:message-activity-user',
        event_type: 'turn.started',
        occurred_at: '2026-05-06T00:00:03.000Z',
        title: 'Started assistant turn',
      });
      MockEventSource.instances[0].emit('memory.searching', {
        id: 'activity-2',
        conversation_id: 'conversation-1',
        turn_id: 'turn:message-activity-user',
        event_type: 'memory.searching',
        occurred_at: '2026-05-06T00:00:04.000Z',
        title: 'Searching memory',
        detail: 'Looking for related workflow context.',
      });
      MockEventSource.instances[0].emit('tool_call.started', {
        id: 'activity-tool-1',
        conversation_id: 'conversation-1',
        turn_id: 'turn:message-activity-user',
        event_type: 'tool_call.started',
        occurred_at: '2026-05-06T00:00:04.500Z',
        metadata: {tool_name: 'agency.connector.credentials'},
      });
      MockEventSource.instances[0].emit('assistant.draft_delta', {
        id: 'activity-3',
        conversation_id: 'conversation-1',
        turn_id: 'turn:message-activity-user',
        event_type: 'assistant.draft_delta',
        occurred_at: '2026-05-06T00:00:05.000Z',
        text_delta: 'I am drafting a workflow plan.',
      });
    });

    expect(screen.getByText('Main activity')).toBeInTheDocument();
    expect(screen.queryByText('Loading the local model')).not.toBeInTheDocument();
    expect(screen.getByText('Searching memory')).toBeInTheDocument();
    expect(screen.getByText('Reading connector credentials')).toBeInTheDocument();
    expect(screen.getByText('Looking for related workflow context.')).toBeInTheDocument();
    expect(screen.getByText('I am drafting a workflow plan.')).toBeInTheDocument();

    act(() => {
      MockEventSource.instances[0].emit('turn.completed', {
        id: 'activity-4',
        conversation_id: 'conversation-1',
        turn_id: 'turn:message-activity-user',
        event_type: 'turn.completed',
        occurred_at: '2026-05-06T00:00:06.000Z',
        title: 'Finished assistant turn',
      });
      MockEventSource.instances[0].emit('message.created', {
        id: 'event-activity-final',
        conversation_id: 'conversation-1',
        event_type: 'message.created',
        occurred_at: '2026-05-06T00:00:07.000Z',
        message: {
          id: 'message-activity-assistant',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'Here is the workflow plan.',
          content: {text: 'Here is the workflow plan.'},
          created_at: '2026-05-06T00:00:07.000Z',
        },
      });
    });

    expect(screen.getByText('Here is the workflow plan.')).toBeInTheDocument();
    expect(screen.queryByText('Main activity')).not.toBeInTheDocument();
    expect(screen.getByText('Activity')).toBeInTheDocument();
    expect(screen.getByText('Finished assistant turn')).toBeInTheDocument();
    expect(
      screen
        .getByText('Activity')
        .compareDocumentPosition(screen.getByText('Here is the workflow plan.')) &
      Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  }, 10000);

  it('ends a pending async turn when a streamed approval request is the handoff', async () => {
    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-approval-user',
        conversation_id: 'conversation-1',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Propose a workflow update.',
        content: {text: 'Propose a workflow update.'},
        created_at: '2026-05-06T00:00:02.000Z',
      },
      stream_url: '/conversations/conversation-1/stream?after=message-approval-user',
    });

    renderConversationWorkspace();

    await waitFor(() => {
      expect(MockEventSource.instances).toHaveLength(1);
    });

    fireEvent.change(screen.getByLabelText('Message Main'), {
      target: {value: 'Propose a workflow update.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(screen.getByText('Waiting for Main')).toBeInTheDocument();
    });

    act(() => {
      MockEventSource.instances[0].emit('message.created', {
        id: 'late-old-reply-event',
        conversation_id: 'conversation-1',
        event_type: 'message.created',
        occurred_at: '2026-05-06T00:00:09.000Z',
        message: {
          id: 'late-old-reply',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'Older turn finished.',
          content: {text: 'Older turn finished.'},
          metadata: {turn_id: 'turn:older-origin'},
          created_at: '2026-05-06T00:00:09.000Z',
        },
      });
      MockEventSource.instances[0].emit('approval.requested', {
        id: 'late-old-approval-event',
        conversation_id: 'conversation-1',
        event_type: 'approval.requested',
        occurred_at: '2026-05-06T00:00:09.500Z',
        approval: {
          id: 'late-old-approval',
          approval_type: 'tool_execute',
          status: 'pending',
          target_type: 'tool',
          requested_by_agent_id: 'agent-main-1',
          conversation_id: 'conversation-1',
          origin_message_id: 'older-tool',
          summary: 'Older review',
          metadata: {turn_id: 'turn:older-origin'},
          created_at: '2026-05-06T00:00:09.500Z',
          updated_at: '2026-05-06T00:00:09.500Z',
        },
      });
    });
    expect(screen.getByText('Waiting for Main')).toBeInTheDocument();
    act(() => {
      MockEventSource.instances[0].emit('memory.searching', {
        id: 'older-activity',
        conversation_id: 'conversation-1',
        turn_id: 'turn:older-origin',
        event_type: 'memory.searching',
        occurred_at: '2026-05-06T00:00:09.700Z',
        title: 'Only the older turn is searching',
      });
    });
    expect(screen.queryByText('Only the older turn is searching')).not.toBeInTheDocument();

    act(() => {
      MockEventSource.instances[0].emit('approval.requested', {
        id: 'event-approval-requested',
        conversation_id: 'conversation-1',
        event_type: 'approval.requested',
        occurred_at: '2026-05-06T00:00:10.000Z',
        approval: {
          id: 'approval-streamed',
          metadata: {turn_id: 'turn:message-approval-user'},
          approval_type: 'workflow_update',
          status: 'pending',
          target_type: 'workflow',
          target_id: 'workflow-1',
          requested_by_agent_id: 'agent-main-1',
          conversation_id: 'conversation-1',
          origin_message_id: 'message-tool-call',
          summary: 'Review proposed workflow update',
          diff_summary: 'Updates the workflow steps.',
          proposed_payload: {
            workflow: {
              id: 'workflow-1',
              name: 'Workflow One',
              default_runtime_adapter_id: 'native',
            },
          },
          created_at: '2026-05-06T00:00:10.000Z',
          updated_at: '2026-05-06T00:00:10.000Z',
        },
      });
    });

    expect(screen.queryByText('Waiting for Main')).not.toBeInTheDocument();
    const panel = await screen.findByRole('region', {name: 'Pending approvals'});
    expect(within(panel).getByText('Review proposed workflow update')).toBeInTheDocument();
  });

  it('keeps provider context visible while an async turn is pending', async () => {
    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-stale-user',
        conversation_id: 'conversation-1',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Update this workflow.',
        content: {text: 'Update this workflow.'},
        created_at: '2026-05-06T00:00:02.000Z',
      },
      stream_url: '/conversations/conversation-1/stream?after=message-stale-user',
    });

    renderConversationWorkspace({
      contextMetadata: () => ({
        assistant_providers: {
          version: '2026-05-27',
          providers: [
            {
              id: 'workflow.provider',
              label: 'Workflow provider',
            },
          ],
        },
      }),
    });

    await waitFor(() => {
      expect(screen.getByText('Initial assistant reply')).toBeInTheDocument();
    });

    vi.useFakeTimers({shouldAdvanceTime: true});
    vi.setSystemTime(new Date('2026-05-06T00:00:10.000Z'));

    fireEvent.change(screen.getByLabelText('Message Main'), {
      target: {value: 'Update this workflow.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(screen.getByText('Waiting for Main')).toBeInTheDocument();
    });
    expect(screen.getByText(/Using Workflow provider/)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(120000);
      await Promise.resolve();
    });
  }, 10000);

  it('keeps a restored tool-only turn pending when no assistant response was saved', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    vi.setSystemTime(new Date('2026-05-06T00:03:00.000Z'));
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-user-tool-only',
          conversation_id: 'conversation-1',
          role: 'user',
          message_type: 'user_text',
          plain_text: 'Propose a workflow update.',
          content: {text: 'Propose a workflow update.'},
          metadata: {
            assistant_providers: {
              providers: [{id: 'workflow.provider', label: 'Workflow provider'}],
            },
          },
          created_at: '2026-05-06T00:00:00.000Z',
        },
        {
          id: 'message-tool-call-only',
          conversation_id: 'conversation-1',
          role: 'tool',
          message_type: 'tool_call',
          plain_text: 'Tool call: Propose Workflow Update',
          content: {
            tool_id: 'agency.workflow.propose-update',
            tool_name: 'propose_workflow_update',
            arguments: {workflow_id: 'workflow-1'},
          },
          created_at: '2026-05-06T00:00:10.000Z',
        },
      ],
    });

    conversationsApi.stopTurn.mockResolvedValue({status: 'stop_requested'});
    renderConversationWorkspace();

    expect(await screen.findByText('Waiting for Main')).toBeInTheDocument();
    expect(screen.getByText('No result')).toBeInTheDocument();
    expect(screen.getByText(/Using Workflow provider/)).toBeInTheDocument();
    expect(screen.getByText(/taking longer than expected/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', {name: 'Stop turn'}).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', {name: /Check now/i}).at(-1)!);

    expect(await screen.findByText(/No completed response was found/)).toBeInTheDocument();
    expect(screen.getByText('Main response unverified')).toBeInTheDocument();
    expect(screen.getByText(/This does not confirm the work has stopped/)).toBeInTheDocument();
    expect(screen.queryByText(/send the request again to continue/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', {name: /Check again/i}).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', {name: 'Stop turn'}).at(-1)!);

    await waitFor(() => {
      expect(screen.queryByText(/No completed response was found/)).not.toBeInTheDocument();
    });

    expect(conversationsApi.stopTurn).toHaveBeenCalledWith(
      'conversation-1',
      'message-user-tool-only'
    );

    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-steer-user',
        conversation_id: 'conversation-1',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Please continue by creating the approval request again.',
        content: {text: 'Please continue by creating the approval request again.'},
        created_at: '2026-05-06T00:03:05.000Z',
      },
    });

    fireEvent.change(screen.getByLabelText('Message Main'), {
      target: {value: 'Please continue by creating the approval request again.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(conversationsApi.postMessage).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({
          message: expect.objectContaining({
            plain_text: 'Please continue by creating the approval request again.',
          }),
        })
      );
    });
  });

  it('does not mark a restored workflow approval as a still-running turn', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    vi.setSystemTime(new Date('2026-05-06T00:03:00.000Z'));
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-user-tool-approval',
          conversation_id: 'conversation-1',
          role: 'user',
          message_type: 'user_text',
          plain_text: 'Propose a workflow update.',
          content: {text: 'Propose a workflow update.'},
          metadata: {
            assistant_providers: {
              providers: [{id: 'workflow.provider', label: 'Workflow provider'}],
            },
          },
          created_at: '2026-05-06T00:00:00.000Z',
        },
        {
          id: 'message-tool-call-approval',
          conversation_id: 'conversation-1',
          role: 'tool',
          message_type: 'tool_call',
          plain_text: 'Tool call: Propose Workflow Update',
          content: {
            tool_id: 'agency.workflow.propose-update',
            tool_name: 'propose_workflow_update',
            arguments: {workflow_id: 'workflow-1'},
          },
          created_at: '2026-05-06T00:00:10.000Z',
        },
      ],
    });
    conversationsApi.listApprovalRequests.mockResolvedValue({
      items: [
        {
          id: 'approval-restored',
          approval_type: 'workflow_update',
          status: 'pending',
          target_type: 'workflow',
          target_id: 'workflow-1',
          requested_by_agent_id: 'agent-main-1',
          conversation_id: 'conversation-1',
          origin_message_id: 'message-tool-call-approval',
          summary: 'Review restored workflow update',
          diff_summary: 'Updates the workflow steps.',
          proposed_payload: {
            workflow: {
              id: 'workflow-1',
              name: 'Workflow One',
              default_runtime_adapter_id: 'native',
            },
          },
          created_at: '2026-05-06T00:00:20.000Z',
          updated_at: '2026-05-06T00:00:20.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    const panel = await screen.findByRole('region', {name: 'Pending approvals'});
    expect(within(panel).getByText('Review restored workflow update')).toBeInTheDocument();
    expect(screen.getByText('Approval requested')).toBeInTheDocument();
    expect(screen.queryByText('Waiting for Main')).not.toBeInTheDocument();
    expect(screen.queryByText('Executing')).not.toBeInTheDocument();
    expect(screen.queryByText(/taking longer than expected/)).not.toBeInTheDocument();
  });

  it('sends popup page context and provider metadata with user messages', async () => {
    conversationsApi.listConversations.mockResolvedValue({
      items: [
        {
          id: 'conversation-1',
          title: 'Agent chat',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:00:00.000Z',
          metadata: {
            agent_id: 'agent-main-1',
            page_context: {
              surface: 'agent.list',
              title: 'Agents',
              entities: [{type: 'agent', id: 'agent-main-1', name: 'Research Agent'}],
              selection: {agentId: 'agent-main-1'},
            },
          },
        },
      ],
    });
    conversationsApi.getConversation.mockResolvedValue({
      id: 'conversation-1',
      title: 'Agent chat',
      status: 'open',
      channel_type: 'web',
      created_at: '2026-05-06T00:00:00.000Z',
      updated_at: '2026-05-06T00:00:00.000Z',
      metadata: {
        agent_id: 'agent-main-1',
        page_context: {
          surface: 'agent.list',
          title: 'Agents',
          entities: [{type: 'agent', id: 'agent-main-1', name: 'Research Agent'}],
          selection: {agentId: 'agent-main-1'},
        },
      },
    });
    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-popup-user',
        conversation_id: 'conversation-1',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Update the selected agent.',
        content: {text: 'Update the selected agent.'},
        created_at: '2026-05-06T00:00:02.000Z',
      },
      stream_url: '/conversations/conversation-1/stream?after=message-popup-user',
    });

    renderConversationWorkspace({
      mode: 'popup',
      contextMetadata: () => ({
        page_context: {
          surface: 'agent.list',
          route: '/agents',
          pathname: '/agents',
          title: 'Agents',
          entities: [{type: 'agent', id: 'agent-main-1', name: 'Research Agent'}],
          selection: {agentId: 'agent-main-1'},
          updatedAt: '2026-05-27T00:00:00.000Z',
        },
        assistant_providers: {
          version: '2026-05-27',
          providers: [
            {
              id: 'agent.provider',
              label: 'Agent provider',
              systemToolIds: ['agency.agent.get', 'agency.agent.propose-update'],
            },
          ],
        },
      }),
    });

    await waitFor(() => {
      expect(screen.getByText('Initial assistant reply')).toBeInTheDocument();
    });
    expect(screen.getByText('Context: Agent: Research Agent')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Message Main'), {
      target: {value: 'Update the selected agent.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(conversationsApi.postMessage).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({
          message: expect.objectContaining({
            metadata: expect.objectContaining({
              page_context: expect.objectContaining({
                surface: 'agent.list',
                selection: expect.objectContaining({agentId: 'agent-main-1'}),
              }),
              assistant_providers: expect.objectContaining({
                providers: expect.arrayContaining([
                  expect.objectContaining({
                    id: 'agent.provider',
                    systemToolIds: expect.arrayContaining(['agency.agent.propose-update']),
                  }),
                ]),
              }),
            }),
          }),
          response_mode: 'async',
        })
      );
    });
  });

  it('offers safe page-specific prompts that only prefill the popup composer', async () => {
    renderConversationWorkspace({
      mode: 'popup',
      contextMetadata: () => ({
        page_context: {
          surface: 'runs.detail',
          route: '/runs/run-failed',
          pathname: '/runs/run-failed',
          title: 'Failed run',
          entities: [{type: 'run', id: 'run-failed', name: 'Failed run'}],
          selection: {runId: 'run-failed'},
          suggestedPrompts: [
            {
              id: 'explain-failure',
              label: 'Explain the failure',
              prompt: 'Explain why this run failed using the first actionable error.',
              intent: 'diagnose',
              mutates: false,
            },
          ],
          updatedAt: '2026-05-27T00:00:00.000Z',
        },
      }),
    });

    await screen.findByText('Initial assistant reply');
    fireEvent.click(screen.getByRole('button', {name: 'Use suggestion: Explain the failure'}));

    expect(screen.getByLabelText('Message Main')).toHaveValue(
      'Explain why this run failed using the first actionable error.'
    );
    expect(conversationsApi.postMessage).not.toHaveBeenCalled();
  });

  it('lets assistant chat invoke a published persona by slug', async () => {
    personasApi.listPersonas.mockResolvedValue({
      items: [
        {
          id: 'persona-1',
          slug: 'audit-manager',
          name: 'Audit Manager',
          description: 'Reviews audit workflows.',
          status: 'published',
          current_version_id: 'persona-version-1',
          published_agent_id: 'agent-audit-manager',
          metadata: {},
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:00:00.000Z',
        },
      ],
    });
    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-persona-user',
        conversation_id: 'conversation-1',
        role: 'user',
        message_type: 'user_text',
        plain_text: '@audit-manager Review this workflow.',
        content: {text: '@audit-manager Review this workflow.'},
        created_at: '2026-05-06T00:00:02.000Z',
      },
    });

    renderConversationWorkspace();

    fireEvent.click(await screen.findByRole('button', {name: 'Mention goal or persona'}));
    const personasTab = await screen.findByRole('tab', {name: /Personas/i});
    fireEvent.keyDown(personasTab, {key: 'Enter', code: 'Enter'});
    fireEvent.click(personasTab);
    const personaButton = (await screen.findByText('Audit Manager')).closest('button');
    if (!personaButton) {
      throw new Error('Persona menu item was not rendered as a button.');
    }
    fireEvent.click(personaButton);

    const input = screen.getByLabelText('Message Main') as HTMLInputElement;
    expect(input.value).toBe('@audit-manager ');
    fireEvent.change(input, {
      target: {value: `${input.value}Review this workflow.`},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(conversationsApi.postMessage).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({
          message: expect.objectContaining({
            plain_text: '@audit-manager Review this workflow.',
            metadata: expect.objectContaining({
              invoked_persona_slug: 'audit-manager',
              persona_mentions: [
                expect.objectContaining({
                  persona_id: 'persona-1',
                  persona_slug: 'audit-manager',
                  published_agent_id: 'agent-audit-manager',
                }),
              ],
            }),
          }),
        })
      );
    });
  });

  it('keeps empty persona state inside the composer context menu', async () => {
    personasApi.listPersonas.mockResolvedValue({
      items: [
        {
          id: 'persona-draft',
          slug: 'draft-helper',
          name: 'Draft Helper',
          status: 'draft',
          current_version_id: null,
          published_agent_id: null,
          metadata: {},
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:00:00.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    expect(
      await screen.findByRole('button', {name: 'Mention goal or persona'})
    ).toBeInTheDocument();
    expect(screen.queryByText('No published personas available.')).not.toBeInTheDocument();
  });

  it('autocompletes persona mentions when typing at-sign', async () => {
    personasApi.listPersonas.mockResolvedValue({
      items: [
        {
          id: 'persona-1',
          slug: 'audit-manager',
          name: 'Audit Manager',
          status: 'published',
          current_version_id: 'persona-version-1',
          published_agent_id: 'agent-audit-manager',
          metadata: {},
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:00:00.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    const input = await screen.findByLabelText('Message Main');
    fireEvent.change(input, {target: {value: '@au'}});
    fireEvent.click(await screen.findByRole('button', {name: 'Use @audit-manager'}));

    expect((input as HTMLInputElement).value).toBe('@audit-manager ');
  });

  it('shows persona attribution on persona-routed assistant replies', async () => {
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-persona-response',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'I reviewed this as the audit manager.',
          content: {text: 'I reviewed this as the audit manager.'},
          metadata: {
            delivery: 'persona',
            persona_slug: 'audit-manager',
          },
          created_at: '2026-05-06T00:00:02.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    expect(await screen.findByText('Answered as @audit-manager')).toBeInTheDocument();
  });

  it('opens a workflow-related popup conversation instead of the global active chat', async () => {
    conversationsApi.listConversations.mockResolvedValue({
      items: [
        {
          id: 'conversation-1',
          title: 'Global active chat',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:30:00.000Z',
          metadata: {surface: 'assistant'},
        },
        {
          id: 'workflow-chat-1',
          title: 'Workflow One chat',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-06T00:10:00.000Z',
          updated_at: '2026-05-06T00:20:00.000Z',
          metadata: {
            workflow_id: 'workflow-1',
            page_context: {
              surface: 'workflow.detail',
              title: 'Workflow One',
              entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
              selection: {workflowId: 'workflow-1'},
            },
          },
        },
      ],
    });
    conversationsApi.getConversation.mockImplementation(async (conversationId: string) => ({
      id: conversationId,
      title: conversationId === 'workflow-chat-1' ? 'Workflow One chat' : 'Global active chat',
      status: 'open',
      channel_type: 'web',
      metadata:
        conversationId === 'workflow-chat-1'
          ? {
            workflow_id: 'workflow-1',
            page_context: {
              surface: 'workflow.detail',
              title: 'Workflow One',
              entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
              selection: {workflowId: 'workflow-1'},
            },
          }
          : {surface: 'assistant'},
      created_at: '2026-05-06T00:00:00.000Z',
      updated_at: '2026-05-06T00:20:00.000Z',
    }));
    conversationsApi.listMessages.mockImplementation(async (conversationId: string) => ({
      items:
        conversationId === 'workflow-chat-1'
          ? [
            {
              id: 'workflow-message-1',
              conversation_id: 'workflow-chat-1',
              role: 'assistant',
              message_type: 'assistant_text',
              plain_text: 'Workflow related reply',
              content: {text: 'Workflow related reply'},
              created_at: '2026-05-06T00:10:00.000Z',
            },
          ]
          : [
            {
              id: 'global-message-1',
              conversation_id: 'conversation-1',
              role: 'assistant',
              message_type: 'assistant_text',
              plain_text: 'Global active reply',
              content: {text: 'Global active reply'},
              created_at: '2026-05-06T00:00:00.000Z',
            },
          ],
    }));

    renderConversationWorkspace({
      mode: 'popup',
      contextMetadata: () => ({
        page_context: {
          surface: 'workflow.detail',
          route: '/workflows/workflow-1',
          pathname: '/workflows/workflow-1',
          title: 'Workflow One',
          entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
          selection: {workflowId: 'workflow-1'},
          summary: {workflowId: 'workflow-1'},
          updatedAt: '2026-05-27T00:00:00.000Z',
        },
      }),
    });

    await waitFor(() => {
      expect(screen.getByText('Workflow related reply')).toBeInTheDocument();
    });
    expect(screen.queryByText('Global active reply')).not.toBeInTheDocument();
    expect(conversationsApi.getConversation).toHaveBeenCalledWith('workflow-chat-1');
  });

  it('opens a workflow popup conversation when only a pending approval links it to the workflow', async () => {
    window.localStorage.setItem('agency.active_conversation_id', 'conversation-1');
    conversationsApi.listConversations.mockResolvedValue({
      items: [
        {
          id: 'conversation-1',
          title: 'Assistant approval chat',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:30:00.000Z',
          metadata: {surface: 'assistant'},
        },
      ],
    });
    conversationsApi.getConversation.mockResolvedValue({
      id: 'conversation-1',
      title: 'Assistant approval chat',
      status: 'open',
      channel_type: 'web',
      metadata: {surface: 'assistant'},
      created_at: '2026-05-06T00:00:00.000Z',
      updated_at: '2026-05-06T00:30:00.000Z',
    });
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-approval',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'approval_request',
          approval_request_id: 'approval-workflow-1',
          plain_text: 'Approval requested for Workflow One.',
          content: {text: 'Approval requested for Workflow One.'},
          created_at: '2026-05-06T00:20:00.000Z',
        },
      ],
    });
    conversationsApi.listApprovalRequests.mockImplementation(async (conversationId: string) => ({
      items:
        conversationId === 'conversation-1'
          ? [
            {
              id: 'approval-workflow-1',
              approval_type: 'workflow_update',
              status: 'pending',
              target_type: 'workflow',
              target_id: 'workflow-1',
              requested_by_agent_id: 'agent-main-1',
              conversation_id: 'conversation-1',
              origin_message_id: 'message-approval',
              summary: 'Update Workflow One',
              proposed_payload: {
                workflow: {
                  id: 'workflow-1',
                  name: 'Workflow One',
                },
              },
              created_at: '2026-05-06T00:20:00.000Z',
              updated_at: '2026-05-06T00:20:00.000Z',
            },
          ]
          : [],
    }));

    renderConversationWorkspace({
      mode: 'popup',
      contextMetadata: () => ({
        page_context: {
          surface: 'workflow.detail',
          route: '/workflows/workflow-1',
          pathname: '/workflows/workflow-1',
          title: 'Workflow One',
          entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
          selection: {workflowId: 'workflow-1'},
          summary: {workflowId: 'workflow-1'},
          updatedAt: '2026-05-27T00:00:00.000Z',
        },
      }),
    });

    const panel = await screen.findByRole('region', {name: 'Pending approvals'});
    expect(within(panel).getByText('Update Workflow One')).toBeInTheDocument();
    expect(screen.getByText('Approval requested for Workflow One.')).toBeInTheDocument();
    expect(conversationsApi.getConversation).toHaveBeenCalledWith('conversation-1');
  });

  it('keeps a workflow popup empty after New Chat so the next message creates a fresh session', async () => {
    conversationsApi.listConversations.mockResolvedValue({
      items: [
        {
          id: 'workflow-chat-1',
          title: 'Workflow One chat',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-06T00:10:00.000Z',
          updated_at: '2026-05-06T00:20:00.000Z',
          metadata: {
            workflow_id: 'workflow-1',
            page_context: {
              surface: 'workflow.detail',
              title: 'Workflow One',
              entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
              selection: {workflowId: 'workflow-1'},
            },
          },
        },
      ],
    });
    conversationsApi.getConversation.mockResolvedValue({
      id: 'workflow-chat-1',
      title: 'Workflow One chat',
      status: 'open',
      channel_type: 'web',
      metadata: {
        workflow_id: 'workflow-1',
        page_context: {
          surface: 'workflow.detail',
          title: 'Workflow One',
          entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
          selection: {workflowId: 'workflow-1'},
        },
      },
      created_at: '2026-05-06T00:10:00.000Z',
      updated_at: '2026-05-06T00:20:00.000Z',
    });
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'workflow-message-1',
          conversation_id: 'workflow-chat-1',
          role: 'assistant',
          message_type: 'assistant_text',
          plain_text: 'Workflow related reply',
          content: {text: 'Workflow related reply'},
          created_at: '2026-05-06T00:10:00.000Z',
        },
      ],
    });
    conversationsApi.createConversation.mockResolvedValue({
      id: 'workflow-chat-new',
      title: null,
      status: 'open',
      channel_type: 'web',
      metadata: {workflow_id: 'workflow-1'},
      created_at: '2026-05-06T00:15:00.000Z',
      updated_at: '2026-05-06T00:15:00.000Z',
    });
    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-workflow-user',
        conversation_id: 'workflow-chat-new',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Start a fresh workflow discussion.',
        content: {text: 'Start a fresh workflow discussion.'},
        created_at: '2026-05-06T00:15:01.000Z',
      },
    });

    renderConversationWorkspace({
      mode: 'popup',
      contextMetadata: () => ({
        page_context: {
          surface: 'workflow.detail',
          route: '/workflows/workflow-1',
          pathname: '/workflows/workflow-1',
          title: 'Workflow One',
          entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
          selection: {workflowId: 'workflow-1'},
          summary: {workflowId: 'workflow-1'},
          updatedAt: '2026-05-27T00:00:00.000Z',
        },
      }),
    });

    await waitFor(() => {
      expect(screen.getByText('Workflow related reply')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', {name: 'New conversation'}));

    await waitFor(() => {
      expect(screen.queryByText('Workflow related reply')).not.toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Message Main'), {
      target: {value: 'Start a fresh workflow discussion.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(conversationsApi.createConversation).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            workflow_id: 'workflow-1',
          }),
        })
      );
    });
    expect(conversationsApi.postMessage).toHaveBeenCalledWith(
      'workflow-chat-new',
      expect.any(Object)
    );
  });

  it('allows a new workflow-scoped popup chat when no related conversation exists', async () => {
    conversationsApi.createConversation.mockResolvedValue({
      id: 'workflow-chat-new',
      title: null,
      status: 'open',
      channel_type: 'web',
      metadata: {
        workflow_id: 'workflow-1',
      },
      created_at: '2026-05-06T00:15:00.000Z',
      updated_at: '2026-05-06T00:15:00.000Z',
    });
    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-workflow-user',
        conversation_id: 'workflow-chat-new',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Help with this workflow.',
        content: {text: 'Help with this workflow.'},
        created_at: '2026-05-06T00:15:01.000Z',
      },
    });

    renderConversationWorkspace({
      mode: 'popup',
      contextMetadata: () => ({
        page_context: {
          surface: 'workflow.detail',
          route: '/workflows/workflow-1',
          pathname: '/workflows/workflow-1',
          title: 'Workflow One',
          entities: [{type: 'workflow', id: 'workflow-1', name: 'Workflow One'}],
          selection: {workflowId: 'workflow-1'},
          summary: {workflowId: 'workflow-1'},
          updatedAt: '2026-05-27T00:00:00.000Z',
        },
      }),
    });

    await waitFor(() => {
      expect(screen.getByRole('button', {name: 'New conversation'})).toBeInTheDocument();
    });
    expect(conversationsApi.getConversation).not.toHaveBeenCalledWith('conversation-1');

    fireEvent.change(await screen.findByLabelText('Message Main'), {
      target: {value: 'Help with this workflow.'},
    });
    fireEvent.click(screen.getByRole('button', {name: /Send/i}));

    await waitFor(() => {
      expect(conversationsApi.createConversation).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            workflow_id: 'workflow-1',
            page_context: expect.objectContaining({
              surface: 'workflow.detail',
              selection: expect.objectContaining({workflowId: 'workflow-1'}),
            }),
          }),
        })
      );
    });
    expect(conversationsApi.postMessage).toHaveBeenCalledWith(
      'workflow-chat-new',
      expect.objectContaining({
        message: expect.objectContaining({
          metadata: expect.objectContaining({
            page_context: expect.objectContaining({
              summary: expect.objectContaining({workflowId: 'workflow-1'}),
            }),
          }),
        }),
      })
    );
  });

  it('retries the same voice upload and speaks its review, approved continuation, and reply once each', async () => {
    const voiceMessage = {
      id: 'voice-input',
      conversation_id: 'conversation-1',
      role: 'user',
      message_type: 'user_text',
      plain_text: 'My recorded request',
      metadata: {input_modality: 'voice'},
      created_at: '2026-05-06T00:00:03.000Z',
    };
    const voiceReply = {
      id: 'voice-reply',
      conversation_id: 'conversation-1',
      role: 'assistant',
      message_type: 'assistant_text',
      plain_text: 'My spoken reply',
      metadata: {turn_id: 'turn:voice-input'},
      created_at: '2026-05-06T00:00:04.000Z',
    };
    const approval = {
      id: 'voice-approval',
      approval_type: 'tool_execute',
      status: 'pending',
      target_type: 'tool',
      target_id: 'agency.command.run',
      conversation_id: 'conversation-1',
      origin_message_id: 'voice-input',
      summary: 'Approve reading the scratch spreadsheet',
      proposed_payload: {},
      created_at: '2026-05-06T00:00:03.500Z',
      updated_at: '2026-05-06T00:00:03.500Z',
    };
    const reviewMessage = {
      ...voiceReply,
      id: 'voice-review',
      message_type: 'approval_request',
      approval_request_id: approval.id,
      plain_text: approval.summary,
      created_at: approval.created_at,
    };
    const start = vi.fn();
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      close = vi.fn().mockResolvedValue(undefined);
      decodeAudioData = vi.fn().mockResolvedValue({});
      createBufferSource = vi.fn(() => ({connect: vi.fn(), disconnect: vi.fn(), start, stop: vi.fn()}));
    });
    const disconnected = new ApiError({status: 0, code: 'NETWORK_ERROR', message: 'Disconnected'});
    conversationsApi.postAudioMessage
      .mockRejectedValueOnce(disconnected)
      .mockRejectedValueOnce(disconnected)
      .mockResolvedValue({message: voiceMessage, assistant_message: reviewMessage, approval_request: approval});
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    const view = renderConversationWorkspace();
    await screen.findByText('Initial assistant reply');
    const audio = new File(['audio fixture'], 'message.wav', {type: 'audio/wav'});
    const fileInput = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {target: {files: [audio]}});
    fireEvent.click(screen.getByRole('button', {name: 'Send'}));
    const retry = await screen.findByRole('button', {name: 'Retry recording'});
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(2);
    fireEvent.click(retry);

    expect(await screen.findByText('My recorded request')).toBeInTheDocument();
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledWith('conversation-1', 'voice-review', expect.any(AbortSignal));
    conversationsApi.approveApprovalRequest.mockResolvedValue({
      continuation_status: 'pending', approval_request: {...approval, status: 'approved'},
    });
    fireEvent.click(screen.getByRole('button', {name: 'Stop playback'}));
    vi.useFakeTimers();
    const approve = within(screen.getByTestId('pending-approvals-list')).getByRole('button', {name: /^Approve$/});
    await act(async () => fireEvent.click(approve));
    await act(async () => vi.advanceTimersByTimeAsync(4000));
    expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith('conversation-1', 'voice-input', expect.any(AbortSignal), 'waiting');
    expect(start).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
    const publishReply = () => MockEventSource.instances.at(-1)?.emit('message.created', {
      id: 'event-voice-reply',
      conversation_id: 'conversation-1',
      event_type: 'message.created',
      occurred_at: voiceReply.created_at,
      message: voiceReply,
    });
    act(() => publishReply());
    expect(await screen.findByText('My spoken reply')).toBeInTheDocument();
    await waitFor(() => expect(start).toHaveBeenCalledTimes(3));
    act(() => publishReply());
    expect(start).toHaveBeenCalledTimes(3);
    const [firstUpload, ...retries] = conversationsApi.postAudioMessage.mock.calls;
    expect(firstUpload).toEqual(['conversation-1', audio, {recordingId: expect.stringMatching(/^[a-f0-9]{32}$/)}]);
    expect(retries).toEqual([firstUpload, firstUpload]);
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledWith('conversation-1', 'voice-reply', expect.any(AbortSignal));
    expect(documentsApi.ingestDocument).not.toHaveBeenCalled();
    expect(conversationsApi.postMessage).not.toHaveBeenCalled();
  });

  it('restores an interrupted voice transcript as a draft only after Stop succeeds', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    vi.setSystemTime(new Date('2026-05-06T00:03:00Z'));
    const transcript = 'Read the latest workshop plan.';
    const origin = {
      id: 'voice-interrupted', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: transcript, metadata: {input_modality: 'voice'}, created_at: '2026-05-06T00:00:04Z',
    };
    conversationsApi.listMessages.mockResolvedValue({items: [origin]});
    conversationsApi.stopTurn
      .mockRejectedValueOnce(new Error('Stop failed'))
      .mockResolvedValueOnce({status: 'stop_requested'});
    renderConversationWorkspace();

    const edit = await screen.findByRole('button', {name: 'Stop and edit transcript'});
    const composer = screen.getByRole('textbox', {name: 'Message Main'});
    fireEvent.change(composer, {target: {value: 'Another draft'}});
    expect(edit).toBeDisabled();
    fireEvent.change(composer, {target: {value: ''}});

    await act(async () => fireEvent.click(edit));
    expect(edit).toBeEnabled();
    expect(composer).toHaveValue('');
    await act(async () => fireEvent.click(edit));
    expect(composer).toHaveValue(transcript);
    expect(conversationsApi.stopTurn).toHaveBeenCalledTimes(2);
    expect(conversationsApi.stopTurn).toHaveBeenLastCalledWith('conversation-1', origin.id);
    expect(conversationsApi.postMessage).not.toHaveBeenCalled();
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
  });

  it.each(['chat', 'basic', 'intermediate', 'advanced'] as const)(
    'identifies a saved incomplete answer in %s without resubmitting',
    async (surface) => {
      conversationsApi.listMessages.mockResolvedValue({items: [{
        id: 'spoken', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
        plain_text: 'What did you find?', metadata: {input_modality: 'voice'},
        created_at: '2026-05-06T00:00:01Z',
      }, {
        id: 'partial', conversation_id: 'conversation-1', role: 'assistant', message_type: 'assistant_text',
        plain_text: 'The first item is', metadata: {turn_id: 'turn:spoken', output_truncated: true},
        created_at: '2026-05-06T00:00:02Z',
      }]});
      renderConversationWorkspace(surface === 'chat' ? {} : {voiceFirst: true, interfaceMode: surface});
      if (surface === 'chat') {
        expect(await screen.findByText('The first item is')).toBeVisible();
        expect(screen.getByText(/Reply incomplete/)).toBeVisible();
      } else {
        // Some layouts show both a transcript and a voice caption.
        const captions = await screen.findAllByText('Reply incomplete. The first item is');
        expect(captions[0]).toBeVisible();
      }
      expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
      expect(conversationsApi.getMessageSpeech).not.toHaveBeenCalled();
    },
  );

  it('replays the saved reply to a spoken request after reopening, on click', async () => {
    conversationsApi.listMessages.mockResolvedValue({items: [{
      id: 'saved-voice', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'My spoken request', metadata: {input_modality: 'voice'},
      created_at: '2026-05-06T00:00:01Z',
    }, {
      id: 'saved-reply', conversation_id: 'conversation-1', role: 'assistant', message_type: 'assistant_text',
      plain_text: 'My saved spoken reply', metadata: {turn_id: 'turn:saved-voice'},
      created_at: '2026-05-06T00:00:02Z',
    }]});
    const start = vi.fn();
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      decodeAudioData = vi.fn().mockResolvedValue({});
      createBufferSource = vi.fn(() => ({connect: vi.fn(), disconnect: vi.fn(), start, stop: vi.fn()}));
    });
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    renderConversationWorkspace();

    await screen.findByText('My saved spoken reply');
    expect(conversationsApi.getMessageSpeech).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Play reply'}));
    await waitFor(() => expect(start).toHaveBeenCalledOnce());
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledWith(
      'conversation-1', 'saved-reply', expect.any(AbortSignal));
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
  });

  function mockLiveVoiceInput() {
    // Existing queued-turn cases represent intentional requests while a turn runs.
    conversationsApi.previewLiveSpeech.mockResolvedValue({decision: 'request'});
    localStorage.setItem('agency:voice:v1:dev-user', '{"always":true}');
    let wakeWorker: {onmessage?: (event: MessageEvent) => void};
    const signal = (type: string, payload = {}) =>
      wakeWorker.onmessage?.(new MessageEvent('message', {data: {type, ...payload}}));
    const configure = vi.fn(() => queueMicrotask(() => signal('ready')));
    vi.stubGlobal('Worker', class {
      onmessage?: (event: MessageEvent) => void;
      constructor() { wakeWorker = this; }
      postMessage = configure;
      terminate = vi.fn();
    });
    const tracks = [{addEventListener: vi.fn(), stop: vi.fn()}];
    const sources: {onended: (() => void) | null; stop: () => void}[] = [];
    const cueStart = vi.fn();
    vi.stubGlobal('navigator', {...navigator, userAgent: navigator.userAgent, mediaDevices: {
      getUserMedia: vi.fn().mockResolvedValue({getTracks: () => tracks}),
    }});
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      currentTime = 0;
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      audioWorklet = {addModule: vi.fn().mockResolvedValue(undefined)};
      createMediaStreamSource = vi.fn(() => ({connect: vi.fn()}));
      createOscillator = vi.fn(() => ({frequency: {value: 0}, connect: (gain: unknown) => gain,
        disconnect: vi.fn(), start: cueStart, stop: vi.fn()}));
      createGain = vi.fn(() => ({connect: vi.fn(), disconnect: vi.fn(),
        gain: {setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn()}}));
      decodeAudioData = vi.fn().mockResolvedValue({});
      createBufferSource = vi.fn(() => {
        const source = {onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn()};
        sources.push(source);
        return source;
      });
    });
    const port = {onmessage: null as ((event: MessageEvent) => void) | null, close: vi.fn(), postMessage: vi.fn()};
    vi.stubGlobal('AudioWorkletNode', class {
      port = port;
      disconnect = vi.fn();
    });
    function startSpeech() {
      act(() => port.onmessage?.(new MessageEvent('message', {data: {type: 'speech-started'}})));
    }
    function speak(sample: number, duringPlayback = false) {
      act(() => {
        port.onmessage?.(new MessageEvent('message', {data: {type: 'speech-started', duringPlayback}}));
        port.onmessage?.(new MessageEvent('message', {data: {
          type: 'utterance', audio: new Int16Array([sample]), sampleRate: 16000,
        }}));
      });
    }
    function preview() {
      act(() => port.onmessage?.(new MessageEvent('message', {data: {
        type: 'preview', audio: new Int16Array([1]), sampleRate: 16000,
      }})));
    }
    return {tracks, port, startSpeech, speak, preview, configure, cueStart, sources, wake: () => act(() => signal('wake')),
      training: (payload: object) => act(() => signal('training', payload)),
      finishPlayback: () => act(() => sources.at(-1)?.onended?.())};
  }

  function renderAdvancedCorner(manual = false) {
    function Corner() {
      const [manualOnly, setManualOnly] = React.useState(manual);
      const [expanded, setExpanded] = React.useState(false);
      return <ConversationWorkspace voiceFirst interfaceMode="advanced" companion={{
        expanded, setExpanded, dismiss:vi.fn(), workspace:true, pinned:true, officePhone:null,
        manualOnly, enableVoice:()=>setManualOnly(false),
      }} />;
    }
    return render(<QueryClientProvider client={new QueryClient()}><Corner /></QueryClientProvider>);
  }

  it.each([false, true])('plays a grounded opening once before the final answer, fallback %s', async failed => {
    const {speak, finishPlayback, sources} = mockLiveVoiceInput();
    const opening = 'You are viewing Projects.';
    const message = {id:'origin', conversation_id:'conversation-1', role:'user', message_type:'user_text',
      plain_text:'What is on this screen?', metadata:{input_modality:'voice', voice_opening:opening},
      created_at:'2026-05-06T00:00:03Z'};
    conversationsApi.postAudioMessage.mockResolvedValue({message, stream_url:'/stream'});
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    if (failed) conversationsApi.getMessageSpeech.mockRejectedValueOnce(new Error('not available'));
    renderAdvancedCorner(true);
    const mic = await screen.findByRole('button',{name:'Start voice'});
    await waitFor(() => expect(mic).toBeEnabled());
    fireEvent.click(mic);
    const launcher = await screen.findByRole('button',{name:'Expand Main conversation'});
    await waitFor(() => expect(launcher).toHaveTextContent('Listening'));
    speak(3);
    await waitFor(() => expect(conversationsApi.getMessageSpeech).toHaveBeenCalledWith(
      'conversation-1', 'origin', expect.any(AbortSignal), 'opening'));
    if (!failed) await waitFor(() => expect(sources).toHaveLength(1));
    expect(conversationsApi.listCompactPacks).not.toHaveBeenCalled();
    const reply = {...message, id:'final', role:'assistant', message_type:'assistant_text',
      plain_text: opening + ' You have 2 projects.', metadata:{turn_id:'turn:origin', voice_opening:opening},
      created_at:'2026-05-06T00:00:04Z'};
    const publish = () => MockEventSource.instances.at(-1)?.emit('message.created', {
      id:'finished', conversation_id:message.conversation_id, event_type:'message.created',
      occurred_at:reply.created_at, message:reply,
    });
    act(() => publish());
    if (!failed) {
      // Synthesize while the opening is audible, without starting its successor early.
      await waitFor(() => expect(conversationsApi.getMessageSpeech).toHaveBeenCalledTimes(2));
      expect(sources).toHaveLength(1);
      finishPlayback();
    }
    await waitFor(() => expect(sources).toHaveLength(failed ? 1 : 2));
    act(() => publish());
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledTimes(2);
    expect(conversationsApi.getMessageSpeech.mock.calls[1][3]).toBe(failed ? undefined : 'continuation');
    expect(screen.queryByRole('region',{name:'Assistant chat'})).toBeNull();
  });

  it('starts voice from the Advanced corner and keeps Turn voice off inside chat', async () => {
    const {tracks} = mockLiveVoiceInput();
    renderAdvancedCorner(true);
    const mic = await screen.findByRole('button',{name:'Start voice'});
    await waitFor(()=>expect(mic).toBeEnabled());
    expect(screen.getByRole('button',{name:'Expand Main conversation'})).toBeVisible();
    expect(screen.queryByRole('button',{name:'Dismiss assistant'})).toBeNull();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(mic);
    await waitFor(()=>expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce());
    expect(screen.queryByRole('region',{name:'Assistant chat'})).toBeNull();
    const launcher = screen.getByRole('button',{name:'Expand Main conversation'});
    await waitFor(() => expect(launcher).toHaveTextContent('Listening'));
    expect(screen.queryByRole('button',{name:'Turn voice off'})).toBeNull();
    fireEvent.click(launcher);
    const chat = within(screen.getByRole('region',{name:'Assistant chat'}));
    fireEvent.click(chat.getByRole('button',{name:'Turn voice off'}));
    await waitFor(()=>expect(tracks[0].stop).toHaveBeenCalled());
    expect(await screen.findByRole('button',{name:'Start voice'})).toBeVisible();
  });

  it('restores Advanced standby without opening chat and remembers Turn voice off', async () => {
    const {configure, preview, speak, wake, tracks} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    const view = renderAdvancedCorner();
    const launcher = await screen.findByRole('button', {name:'Expand Main conversation'});
    await waitFor(() => expect(launcher).toHaveTextContent('Hey Main'));
    expect(screen.queryByRole('button', {name:'Turn voice off'})).toBeNull();
    expect(configure).toHaveBeenCalledWith({type:'configure', name:'Main'});
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
    expect(screen.queryByRole('region', {name:'Assistant chat'})).toBeNull();
    preview();
    speak(3);
    expect(conversationsApi.previewLiveSpeech).not.toHaveBeenCalled();
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
    wake();
    await waitFor(() => expect(launcher).toHaveTextContent('Listening'));
    expect(screen.queryByRole('button', {name:'Turn voice off'})).toBeNull();
    fireEvent.click(launcher);
    fireEvent.click(screen.getByRole('button', {name:'Turn voice off'}));
    await waitFor(() => expect(tracks[0].stop).toHaveBeenCalledOnce());
    view.unmount();
    renderAdvancedCorner();
    await waitFor(() => expect(screen.getByRole('button', {name:'Start voice'})).toBeEnabled());
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
  });

  it('keeps manually opened chat silent outside the home page', async () => {
    mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    renderConversationWorkspace({voiceFirst:true, interfaceMode:'advanced', companion:{
      expanded:true, setExpanded:vi.fn(), dismiss:vi.fn(), workspace:true, manualOnly:true,
    }});
    expect(await screen.findByRole('textbox',{name:'Message Main'})).toBeVisible();
    expect(screen.queryByRole('link',{name:'Open Voice'})).toBeNull();
    expect(screen.getByRole('button',{name:'Start voice'})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Conversation history'}));
    expect(screen.getByRole('button',{name:'New conversation'})).toBeVisible();
    fireEvent.click(screen.getByRole('button',{name:'Back to chat'}));
    expect(screen.getByRole('textbox',{name:'Message Main'})).toBeVisible();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });

  it.each(['approve', 'reject', 'repeat', 'stale', 'disabled', 'expired'])('routes a live review after playback only: %s', async intent => {
    const {speak, wake, finishPlayback, sources} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    const approval = {
      id:'review', conversation_id:'conversation-1', origin_message_id:'origin', approval_type:'tool_execute',
      target_type:'tool', target_id:'agency.command.run', summary:'Read the scores', status:'pending',
      proposed_payload:{}, created_at:'2026-05-06T00:00:04Z', updated_at:'2026-05-06T00:00:04Z',
    };
    const message = {id:'origin', conversation_id:'conversation-1', role:'user', message_type:'user_text',
      plain_text:'Read scores', metadata:{input_modality:'voice'}, created_at:'2026-05-06T00:00:03Z'};
    const deferred = Promise.withResolvers<{review_intent:string; approval_request_id:string}>();
    conversationsApi.postAudioMessage.mockReset().mockResolvedValueOnce({message, approval_request:approval,
      assistant_message:{...message, id:'ask', role:'assistant', message_type:'approval_request',
        plain_text:approval.summary, approval_request_id:approval.id, metadata:{turn_id:'turn:origin'}}})
      .mockImplementationOnce(() => deferred.promise);
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    conversationsApi.approveApprovalRequest.mockResolvedValue({approval_request:{...approval,status:'approved'}});
    conversationsApi.rejectApprovalRequest.mockResolvedValue({approval_request:{...approval,status:'rejected'}});
    function Corner() {
      const [expanded, setExpanded] = React.useState(false);
      return <ConversationWorkspace voiceFirst interfaceMode="advanced"
        companion={{expanded, setExpanded, dismiss:vi.fn(), workspace:true}}
        contextMetadata={()=>({page_context:{pathname:'/workspace',surface:'workspace',
          route:'/workspace?private=1',summary:{feed:'live'},description:'Office floor'}})} />;
    }
    render(<QueryClientProvider client={new QueryClient()}><Corner /></QueryClientProvider>);
    const launcher = await screen.findByRole('button',{name:'Expand Main conversation'});
    await waitFor(() => expect(launcher).toHaveTextContent('Hey Main'));
    wake();
    speak(3);
    await waitFor(()=>expect(sources).toHaveLength(1));
    expect(conversationsApi.postAudioMessage.mock.calls[0][2].pageContext).toEqual({
      pathname:'/workspace',surface:'workspace',summary:{feed:'live'},description:'Office floor'});
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledWith('conversation-1','ask',
      expect.any(AbortSignal),expect.objectContaining({reviewId:'review'}));
    expect(conversationsApi.approveApprovalRequest).not.toHaveBeenCalled();
    finishPlayback();
    speak(4);
    await waitFor(()=>expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(2));
    expect(conversationsApi.postAudioMessage.mock.calls[1][2]).toMatchObject({reviewId:'review',stopTarget:'origin'});
    if (intent === 'disabled') {
      fireEvent.click(launcher);
      fireEvent.click(screen.getByRole('button',{name:'Turn voice off'}));
      await waitFor(()=>expect(screen.getByRole('button',{name:'Start voice'})).toBeVisible());
    }
    if (intent === 'expired') vi.setSystemTime(Date.now() + 60_000);
    await act(async () => deferred.resolve({
      review_intent: ['reject','repeat'].includes(intent) ? intent : 'approve',
      approval_request_id: intent === 'stale' ? 'different' : 'review',
    }));
    if (intent === 'expired') vi.useRealTimers();
    if (intent === 'repeat') await waitFor(()=>expect(sources).toHaveLength(2));
    expect(conversationsApi.approveApprovalRequest).toHaveBeenCalledTimes(intent === 'approve' ? 1 : 0);
    expect(conversationsApi.rejectApprovalRequest).toHaveBeenCalledTimes(intent === 'reject' ? 1 : 0);
    expect(conversationsApi.postMessage).not.toHaveBeenCalled();
  });

  it('keeps the same microphone and attaches the visible workflow to a floating voice turn', async () => {
    const {tracks, speak, wake} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    const client = new QueryClient();
    const page = {pathname:'/workflows/demo',surface:'workflow',selection:{workflowId:'demo'}};
    const renderView = (floating: boolean) => <QueryClientProvider client={client}>
      <ConversationWorkspace voiceFirst interfaceMode="advanced"
        voiceRoutes={[{name:'Workflows',path:'/workflows',description:'Manage workflows'}]}
        companion={floating ? {expanded:false,setExpanded:vi.fn(),dismiss:vi.fn()} : undefined}
        contextMetadata={floating ? () => ({page_context:{...page, route:'/workflows/demo?private=1'}}) : undefined} />
    </QueryClientProvider>;
    const {rerender} = render(renderView(false));
    await screen.findByText('Say “Hey Main”');
    fireEvent.click(screen.getByRole('button',{name:'Workflows'}));
    expect(screen.getByRole('region',{name:'Voice preview'})).toHaveTextContent('Open Workflows');
    expect(screen.queryByRole('link',{name:'Open Smart Home'})).toBeNull();
    wake();
    rerender(renderView(true));
    expect(screen.getByRole('button',{name:'Expand Main conversation'})).toHaveTextContent('Listening');
    expect(tracks[0].stop).not.toHaveBeenCalled();
    conversationsApi.postAudioMessage.mockResolvedValueOnce({
      message:{id:'spoken-1',conversation_id:'conversation-1',role:'user',message_type:'user_text',
        plain_text:'Explain this workflow',metadata:{input_modality:'voice'},created_at:'2026-05-06T00:00:04Z'},
      stream_url:'/stream',
    });
    speak(5);
    await waitFor(()=>expect(conversationsApi.postAudioMessage).toHaveBeenCalledWith('conversation-1',
      expect.any(File),expect.objectContaining({pageContext:page})));
    rerender(renderView(false));
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
    expect(tracks[0].stop).not.toHaveBeenCalled();
  });

  it.each(['Show me the Observatory page.', 'Can you bring up the observatory?'])(
    'opens and closes the observatory without restarting the microphone for "%s"', async request => {
    const {tracks, speak, wake} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    const receipt = (id:string, text:string) => ({
      message:{id,conversation_id:'conversation-1',role:'user',message_type:'user_text',
        plain_text:text,metadata:{input_modality:'voice'},created_at:'2026-05-06T00:00:04Z'},
      stream_url:'/stream',
    });
    const decisions: unknown[] = [];
    conversationsApi.postAudioMessage.mockImplementationOnce(async (_id, _file, opts) => {
      decisions.push(opts.routeTranscript(request));
      return receipt('open-page',request);
    }).mockImplementationOnce(async (_id, _file, opts) => {
      decisions.push(opts.routeTranscript('Close this window.'));
      return receipt('close-page','Close this window.');
    });
    renderConversationWorkspace({voiceFirst:true,interfaceMode:'basic',
      voiceRoutes:[{name:'Workflows',path:'/workflows',description:'Manage workflows'}]});
    await screen.findByText('Say “Hey Main”');
    wake();
    speak(3);
    expect(await screen.findByTitle('Observatory')).toHaveAttribute('src','/observatory/embed');
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledOnce();
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledWith('conversation-1', expect.any(File),
      expect.objectContaining({pageContext:expect.objectContaining({
        surface:'voice', summary:expect.objectContaining({availablePages:expect.arrayContaining(['Observatory'])}),
      })}));
    speak(4);
    await waitFor(()=>expect(screen.queryByTitle('Observatory')).toBeNull());
    expect(decisions).toEqual([
      {action:'open', targets:['/observatory/embed']},
      {action:'close', targets:['/observatory/embed']},
    ]);
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
    expect(tracks[0].stop).not.toHaveBeenCalled();
  });

  it('only accepts speech after a local wake and releases the microphone on pause', async () => {
    const {tracks, configure, preview, speak, wake, cueStart} = mockLiveVoiceInput();
    window.localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    renderConversationWorkspace({voiceFirst: true});
    await screen.findByText('Say “Hey Main”');
    expect(configure).toHaveBeenCalledWith({type: 'configure', name: 'Main'});
    expect(conversationsApi.prepareLiveVoice).toHaveBeenCalledOnce();
    preview();
    speak(3);
    expect(conversationsApi.previewLiveSpeech).not.toHaveBeenCalled();
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
    expect(cueStart).not.toHaveBeenCalled();
    expect(screen.getByRole('button', {name: 'Listen now'})).toBeVisible();
    wake();
    await screen.findByText('Listening…');
    expect(cueStart).toHaveBeenCalledOnce();
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'End live voice'}));
    expect(tracks[0].stop).toHaveBeenCalledOnce();
    expect(JSON.parse(localStorage.getItem('agency:voice:v1:dev-user')!).enabled).toBe(false);
  });

  it('switches the active microphone without disabling wake mode and allows a manual wake', async () => {
    const {tracks, port} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    Object.assign(navigator.mediaDevices, {enumerateDevices: async () => [
      {kind: 'audioinput', deviceId: 'default', label: 'Virtual cable'},
      {kind: 'audioinput', deviceId: 'array', label: 'Microphone array'},
    ]});
    renderConversationWorkspace({voiceFirst: true});
    await screen.findByText('Say “Hey Main”');
    fireEvent.click(screen.getByLabelText('Voice options'));
    await screen.findByText('Microphone array');
    fireEvent.change(screen.getByLabelText('Microphone'), {target: {value: 'array'}});
    await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenLastCalledWith({
      audio: expect.objectContaining({deviceId: {exact: 'array'}}),
    }));
    expect(tracks[0].stop).toHaveBeenCalledOnce();
    await screen.findByText('Say “Hey Main”');
    expect(JSON.parse(localStorage.getItem('agency:voice:v1:dev-user')!)).toMatchObject({microphoneId: 'array', always: false});
    fireEvent.click(screen.getByRole('button', {name: 'Listen now'}));
    expect(port.postMessage).toHaveBeenCalledWith({type: 'wake', manual: true});
    await screen.findByText('Listening…');
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
  });

  it('saves a local pronunciation only for the active agent and name', async () => {
    const {configure} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><ConversationWorkspace voiceFirst /></QueryClientProvider>);
    await screen.findByText('Say “Hey Main”');
    fireEvent.click(screen.getByLabelText('Voice options'));
    const field = screen.getByLabelText('Name pronunciation');
    fireEvent.change(field, {target: {value: 'Hey Mayn'}});
    expect(configure).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Save pronunciation'));
    await waitFor(() => expect(configure).toHaveBeenLastCalledWith({
      type: 'configure', name: 'Main', pronunciation: 'Mayn',
    }));
    act(() => {
      client.setQueryData(queryKeys.backendMainAgent(), {
        id: 'main-profile-1', agent_id: 'agent-main-1', name: 'Nova',
      });
    });
    await screen.findByText('Say “Hey Nova”');
    expect(configure).toHaveBeenLastCalledWith({type: 'configure', name: 'Nova'});
    expect(screen.getByLabelText('Name pronunciation')).toHaveValue('');
  });

  it('enrolls spoken wake examples on this device and removes them on request', async () => {
    const {configure, port, wake, training} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    renderConversationWorkspace({voiceFirst: true});
    await screen.findByText('Say “Hey Main”');
    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(screen.getByRole('button', {name: 'Learn my wake phrase'}));
    expect(configure).toHaveBeenLastCalledWith({type: 'train', id: 1});
    wake();
    expect(port.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({type: 'wake'}));
    await screen.findByText(/Example 1 of 3/);
    training({id: 1, count: 1});
    await screen.findByText(/Example 2 of 3/);
    training({id: 1, count: 2});
    await screen.findByText(/Example 3 of 3/);
    training({id: 1, count: 3, profile: '1:synthetic'});
    await waitFor(() => expect(configure).toHaveBeenLastCalledWith({
      type: 'configure', name: 'Main', learnedWake: '1:synthetic',
    }));
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
    await screen.findByText('Your pronunciation is learned on this device.');
    fireEvent.click(screen.getByRole('button', {name: 'Forget'}));
    await waitFor(() => expect(configure).toHaveBeenLastCalledWith({type: 'configure', name: 'Main'}));
    expect(JSON.parse(localStorage.getItem('agency:voice:v1:dev-user')!)).not.toHaveProperty('learnedWake');
  });

  it('discards incomplete training and ignores results from a canceled session', async () => {
    const {configure, training} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    renderConversationWorkspace({voiceFirst: true});
    await screen.findByText('Say “Hey Main”');
    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(screen.getByRole('button', {name: 'Learn my wake phrase'}));
    training({id: 1, count: 1});
    fireEvent.click(screen.getByRole('button', {name: 'Cancel training'}));
    expect(configure).toHaveBeenLastCalledWith({type: 'cancel-training'});
    training({id: 1, count: 3, profile: '1:discarded'});
    expect(JSON.parse(localStorage.getItem('agency:voice:v1:dev-user')!)).not.toHaveProperty('learnedWake');
  });

  it('tests the wake phrase locally and keeps the assistant in standby', async () => {
    const {port, wake} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    renderConversationWorkspace({voiceFirst: true});
    await screen.findByText('Say “Hey Main”');
    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(screen.getByRole('button', {name: 'Test wake phrase'}));
    wake();
    expect(await screen.findByText('Wake phrase recognized.')).toBeVisible();
    expect(port.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({type: 'wake'}));
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
    expect(screen.getByText('Say “Hey Main”')).toBeVisible();
    wake();
    await screen.findByText('Listening…');
  });

  it('releases standby on hide and loads the new wake name when the profile changes', async () => {
    const {tracks, configure} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    const client = new QueryClient();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    try {
      render(<QueryClientProvider client={client}><ConversationWorkspace voiceFirst /></QueryClientProvider>);
      await screen.findByText('Say “Hey Main”');
      hidden.mockReturnValue(true);
      fireEvent(document, new Event('visibilitychange'));
      await waitFor(() => expect(tracks[0].stop).toHaveBeenCalledOnce());

      act(() => {
        client.setQueryData(queryKeys.backendMainAgent(), {
          id: 'main-profile-1', agent_id: 'agent-main-1', name: 'Nova',
        });
      });
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
      hidden.mockReturnValue(false);
      fireEvent(document, new Event('visibilitychange'));
      await screen.findByText('Say “Hey Nova”');
      expect(configure).toHaveBeenLastCalledWith({type: 'configure', name: 'Nova'});
    } finally {
      hidden.mockRestore();
    }
  });

  it('updates the voice control from capture, pending turn, and actual reply playback', async () => {
    const {tracks, startSpeech, speak, finishPlayback} = mockLiveVoiceInput();
    const origin = {
      id: 'voice-phase-origin', conversation_id: 'conversation-1', role: 'user',
      message_type: 'user_text', plain_text: 'What is on my schedule?',
      metadata: {input_modality: 'voice', voice_dispatch_status: 'started'},
      created_at: '2026-05-06T00:00:04Z',
    };
    conversationsApi.postAudioMessage.mockResolvedValueOnce({message: origin, stream_url: '/stream'});
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    renderConversationWorkspace({voiceFirst: true});
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));

    const control = screen.getByRole('button', {name: 'Start live voice'});
    const visual = () => control.querySelector('[data-voice-phase]');
    expect(visual()).toHaveAttribute('data-voice-phase', 'idle');
    fireEvent.click(control);
    expect(visual()).toHaveAttribute('data-voice-phase', 'opening');
    await screen.findByText('Listening…');
    expect(visual()).toHaveAttribute('data-voice-phase', 'listening');

    startSpeech();
    expect(screen.getByRole('status')).toHaveTextContent('Hearing you…');
    expect(visual()).toHaveAttribute('data-voice-phase', 'hearing');
    speak(10);
    await screen.findByText('Working. Say “stop” to stop the turn.');
    expect(visual()).toHaveAttribute('data-voice-phase', 'working');

    const reply = {
      ...origin, id: 'voice-phase-reply', role: 'assistant', message_type: 'assistant_text',
      plain_text: 'Your schedule is clear.', metadata: {turn_id: `turn:${origin.id}`},
      created_at: '2026-05-06T00:00:05Z',
    };
    await act(async () => MockEventSource.instances.at(-1)?.emit('message.created', {
      id: 'voice-phase-reply-event', conversation_id: origin.conversation_id,
      event_type: 'message.created', occurred_at: reply.created_at, message: reply,
    }));
    await screen.findByText('Speaking…');
    expect(visual()).toHaveAttribute('data-voice-phase', 'speaking');
    expect(screen.getByRole('button', {name: 'End live voice'})).toBe(control);

    finishPlayback();
    await screen.findByText('Listening…');
    fireEvent.click(control);
    expect(visual()).toHaveAttribute('data-voice-phase', 'idle');
    expect(tracks[0].stop).toHaveBeenCalledOnce();
  });

  it.each(['playing', 'ended'])('uses the local wake once when a replay is %s', async state => {
    const {speak, wake, sources, finishPlayback} = mockLiveVoiceInput();
    localStorage.setItem('agency:voice:v1:dev-user', '{"enabled":true}');
    const {origin} = earlierVoiceWorkflow;
    conversationsApi.listMessages.mockResolvedValue({items: [origin, {
      ...origin, id: 'replay', role: 'assistant', message_type: 'assistant_text',
      plain_text: 'The train leaves on Friday.', metadata: {turn_id: 'turn:' + origin.id},
      created_at: '2026-05-06T00:00:05Z',
    }]});
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    conversationsApi.previewLiveSpeech.mockResolvedValue({decision: 'ignore'});
    renderConversationWorkspace({voiceFirst: true});
    await screen.findByText('Say “Hey Main”');
    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(await screen.findByRole('button', {name: 'Play reply'}));
    await screen.findByText('Speaking…');
    const source = sources.at(-1)!;
    wake();
    if (state === 'ended') finishPlayback();
    speak(1);
    await waitFor(() => expect(conversationsApi.previewLiveSpeech).toHaveBeenCalledWith(
      expect.any(Blob), expect.any(AbortSignal), 'conversation-1', 'replay', true));
    if (state === 'playing') {
      speak(2);
      expect(conversationsApi.previewLiveSpeech.mock.calls.at(-1)?.[4]).toBeFalsy();
    }
    expect(source.stop).not.toHaveBeenCalled();
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
  });

  it('screens speech confirmed just after playback ends and accepts the next ordinary turn', async () => {
    const {speak, finishPlayback} = mockLiveVoiceInput();
    const {origin, queued} = earlierVoiceWorkflow;
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    conversationsApi.postAudioMessage.mockResolvedValue({message: origin, assistant_message: queued});
    renderConversationWorkspace({voiceFirst: true});
    fireEvent.click(await screen.findByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    speak(1);
    await screen.findByText('Speaking…');
    finishPlayback();
    await screen.findByText('Listening…');
    conversationsApi.previewLiveSpeech.mockResolvedValueOnce({decision: 'ignore'});
    speak(2, true);
    await waitFor(() => expect(conversationsApi.previewLiveSpeech).toHaveBeenCalledWith(
      expect.any(Blob), expect.any(AbortSignal), origin.conversation_id, queued.id, false));
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledOnce();
    speak(3);
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(2));
    expect(conversationsApi.previewLiveSpeech).toHaveBeenCalledOnce();
  });

  it.each(['quiet', 'stop'])('keeps a delayed %s scoped to the task that just finished', async decision => {
    const {speak, sources} = mockLiveVoiceInput();
    const origin = {...earlierVoiceWorkflow.origin, metadata: {input_modality: 'voice', voice_dispatch_status: 'started'}};
    conversationsApi.postAudioMessage.mockResolvedValue({message: origin, stream_url: '/stream'});
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    renderConversationWorkspace({voiceFirst: true});
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    speak(1);
    await screen.findByText('Working. Say “stop” to stop the turn.');
    let finish!: (value: {decision: string}) => void;
    conversationsApi.previewLiveSpeech.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    speak(2);
    const reply = {...origin, id: 'finished', role: 'assistant', message_type: 'assistant_text',
      plain_text: 'Your schedule is clear.', metadata: {turn_id: `turn:${origin.id}`}, created_at: '2026-05-06T00:00:05Z'};
    await act(async () => MockEventSource.instances.at(-1)?.emit('message.created', {
      id: 'finished-event', conversation_id: origin.conversation_id,
      event_type: 'message.created', occurred_at: reply.created_at, message: reply,
    }));
    await screen.findByText('Speaking…');
    const speaker = sources.at(-1)!;
    expect(speaker.stop).not.toHaveBeenCalled();
    await act(async () => finish({decision}));
    expect(speaker.stop).toHaveBeenCalledOnce();
    if (decision === 'quiet') expect(conversationsApi.postAudioMessage).toHaveBeenCalledOnce();
    else expect(conversationsApi.postAudioMessage).toHaveBeenLastCalledWith(
      origin.conversation_id, expect.any(File), expect.objectContaining({stopTarget: origin.id}));
  });

  it.each(['ignore', 'quiet', 'request', 'stop', 'late', 'unavailable'])(
    'keeps audio playing while checking overlapping speech (%s)', async decision => {
      const {speak, sources} = mockLiveVoiceInput();
      const {origin, queued} = earlierVoiceWorkflow;
      conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
      conversationsApi.postAudioMessage.mockResolvedValue({message: origin, assistant_message: queued});
      renderConversationWorkspace({voiceFirst: true});
      await screen.findAllByText('Initial assistant reply');
      fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
      await screen.findByText('Listening…');
      speak(1);
      await screen.findByText('Speaking…');
      const source = sources.at(-1)!;
      let finish!: (value: {decision: string; recording_id?: string} | null) => void;
      conversationsApi.previewLiveSpeech.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      speak(2);
      expect(conversationsApi.previewLiveSpeech).toHaveBeenCalledWith(
        expect.any(Blob), expect.any(AbortSignal), origin.conversation_id, queued.id, false);
      expect(source.stop).not.toHaveBeenCalled();
      expect(conversationsApi.postAudioMessage).toHaveBeenCalledOnce();
      expect(screen.getByText('Speaking…')).toBeInTheDocument();
      if (decision === 'late') {
        fireEvent.click(screen.getByRole('button', {name: 'End live voice'}));
        expect(conversationsApi.previewLiveSpeech.mock.calls.at(-1)?.[1].aborted).toBe(true);
      }
      const recordingId = '0123456789abcdef0123456789abcdef';
      await act(async () => finish(decision === 'unavailable' ? null : {
        decision: decision === 'late' ? 'request' : decision, recording_id: recordingId,
      }));
      if (decision === 'ignore' || decision === 'unavailable') {
        expect(source.stop).not.toHaveBeenCalled();
        expect(screen.getByText('Speaking…')).toBeInTheDocument();
      } else {
        expect(source.stop).toHaveBeenCalledOnce();
      }
      const submit = decision === 'request' || decision === 'stop';
      expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(submit ? 2 : 1);
      if (submit) {
        expect(conversationsApi.postAudioMessage).toHaveBeenLastCalledWith(
          origin.conversation_id, expect.any(File), expect.objectContaining({
            recordingId, ...(decision === 'stop' && {stopTarget: origin.id}),
          }));
      }
    },
  );

  it('shows live preview text and discards late preview results when capture ends', async () => {
    const {preview, speak} = mockLiveVoiceInput();
    let finishPreview!: (value: {text: string}) => void;
    conversationsApi.previewLiveSpeech
      .mockResolvedValueOnce({text: 'Partial speech before submission'})
      .mockImplementationOnce(() => new Promise((resolve) => { finishPreview = resolve; }));
    renderConversationWorkspace({voiceFirst: true});
    await waitFor(() => expect(screen.getByRole('button', {name: 'Start live voice'})).toBeEnabled());
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    preview();
    expect(await screen.findByLabelText('Live transcript preview')).toHaveTextContent('Partial speech before submission');
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();

    preview();
    const signal = conversationsApi.previewLiveSpeech.mock.calls[1][1] as AbortSignal;
    fireEvent.click(screen.getByRole('button', {name: 'End live voice'}));
    expect(signal.aborted).toBe(true);
    await act(async () => finishPreview({text: 'Late text from the old microphone session'}));
    expect(screen.queryByLabelText('Live transcript preview')).not.toBeInTheDocument();
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    speak(16);
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledOnce());
  });

  it('keeps the voice-first home quiet until started and provides a real text fallback', async () => {
    const {tracks} = mockLiveVoiceInput();
    const postedMessage = {
      id: 'compact-user-message',
      conversation_id: 'conversation-1',
      role: 'user',
      message_type: 'user_text',
      plain_text: 'Use text now',
      created_at: '2026-05-06T00:00:04Z',
    };
    conversationsApi.postMessage.mockResolvedValueOnce({
      message: postedMessage,
      assistant_message: {...postedMessage, id: 'compact-reply', role: 'assistant', message_type: 'assistant_text', plain_text: 'Typed reply.'},
    });
    renderConversationWorkspace({voiceFirst: true});

    await waitFor(() => expect(screen.getByRole('button', {name: 'Start live voice'})).toBeEnabled());
    expect(screen.getByRole('heading', {name: 'How can I help?'})).toBeInTheDocument();
    expect(screen.queryByText('Listening…')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', {name: 'Message Main'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    expect(screen.getByRole('status')).toHaveTextContent('Starting live voice…');
    await screen.findByText('Listening…');
    fireEvent.click(screen.getByRole('button', {name: 'End live voice'}));
    expect(tracks[0].stop).toHaveBeenCalledOnce();
    expect(screen.queryByText('Listening…')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(screen.getByRole('button', {name: 'Type a message'}));
    const messageInput = await screen.findByRole('textbox', {name: 'Message Main'});
    await waitFor(() => expect(messageInput).toHaveFocus());
    fireEvent.change(messageInput, {target: {value: 'Use text now'}});
    fireEvent.click(screen.getByRole('button', {name: 'Send'}));
    await waitFor(() => expect(conversationsApi.postMessage).toHaveBeenCalledWith(
      'conversation-1', expect.objectContaining({message: expect.objectContaining({plain_text: 'Use text now'})}),
    ));
    expect(await screen.findByText('Typed reply.')).toBeVisible();
  });

  it('shows a delegated approval decision and reason on the voice-first home', async () => {
    renderConversationWorkspace({voiceFirst: true});
    await waitFor(() => expect(MockEventSource.instances).toHaveLength(1));

    const decision = 'Approval granted: Run the catalog workflow (The preview passed validation.)';
    await act(async () => MockEventSource.instances[0].emit('message.created', {
      id: 'delegated-approval-result-event',
      conversation_id: 'conversation-1',
      event_type: 'message.created',
      occurred_at: '2026-05-06T00:00:05Z',
      message: {
        id: 'delegated-approval-result',
        conversation_id: 'conversation-1',
        role: 'assistant',
        message_type: 'approval_result',
        plain_text: decision,
        created_at: '2026-05-06T00:00:05Z',
      },
    }));

    expect(await screen.findByRole('region', {name: 'Approval result'})).toHaveTextContent(decision);
    expect(screen.queryByRole('region', {name: 'Conversation transcript'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(screen.getByRole('button', {name: 'View transcript'}));
    expect(screen.getByRole('region', {name: 'Conversation transcript'})).toHaveTextContent(decision);
  });

  it('finds current and background approval receipts without leaving live voice', async () => {
    const {tracks} = mockLiveVoiceInput();
    const conversation = {
      id: 'conversation-1', status: 'open', channel_type: 'web',
      created_by_user_id: 'dev-user', workspace_id: 'warehouse', updated_at: '2026-05-06T00:00:00Z',
    };
    const inbox = {
      ...conversation, id: 'background-approvals', title: 'Renamed inbox',
      metadata: {source: 'delegated_approval_inbox'},
    };
    const receipt = {
      id: 'earlier-approval', conversation_id: conversation.id, role: 'assistant',
      message_type: 'approval_result', plain_text: 'Earlier delegated approval',
      content: {tool_name: 'Catalog lookup', reason: 'Read-only in this conversation.'},
      metadata: {source: 'delegated_approval', resolved_by: 'main_agent'}, created_at: '2026-05-06T00:00:01Z',
    };
    conversationsApi.listConversations.mockResolvedValue({items: [
      conversation, inbox,
      {...inbox, id: 'another-workspace', workspace_id: 'other-workspace'},
      {...inbox, id: 'another-owner', created_by_user_id: 'other-owner'},
    ]});
    conversationsApi.getConversation.mockResolvedValue(conversation);
    conversationsApi.listMessages.mockImplementation(async (id: string) => ({
      items: id === inbox.id ? [{
        ...receipt, id: 'background-approval', conversation_id: inbox.id, execution_id: 'inventory-run',
        created_at: '2026-05-06T00:00:04Z',
        content: {tool_name: 'Inventory lookup', workflow_name: 'Daily inventory', reason: 'The workflow allows delegated reads.'},
      }] : [receipt, {
        id: 'later-user-turn', conversation_id: conversation.id, role: 'user',
        message_type: 'user_text', plain_text: 'Next request', created_at: '2026-05-06T00:00:02Z',
      }, {
        id: 'later-assistant-reply', conversation_id: conversation.id, role: 'assistant',
        message_type: 'assistant_text', plain_text: 'Done', created_at: '2026-05-06T00:00:03Z',
      }],
    }));

    renderConversationWorkspace({voiceFirst: true});
    await waitFor(() => expect(conversationsApi.listMessages).toHaveBeenCalledWith(conversation.id));
    expect(conversationsApi.listMessages).not.toHaveBeenCalledWith(inbox.id);
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(screen.getByRole('button', {name: 'Approval receipts'}));
    const dialog = await screen.findByRole('dialog', {name: 'Approval receipts'});
    expect(await within(dialog).findByText('Inventory lookup')).toBeVisible();
    expect(within(dialog).getByText('The workflow allows delegated reads.')).toBeVisible();
    expect(within(dialog).getByText('Daily inventory', {exact: false})).toHaveTextContent('Approved by Main Agent');
    expect(within(dialog).getByRole('link', {name: 'View run'})).toHaveAttribute('href', '/runs/inventory-run');
    expect(within(dialog).getByText('Read-only in this conversation.')).toBeVisible();
    expect(conversationsApi.listMessages).not.toHaveBeenCalledWith('another-workspace');
    expect(conversationsApi.listMessages).not.toHaveBeenCalledWith('another-owner');

    fireEvent.click(within(dialog).getByRole('button', {name: 'Close'}));
    expect(screen.getByRole('button', {name: 'End live voice'})).toBeVisible();
    expect(tracks[0].stop).not.toHaveBeenCalled();
    expect(screen.queryByRole('region', {name: 'Conversation transcript'})).not.toBeInTheDocument();
  });

  it.each(['current', 'reopened'])('keeps earlier live work stoppable in a %s conversation', async (session) => {
    const {speak} = mockLiveVoiceInput();
    const older = {id: 'older-working', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Finish the original request', created_at: '2026-05-06T00:00:04Z',
      metadata: {input_modality: 'voice', voice_dispatch_status: 'started'}};
    const newer = {...older, id: 'short-follow-up', plain_text: 'Say red apple', created_at: '2026-05-06T00:00:05Z'};
    const reply = {...newer, id: 'short-follow-up-reply', role: 'assistant', message_type: 'assistant_text',
      plain_text: 'Red apple.', created_at: '2026-05-06T00:00:06Z', metadata: {turn_id: `turn:${newer.id}`}};
    if (session === 'reopened') {
      conversationsApi.listMessages.mockResolvedValue({items: [older, newer, reply]});
    } else {
      conversationsApi.postAudioMessage.mockResolvedValueOnce({message: older, stream_url: '/stream'});
      conversationsApi.postAudioMessage.mockResolvedValueOnce({message: newer, stream_url: '/stream'});
    }
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    renderConversationWorkspace({voiceFirst: true});
    await screen.findAllByText(session === 'reopened' ? reply.plain_text : 'Initial assistant reply');
    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(screen.getByRole('button', {name: 'View transcript'}));
    const transcript = within(screen.getByRole('region', {name: 'Conversation transcript'}));
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    if (session === 'current') {
      await screen.findByText('Listening…');
      speak(10);
      await transcript.findByText(older.plain_text);
      speak(11);
      await transcript.findByText(newer.plain_text);
      expect(screen.getAllByRole('button', {name: 'Stop this turn'})).toHaveLength(2);
      await act(async () => MockEventSource.instances.at(-1)?.emit('message.created', {
        id: 'short-follow-up-event', conversation_id: older.conversation_id, event_type: 'message.created',
        occurred_at: reply.created_at, message: reply,
      }));
      await transcript.findByText(reply.plain_text);
    }
    const stopOlder = await screen.findByRole('button', {name: 'Stop this turn'});
    if (session === 'current') {
      conversationsApi.stopTurn.mockResolvedValue({status: 'stop_requested', turn_id: `turn:${older.id}`});
      fireEvent.click(stopOlder);
      await waitFor(() => expect(conversationsApi.stopTurn).toHaveBeenCalledExactlyOnceWith(older.conversation_id, older.id));
    } else {
      conversationsApi.postAudioMessage.mockResolvedValueOnce({
        message: {...older, id: 'spoken-stop', plain_text: 'Stop.', created_at: '2026-05-06T00:00:07Z'},
        assistant_message: {
          ...reply, id: 'spoken-stop-receipt', plain_text: 'Stop requested.', created_at: '2026-05-06T00:00:08Z',
          metadata: {turn_id: 'turn:spoken-stop', stopped_turn_id: `turn:${older.id}`},
        },
        stopped_turn_id: `turn:${older.id}`,
      });
      await screen.findByText('Working. Say “stop” to stop the turn.');
      speak(12);
      await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledExactlyOnceWith(
        older.conversation_id, expect.any(File), expect.objectContaining({stopTarget: older.id, allowFollowup: true})));
    }
    await waitFor(() => expect(screen.queryByRole('button', {name: 'Stop this turn'})).toBeNull());
    expect(transcript.getByText(reply.plain_text)).toBeInTheDocument();
  });

  const earlierVoiceWorkflow = {
    origin: {
      id: 'earlier-voice', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Run my daily report', metadata: {input_modality: 'voice'},
      created_at: '2026-05-06T00:00:04Z',
    },
    queued: {
      id: 'earlier-queued', conversation_id: 'conversation-1', role: 'system', message_type: 'execution_started',
      execution_id: 'report-run', plain_text: 'Queued daily report.', content: {status: 'queued'},
      metadata: {turn_id: 'turn:earlier-voice', turn_handoff: true}, created_at: '2026-05-06T00:00:05Z',
    },
    completed: {
      id: 'earlier-completed', conversation_id: 'conversation-1', role: 'system', message_type: 'execution_completed',
      execution_id: 'report-run', plain_text: 'Daily report completed.', content: {status: 'completed'},
      metadata: {turn_id: 'turn:earlier-voice'}, created_at: '2026-05-06T00:00:09Z',
    },
  };

  it('plays each delegated review once and drops closed and stale cues', async () => {
    const {speak, finishPlayback, sources} = mockLiveVoiceInput();
    const {origin, queued, completed} = earlierVoiceWorkflow;
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    conversationsApi.postAudioMessage.mockResolvedValueOnce({message: origin, assistant_message: queued});
    renderConversationWorkspace({voiceFirst: true});
    await screen.findAllByText('Initial assistant reply');
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    fireEvent.click(screen.getByLabelText('Voice options'));
    speak(10);
    await screen.findByRole('button', {name: 'Stop playback'});
    expect(conversationsApi.getStreamUrl).toHaveBeenLastCalledWith(origin.conversation_id, queued.id, origin.id);
    const stream = MockEventSource.instances.at(-1)!;
    const announce = (ids: string[], id = origin.id) => stream.emit('voice.workflow_reviews', {
      origin_message_id: id, approval_ids: ids, review_runs: {first: 'child-1', second: 'child-2'},
    });
    await act(async () => announce(['old'], 'someone-else'));
    const review = () => screen.queryByRole('link', {name: 'Review workflow step'});
    expect(review()).toBeNull();
    await act(async () => announce(['first']));
    expect(review()).toHaveAttribute('href', '/runs/child-1');
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledTimes(1);
    finishPlayback();
    await waitFor(() => expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith(
      origin.conversation_id, origin.id, expect.any(AbortSignal), {workflowApprovalId: 'first'}));
    await screen.findByRole('button', {name: 'Stop playback'});
    const first = sources.at(-1)!;
    await act(async () => announce(['first']));
    expect(first.stop).not.toHaveBeenCalled();
    await act(async () => announce(['second']));
    expect(review()).toHaveAttribute('href', '/runs/child-2');
    expect(first.stop).toHaveBeenCalledOnce();
    await waitFor(() => expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith(
      origin.conversation_id, origin.id, expect.any(AbortSignal), {workflowApprovalId: 'second'}));
    await act(async () => stream.emit('message.created', {
      id: 'done', conversation_id: origin.conversation_id, event_type: 'message.created',
      occurred_at: completed.created_at, message: completed,
    }));
    expect(stream.closed).toBe(true);
    await act(async () => announce(['stale']));
    expect(review()).toBeNull();
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledTimes(4);
    expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith(
      origin.conversation_id, completed.id, expect.any(AbortSignal));
  });

  it('speaks an earlier live workflow outcome once the newer reply finishes', async () => {
    const {speak, finishPlayback} = mockLiveVoiceInput();
    const {origin, queued, completed} = earlierVoiceWorkflow;
    const newer = {...origin, id: 'newer-voice', plain_text: 'Say yellow pineapple', created_at: '2026-05-06T00:00:07Z'};
    const reply = {
      ...newer, id: 'newer-reply', role: 'assistant', message_type: 'assistant_text', plain_text: 'Yellow pineapple.',
      metadata: {turn_id: 'turn:newer-voice'}, created_at: '2026-05-06T00:00:08Z',
    };
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    conversationsApi.postAudioMessage.mockResolvedValueOnce({message: origin, assistant_message: queued});
    conversationsApi.postAudioMessage.mockResolvedValueOnce({message: newer, assistant_message: reply});
    renderConversationWorkspace({voiceFirst: true});

    await screen.findAllByText('Initial assistant reply');
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    fireEvent.click(screen.getByLabelText('Voice options'));
    speak(10);
    await screen.findByRole('button', {name: 'Stop playback'});
    expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith(origin.conversation_id, queued.id, expect.any(AbortSignal));
    finishPlayback();
    speak(11);
    await waitFor(() => expect(conversationsApi.getMessageSpeech)
      .toHaveBeenLastCalledWith(origin.conversation_id, reply.id, expect.any(AbortSignal)));
    await screen.findByRole('button', {name: 'Stop playback'});
    expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith(origin.conversation_id, reply.id, expect.any(AbortSignal));

    const publishCompletion = () => MockEventSource.instances.at(-1)?.emit('message.created', {
      id: `event-${completed.id}`, conversation_id: origin.conversation_id, message: completed,
      event_type: 'message.created', occurred_at: completed.created_at,
    });
    await act(async () => publishCompletion());
    await screen.findByText(completed.plain_text);
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledTimes(2);
    finishPlayback();
    await waitFor(() => expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith(
      origin.conversation_id, completed.id, expect.any(AbortSignal)));
    await screen.findByRole('button', {name: 'Stop playback'});
    finishPlayback();
    await act(async () => publishCompletion());
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledTimes(3);
  });

  it('replays a saved voice workflow outcome on demand after a newer typed request', async () => {
    mockLiveVoiceInput();
    const {origin, completed} = earlierVoiceWorkflow;
    const typed = {...origin, id: 'typed-request', plain_text: 'Summarize the queue', metadata: {}, created_at: '2026-05-06T00:00:06Z'};
    const otherOutcome = {
      ...completed, id: 'typed-outcome', execution_id: 'other-run', plain_text: 'Other run completed.',
      metadata: {turn_id: 'turn:typed-request'},
    };
    conversationsApi.listMessages.mockResolvedValue({items: [origin, typed, completed, otherOutcome]});
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());
    renderConversationWorkspace();

    const playOutcome = await screen.findByRole('button', {name: 'Play outcome'});
    expect(conversationsApi.getMessageSpeech).not.toHaveBeenCalled();
    fireEvent.click(playOutcome);
    await screen.findByRole('button', {name: 'Stop playback'});
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledExactlyOnceWith(
      origin.conversation_id, completed.id, expect.any(AbortSignal));
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
    expect(conversationsApi.postMessage).not.toHaveBeenCalled();
  });

  it('targets the exact stored voice review when the user reconnects and speaks Stop', async () => {
    const {speak} = mockLiveVoiceInput();
    const prior = {
      id: 'saved-origin', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Read my scratch file', metadata: {input_modality: 'voice'},
      created_at: '2026-05-06T00:00:04Z',
    };
    const review = {
      id: 'saved-review', conversation_id: prior.conversation_id, role: 'assistant', message_type: 'approval_request',
      approval_request_id: 'exact-review', plain_text: 'Review the scratch read',
      created_at: '2026-05-06T00:00:05Z', metadata: {turn_id: 'turn:saved-origin'},
    };
    const approval = {
      id: review.approval_request_id, approval_type: 'tool_execute', status: 'pending', target_type: 'tool',
      target_id: 'agency.command.run', conversation_id: prior.conversation_id, origin_message_id: prior.id,
      summary: review.plain_text, proposed_payload: {}, created_at: review.created_at, updated_at: review.created_at,
    };
    conversationsApi.listMessages.mockResolvedValue({items: [prior, review]});
    conversationsApi.listApprovalRequests.mockResolvedValue({items: [
      {...approval, id: 'different-review', origin_message_id: 'older-typed-origin', summary: 'Unrelated review'},
      approval,
    ]});
    conversationsApi.postAudioMessage.mockResolvedValueOnce({
      message: {...prior, id: 'new-stop', plain_text: 'Stop'}, stopped_turn_id: 'turn:saved-origin',
    });
    renderConversationWorkspace({voiceFirst: true});

    await screen.findAllByText(prior.plain_text);
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Review pending. Say “stop” to cancel it.');
    expect(conversationsApi.getMessageSpeech).not.toHaveBeenCalled();
    speak(10);
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledWith(
      'conversation-1', expect.any(File), {
        recordingId: expect.stringMatching(/^[a-f0-9]{32}$/), stopTarget: prior.id, allowFollowup: true,
        routeTranscript: expect.any(Function),
      }));
    expect(conversationsApi.approveApprovalRequest).not.toHaveBeenCalled();
  });

  it.each(['send', 'discard', 'retry'])('handles a queued live follow-up when asked to %s', async (action) => {
    const first = {
      id: 'first-live', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'First live request', created_at: '2026-05-06T00:00:04.000Z',
    };
    const second = {...first, id: 'second-live', plain_text: 'Read only Oak'};
    const accepted = {message: first, stream_url: '/conversations/conversation-1/stream?after=first-live'};
    let acknowledge!: (receipt: typeof accepted) => void;
    let rejectFirst!: (error: ApiError) => void;
    conversationsApi.postAudioMessage.mockImplementationOnce(() => new Promise((resolve, reject) => {
      acknowledge = resolve;
      rejectFirst = reject;
    }));
    if (action === 'retry') {
      conversationsApi.postAudioMessage.mockResolvedValueOnce(accepted);
    }
    if (action !== 'discard') {
      conversationsApi.postAudioMessage.mockResolvedValueOnce({message: second, stopped_turn_id: 'turn:first-live'});
    }

    const {tracks, speak} = mockLiveVoiceInput();

    renderConversationWorkspace({voiceFirst: true});
    await screen.findAllByText('Initial assistant reply');
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    speak(10);
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1));
    speak(11);
    await screen.findByText('Follow-up queued.');
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1);
    if (action === 'discard') {
      fireEvent.click(screen.getByRole('button', {name: 'End live voice'}));
      expect(screen.queryByText('Follow-up queued.')).toBeNull();
      expect(tracks[0].stop).toHaveBeenCalledOnce();
    }
    if (action === 'retry') {
      await act(async () => rejectFirst(new ApiError({
        status: 503, code: 'VOICE_TRANSCRIPTION_UNAVAILABLE', message: 'Unavailable',
      })));
      await screen.findByText('Follow-up queued. Retry the previous recording to continue.');
      expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole('button', {name: 'Retry recording'}));
    } else {
      await act(async () => acknowledge(accepted));
    }
    await screen.findAllByText('First live request');
    if (action !== 'discard') {
      await waitFor(() => expect(conversationsApi.postAudioMessage)
        .toHaveBeenCalledTimes(action === 'retry' ? 3 : 2));
      const uploads = conversationsApi.postAudioMessage.mock.calls;
      expect(uploads).toHaveLength(action === 'retry' ? 3 : 2);
      const [firstUpload] = uploads;
      const followupUpload = uploads.at(-1)!;
      expect(firstUpload[2].stopTarget).toBeUndefined();
      if (action === 'retry') expect(uploads[1]).toEqual([
        firstUpload[0], firstUpload[1], {...firstUpload[2], routeTranscript: expect.any(Function)},
      ]);
      expect(followupUpload).toEqual(['conversation-1', expect.any(File), {
        recordingId: expect.stringMatching(/^[a-f0-9]{32}$/), stopTarget: first.id, allowFollowup: true,
        routeTranscript: expect.any(Function),
      }]);
      expect(followupUpload[2].recordingId).not.toBe(firstUpload[2].recordingId);
    } else {
      expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1);
    }
  });

  it('retains several live follow-ups in order and reports when a recording exceeds the queue', async () => {
    const {speak} = mockLiveVoiceInput();
    const receipts = ['Initial live utterance', 'First follow-up', 'Second follow-up', 'Third follow-up', 'Repeated request']
      .map((plain_text, index) => {
        const id = `voice-burst-${index}`;
        return {
          message: {id, conversation_id: 'conversation-1', role: 'user', message_type: 'user_text', plain_text,
            metadata: {input_modality: 'voice'}, created_at: `2026-05-06T00:00:0${index + 4}Z`},
          stream_url: `/stream?after=${id}`,
        };
      });
    let acceptFirst!: (value: typeof receipts[number]) => void;
    conversationsApi.postAudioMessage.mockImplementationOnce(() => new Promise((resolve) => { acceptFirst = resolve; }));
    for (const receipt of receipts.slice(1)) conversationsApi.postAudioMessage.mockResolvedValueOnce(receipt);

    renderConversationWorkspace({voiceFirst: true});
    await screen.findAllByText('Initial assistant reply');
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    speak(10);
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1));
    for (const sample of [11, 12, 13, 14]) speak(sample);
    await screen.findByText('3 follow-ups queued.');
    await screen.findByText('The voice queue was full. Repeat your last recording when a slot is available.');
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1);

    await act(async () => acceptFirst(receipts[0]));
    await screen.findAllByText('Third follow-up');
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(4);
    speak(15);
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(5));
    expect(screen.queryByText(/The voice queue was full/)).toBeNull();
    const uploads = conversationsApi.postAudioMessage.mock.calls;
    await act(async () => {
      const samples = await Promise.all(uploads.map(([, file]) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => resolve(new DataView(reader.result as ArrayBuffer).getInt16(44, true));
        reader.readAsArrayBuffer(file);
      })));
      expect(samples).toEqual([10, 11, 12, 13, 15]);
    });
    expect(new Set(uploads.map(([, , identity]) => identity.recordingId)).size).toBe(5);
    expect(uploads.map(([, , identity]) => identity.stopTarget)).toEqual([
      undefined, receipts[0].message.id, receipts[1].message.id, receipts[2].message.id, receipts[3].message.id,
    ]);
    expect(uploads.slice(1).every(([, , identity]) => identity.allowFollowup)).toBe(true);
  });

  it('keeps the live queue moving after a recording is rejected before creating a turn', async () => {
    const {speak, finishPlayback} = mockLiveVoiceInput();
    const failure = 'No speech was detected in the recording.';
    let rejectRecording!: (error: ApiError) => void;
    const origin = {
      id: 'followup-after-no-speech', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Say blueberry', metadata: {input_modality: 'voice'}, created_at: '2026-05-06T00:00:04Z',
    };
    const answer = {
      ...origin, id: 'answer-after-no-speech', role: 'assistant', message_type: 'assistant_text', plain_text: 'Blueberry.',
      metadata: {turn_id: `turn:${origin.id}`}, created_at: '2026-05-06T00:00:05Z',
    };
    conversationsApi.postAudioMessage.mockImplementationOnce(() => new Promise((_resolve, reject) => {
      rejectRecording = reject;
    }));
    conversationsApi.postAudioMessage.mockResolvedValueOnce({message: origin, assistant_message: answer});
    conversationsApi.postAudioMessage.mockResolvedValueOnce({
      message: {...origin, id: 'next-recording', plain_text: 'Say red apple', created_at: '2026-05-06T00:00:06Z'},
    });
    conversationsApi.getMessageSpeech.mockImplementation(async () => speechFile());

    renderConversationWorkspace({voiceFirst: true});
    await screen.findAllByText('Initial assistant reply');
    fireEvent.click(screen.getByRole('button', {name: 'Start live voice'}));
    await screen.findByText('Listening…');
    speak(10);
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1));
    speak(11);
    await screen.findByText('Follow-up queued.');
    await act(async () => rejectRecording(new ApiError({status: 422, code: 'VOICE_NO_SPEECH', message: failure})));
    await waitFor(() => expect(conversationsApi.getMessageSpeech).toHaveBeenCalledExactlyOnceWith(
      origin.conversation_id, answer.id, expect.any(AbortSignal)));
    expect(screen.getByRole('alert')).toHaveTextContent(`${failure} Repeat that request or type it.`);
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(2);
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledExactlyOnceWith(
      origin.conversation_id, answer.id, expect.any(AbortSignal));

    finishPlayback();
    speak(12);
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(3));
    expect(screen.queryByText(/No speech was detected/)).toBeNull();
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(3);
  });

  it('attaches a recording in Voice only after opening the message input', async () => {
    const message = {id: 'voice-note', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Recorded request', created_at: '2026-05-06T00:00:03.000Z'};
    conversationsApi.postAudioMessage.mockResolvedValue({message});
    const view = renderConversationWorkspace({voiceFirst: true});
    await waitFor(() => expect(screen.getByRole('button', {name: 'Start live voice'})).toBeEnabled());
    expect(screen.queryByRole('button', {name: 'Attach document or audio'})).toBeNull();
    fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(screen.getByRole('button', {name: 'Type a message'}));
    const attach = screen.getByRole('button', {name: 'Attach document or audio'});
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.accept).toContain('audio/*');
    const open = vi.spyOn(input, 'click');
    fireEvent.click(attach);
    expect(open).toHaveBeenCalledOnce();
    const note = new File(['synthetic audio'], 'note.wav', {type: 'audio/wav'});
    fireEvent.change(input, {target: {files: [note]}});
    expect(await screen.findByText('note.wav')).toBeVisible();
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Send'}));
    await waitFor(() => expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1));
    expect(conversationsApi.postAudioMessage.mock.calls[0].slice(0, 2)).toEqual(['conversation-1', note]);
    await waitFor(() => expect(screen.queryByText('note.wav')).toBeNull());
  });

  it('lets a typed draft take over after an attached recording is rejected', async () => {
    conversationsApi.postAudioMessage.mockRejectedValue(new ApiError({status: 422, code: 'VOICE_NO_SPEECH',
      message: 'No speech was detected in the recording.'}));
    conversationsApi.postMessage.mockResolvedValue({message: {
      id: 'typed-fallback', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Send my typed request', created_at: '2026-05-06T00:00:03.000Z',
    }});
    const view = renderConversationWorkspace();
    await screen.findByText('Initial assistant reply');
    fireEvent.change(screen.getByRole('textbox', {name: 'Message Main'}), {target: {value: 'Send my typed request'}});
    const fileInput = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {target: {files: [new File(['silence'], 'silence.wav', {type: 'audio/wav'})]}});
    fireEvent.click(screen.getByRole('button', {name: 'Send'}));
    await screen.findByText('No speech was detected in the recording. Try a new recording or type your message.');
    expect(screen.queryByRole('button', {name: 'Remove audio attachment'})).toBeNull();
    expect(screen.getByRole('textbox', {name: 'Message Main'})).toHaveValue('Send my typed request');
    fireEvent.click(screen.getByRole('button', {name: 'Send'}));
    await waitFor(() => expect(conversationsApi.postMessage).toHaveBeenCalledWith('conversation-1', expect.objectContaining({
      message: expect.objectContaining({plain_text: 'Send my typed request'}),
    })));
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(1);
  });

  it('keeps a recording for retry after recognizer failure and replays a failed spoken reply', async () => {
    const message = {id: 'voice-recovery', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Recovered voice input', created_at: '2026-05-06T00:00:03.000Z'};
    const reply = {...message, id: 'speech-recovery', role: 'assistant', message_type: 'assistant_text',
      plain_text: 'Saved reply', metadata: {turn_id: 'turn:voice-recovery'}, created_at: '2026-05-06T00:00:04.000Z'};
    const unavailable = new ApiError({
      status: 503, code: 'VOICE_TRANSCRIPTION_UNAVAILABLE',
      message: 'Run ./agency voice-setup to install the local English speech model.',
    });
    conversationsApi.postAudioMessage.mockRejectedValueOnce(unavailable).mockResolvedValue({message, assistant_message: reply});
    const start = vi.fn();
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      decodeAudioData = vi.fn().mockResolvedValue({});
      createBufferSource = vi.fn(() => ({connect: vi.fn(), disconnect: vi.fn(), start, stop: vi.fn()}));
    });
    conversationsApi.getMessageSpeech.mockRejectedValueOnce(new ApiError({status: 503, message: 'Unavailable'}))
      .mockImplementation(async () => speechFile());
    const view = renderConversationWorkspace();
    await screen.findByText('Initial assistant reply');
    const fileInput = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {target: {files: [new File(['audio fixture'], 'note.wav', {type: 'audio/wav'})]}});
    fireEvent.click(screen.getByRole('button', {name: 'Send'}));
    await screen.findByText('Run ./agency voice-setup to install the local English speech model. Retry the recording or type your message.');
    fireEvent.click(await screen.findByRole('button', {name: 'Retry recording'}));
    await screen.findByText('Spoken playback is unavailable. You can read the reply or try playing it again.');
    expect(screen.getByText('Saved reply')).toBeVisible();
    const [firstUpload, retryUpload] = conversationsApi.postAudioMessage.mock.calls;
    expect(retryUpload).toEqual(firstUpload);
    expect(conversationsApi.postAudioMessage).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', {name: 'Play reply'}));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    expect(conversationsApi.getMessageSpeech.mock.calls.map(([conversationId, messageId]) =>
      [conversationId, messageId])).toEqual([['conversation-1', reply.id], ['conversation-1', reply.id]]);
  });

  it.each([
    {surface: 'chat', voiceFirst: false, spell: false},
    {surface: 'Voice options', voiceFirst: true, spell: false},
    {surface: 'chat spelling', voiceFirst: false, spell: true},
    {surface: 'Voice options spelling', voiceFirst: true, spell: true},
  ])('stops an open PCM reply from $surface without fetching a file retry', async ({voiceFirst, spell}) => {
    const message = {id: 'voice-stop-input', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Read the saved reply', metadata: {input_modality: 'voice'}, created_at: '2026-05-06T00:00:03.000Z'};
    const reply = {...message, id: 'voice-stop-reply', role: 'assistant', message_type: 'assistant_text',
      plain_text: 'Saved reply', metadata: {turn_id: `turn:${message.id}`}, created_at: '2026-05-06T00:00:04.000Z'};
    conversationsApi.listMessages.mockResolvedValue({items: [message, reply]});
    const start = vi.fn();
    const stop = vi.fn();
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      currentTime = 1;
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      createBuffer = (_channels: number, length: number, rate: number) => ({
        getChannelData: () => new Float32Array(length), duration: length / rate,
      });
      createBufferSource = () => ({connect: vi.fn(), disconnect: vi.fn(), start, stop});
    });
    const cancel = vi.fn();
    const stream = new ReadableStream({start(controller) { controller.enqueue(new Uint8Array(32)); }, cancel});
    conversationsApi.getMessageSpeech.mockResolvedValue(new Response(stream, {headers: {
      'content-type': 'audio/pcm', 'x-agency-audio-sample-rate': '16000', 'x-agency-audio-completion': 'sentinel-v1',
    }}));
    renderConversationWorkspace({voiceFirst});
    if (voiceFirst) fireEvent.click(screen.getByLabelText('Voice options'));
    fireEvent.click(await screen.findByRole('button', {name: spell ? 'Spell reply' : 'Play reply'}));
    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('button', {name: 'Stop playback'}));
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', {name: 'Play reply'})).toBeVisible();
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledExactlyOnceWith(
      'conversation-1', reply.id, expect.any(AbortSignal), ...(spell ? ['spell'] : []));
    expect(conversationsApi.postAudioMessage).not.toHaveBeenCalled();
  });

  it('replaces a spoken progress request with scoped workflow queue and completion notices', async () => {
    const origin = {
      id: 'voice-workflow', conversation_id: 'conversation-1', role: 'user', message_type: 'user_text',
      plain_text: 'Run my daily report', metadata: {input_modality: 'voice'}, created_at: new Date().toISOString(),
    };
    const queued = {
      id: 'voice-workflow-queued', conversation_id: 'conversation-1', role: 'system',
      message_type: 'execution_started', execution_id: 'report-run', plain_text: 'Queued daily report.',
      content: {status: 'queued'}, metadata: {turn_id: 'turn:voice-workflow', turn_handoff: true},
      created_at: new Date(Date.now() + 6000).toISOString(),
    };
    const completed = {
      ...queued, id: 'voice-workflow-completed', message_type: 'execution_completed',
      plain_text: 'Daily report completed.', content: {status: 'completed', final_output: {rows: 6}},
      created_at: new Date(Date.now() + 7000).toISOString(),
    };
    vi.stubGlobal('AudioContext', class {
      state = 'running';
      close = vi.fn().mockResolvedValue(undefined);
      decodeAudioData = vi.fn().mockResolvedValue({});
      createBufferSource = vi.fn(() => ({connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn()}));
    });
    let progressSignal: AbortSignal | undefined;
    conversationsApi.getMessageSpeech.mockImplementation((_conversationId, _id, signal, progress) => {
      if (!progress) return Promise.resolve(speechFile());
      progressSignal = signal;
      return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), {once: true}));
    });
    conversationsApi.postAudioMessage.mockResolvedValue({message: origin, stream_url: '/stream'});
    const view = renderConversationWorkspace();
    await screen.findByText('Initial assistant reply');
    const previous = await conversationsApi.listMessages('conversation-1');
    conversationsApi.listMessages.mockResolvedValue({items: [...previous.items, origin]});
    const fileInput = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {target: {files: [new File(['audio fixture'], 'message.wav', {type: 'audio/wav'})]}});
    vi.useFakeTimers();
    await act(async () => fireEvent.click(screen.getByRole('button', {name: 'Send'})));
    await act(async () => vi.advanceTimersByTimeAsync(4000));
    expect(conversationsApi.getMessageSpeech.mock.calls).toEqual([
      ['conversation-1', origin.id, expect.any(AbortSignal), 'received'],
    ]);

    const publish = (message: typeof queued | typeof completed) => MockEventSource.instances.at(-1)?.emit('message.created', {
      id: `event-${message.id}`, conversation_id: message.conversation_id,
      event_type: 'message.created', occurred_at: message.created_at, message,
    });
    await act(async () => publish({...queued, id: 'other-run-queued', metadata: {...queued.metadata, turn_id: 'turn:other'}}));
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledTimes(1);
    await act(async () => publish(queued));
    expect(progressSignal?.aborted).toBe(true);
    expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith('conversation-1', queued.id, expect.any(AbortSignal));
    expect(screen.getByRole('textbox', {name: 'Message Main'})).not.toBeDisabled();
    await act(async () => publish(completed));
    await act(async () => publish(completed));
    expect(conversationsApi.getMessageSpeech).toHaveBeenCalledTimes(3);
    expect(conversationsApi.getMessageSpeech).toHaveBeenLastCalledWith('conversation-1', completed.id, expect.any(AbortSignal));
  });

  it('attaches chat uploads to the conversation files drawer scope', async () => {
    conversationsApi.postMessage.mockResolvedValue({
      message: {
        id: 'message-upload',
        conversation_id: 'conversation-1',
        role: 'user',
        message_type: 'user_text',
        plain_text: 'Uploaded document "brief.pdf" into memory as 2 chunks (document-1).',
        content: {text: 'Uploaded document "brief.pdf" into memory as 2 chunks (document-1).'},
        created_at: '2026-05-06T00:00:03.000Z',
      },
    });

    const view = renderConversationWorkspace();

    await waitFor(() => {
      expect(conversationsApi.getConversation).toHaveBeenCalledWith('conversation-1');
    });

    const fileInput = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['hello'], 'brief.pdf', {type: 'application/pdf'});
    fireEvent.change(fileInput, {target: {files: [file]}});
    fireEvent.click(screen.getByRole('button', {name: 'Save for retrieval'}));
    fireEvent.click(screen.getByRole('button', {name: 'Send'}));

    await waitFor(() => {
      expect(documentsApi.ingestDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          file,
          scope: 'conversation',
          conversationId: 'conversation-1',
          agentId: 'agent-main-1',
          tags: ['chat-upload', 'assistant', 'conversation:conversation-1'],
          autoIntelligence: true,
          allowScopeSuggestion: false,
          allowAgentSuggestion: false,
          purpose: 'conversation',
          uploadMode: 'vector',
        })
      );
    });
    await waitFor(() => {
      expect(screen.getAllByText('Conversation files').length).toBeGreaterThan(0);
    });
  });

  it('renders history controls and reopens a previous conversation from history', async () => {
    conversationsApi.getConversation.mockImplementation(async (conversationId: string) => {
      if (conversationId === 'conversation-2') {
        return {
          id: 'conversation-2',
          title: 'Earlier Conversation',
          status: 'open',
          channel_type: 'web',
          created_at: '2026-05-05T00:00:00.000Z',
          updated_at: '2026-05-05T00:30:00.000Z',
        };
      }

      return {
        id: 'conversation-1',
        title: 'Reconnect Test',
        status: 'open',
        channel_type: 'web',
        created_at: '2026-05-06T00:00:00.000Z',
        updated_at: '2026-05-06T00:00:00.000Z',
      };
    });
    conversationsApi.listMessages.mockImplementation(async (conversationId: string) => {
      if (conversationId === 'conversation-2') {
        return {
          items: [
            {
              id: 'message-old-1',
              conversation_id: 'conversation-2',
              role: 'assistant',
              message_type: 'assistant_text',
              plain_text: 'Previous conversation restored',
              content: {text: 'Previous conversation restored'},
              created_at: '2026-05-05T00:10:00.000Z',
            },
          ],
        };
      }

      return {
        items: [
          {
            id: 'message-1',
            conversation_id: 'conversation-1',
            role: 'user',
            message_type: 'user_text',
            plain_text: 'Initial user message',
            content: {text: 'Initial user message'},
            created_at: '2026-05-06T00:00:00.000Z',
          },
          {
            id: 'message-2',
            conversation_id: 'conversation-1',
            role: 'assistant',
            message_type: 'assistant_text',
            plain_text: 'Initial assistant reply',
            content: {text: 'Initial assistant reply'},
            created_at: '2026-05-06T00:00:01.000Z',
          },
        ],
      };
    });

    renderConversationWorkspace();

    expect(await screen.findByText('Conversation history')).toBeInTheDocument();
    expect(screen.getByRole('button', {name: 'New conversation'})).toBeInTheDocument();
    expect(await screen.findByRole('button', {name: 'Earlier Conversation'})).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', {name: 'Earlier Conversation'}));

    await waitFor(() => {
      expect(conversationsApi.getConversation).toHaveBeenCalledWith('conversation-2');
    });
    expect(await screen.findByText('Previous conversation restored')).toBeInTheDocument();
  });

  it('starts a fresh draft when creating a new conversation from the assistant page', async () => {
    renderConversationWorkspace();

    expect(await screen.findByText('Initial assistant reply')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', {name: 'New conversation'}));

    await waitFor(() => {
      expect(screen.getByText('Conversation will be created on first message')).toBeInTheDocument();
    });
    expect(screen.queryByText('Initial assistant reply')).not.toBeInTheDocument();
    expect(window.localStorage.getItem('agency.active_conversation_id')).toBeNull();
  });

  it('silently clears a stale active conversation after the backend removes it', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {
    });
    conversationsApi.getConversation.mockRejectedValueOnce(
      new ApiError({status: 404, message: 'Conversation not found'})
    );

    renderConversationWorkspace();

    await waitFor(() => {
      expect(window.localStorage.getItem('agency.active_conversation_id')).toBeNull();
    });
    expect(consoleError).not.toHaveBeenCalledWith(
      'Failed to restore active conversation',
      expect.any(ApiError)
    );
    expect(conversationsApi.listMessages).not.toHaveBeenCalled();
    expect(conversationsApi.listApprovalRequests).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('explains when the context meter uses a summary while retaining the transcript', async () => {
    conversationsApi.getContextUsage.mockResolvedValue({
      message_count: 48, summarized_message_count: 36, prompt_message_count: 13,
      estimated_context_tokens: 2000, context_window: 10000, usage_percent: 20,
      status: 'normal', compact_recommended: false,
    });
    renderConversationWorkspace();
    expect(await screen.findByLabelText(/36 earlier messages are summarized. Your full chat is saved./)).toBeInTheDocument();
    expect(conversationsApi.compactConversation).not.toHaveBeenCalled();
  });

  it('previews and saves compact packs from the conversation header', async () => {
    conversationsApi.listCompactPacks.mockResolvedValue({
      items: [
        {
          id: 'memory-pack-1',
          scope: 'conversation',
          content: 'Saved compact pack content',
          summary: 'Saved handoff pack',
          tags: ['context_pack', 'conversation', 'handoff'],
          sensitive: false,
          conversation_id: 'conversation-1',
          memory_type: 'context_pack',
          status: 'active',
          metadata: {mode: 'handoff'},
        },
      ],
    });
    conversationsApi.compactConversation
      .mockResolvedValueOnce({
        status: 'preview',
        memory_id: null,
        mode: 'handoff',
        format: 'markdown',
        scope: 'conversation',
        source_range: 'full',
        content: 'Preview context pack',
        summary: 'Preview pack',
        structured: {},
        source_message_count: 2,
        estimated_source_tokens: 120,
        estimated_compact_tokens: 80,
        sensitive: false,
        warnings: [],
        progress: {completed_steps: 6, failed_steps: 0, events: []},
      })
      .mockResolvedValueOnce({
        status: 'created',
        memory_id: 'memory-pack-2',
        mode: 'handoff',
        format: 'markdown',
        scope: 'conversation',
        source_range: 'full',
        content: 'Saved context pack',
        summary: 'Saved pack',
        structured: {},
        source_message_count: 2,
        estimated_source_tokens: 120,
        estimated_compact_tokens: 80,
        sensitive: false,
        warnings: [],
        progress: {completed_steps: 7, failed_steps: 0, events: []},
      });

    renderConversationWorkspace();

    expect(await screen.findByText('Initial assistant reply')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Compact'}));

    expect(await screen.findByText('Compact conversation')).toBeInTheDocument();
    expect(await screen.findByText('Saved handoff pack')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', {name: 'Create workflow'}));

    await waitFor(() => {
      expect(workflowsApi.createWorkflow).toHaveBeenCalledWith(
        expect.objectContaining({
          metadata: expect.objectContaining({
            created_from: 'context_pack',
            context_pack_id: 'memory-pack-1',
          }),
          task_definitions: [
            expect.objectContaining({
              instructions: expect.stringContaining('Saved compact pack content'),
            }),
          ],
        })
      );
    });
    expect(pushMock).toHaveBeenCalledWith('/workflows/workflow-from-pack');

    fireEvent.click(screen.getByRole('button', {name: 'Preview'}));

    await waitFor(() => {
      expect(conversationsApi.compactConversation).toHaveBeenCalledWith(
        'conversation-1',
        expect.objectContaining({
          mode: 'handoff',
          token_budget: 1200,
          source_range: 'full',
          persist: false,
        })
      );
    });
    expect(await screen.findByText('Preview context pack')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Save to memory'));
    fireEvent.click(screen.getByRole('button', {name: 'Save pack'}));

    await waitFor(() => {
      expect(conversationsApi.compactConversation).toHaveBeenLastCalledWith(
        'conversation-1',
        expect.objectContaining({
          persist: true,
          supersede_previous: true,
        })
      );
    });
    expect(await screen.findByText('Saved context pack')).toBeInTheDocument();
  });

  it('runs linked workflows with the native-first adapter selection', async () => {
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-1',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'tool_result',
          plain_text: 'Workflow ready',
          content: {
            tool_name: 'create_workflow',
            result: {
              workflow_id: 'workflow-1',
            },
          },
          created_at: '2026-05-06T00:00:00.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    const runButtons = await screen.findAllByRole('button', {name: 'Run workflow (native)'});
    fireEvent.click(runButtons[0]);

    await waitFor(() => {
      expect(workflowsApi.getWorkflow).toHaveBeenCalledWith('workflow-1');
    });
    await waitFor(() => {
      expect(runsApi.executeWorkflow).toHaveBeenCalledWith('workflow-1', 'native', 'local');
    });
    expect(pushMock).toHaveBeenCalledWith('/runs/run-1');
  });

  it('renders approval payload inspection and generated workflow diffs', async () => {
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-proposal',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'workflow_update_proposal',
          approval_request_id: 'approval-1',
          plain_text: 'Review this workflow update.',
          content: {
            workflow: {
              id: 'workflow-1',
              name: 'Workflow One',
              version: '0.2.0',
              revision: 2,
            },
          },
          created_at: '2026-05-06T00:00:00.000Z',
        },
      ],
    });
    conversationsApi.listApprovalRequests.mockResolvedValue({
      items: [
        {
          id: 'approval-1',
          approval_type: 'workflow_update',
          status: 'pending',
          target_type: 'workflow',
          target_id: 'workflow-1',
          requested_by_agent_id: 'agent-main-1',
          conversation_id: 'conversation-1',
          origin_message_id: 'message-proposal',
          summary: 'Update Workflow One',
          diff_summary: 'Changes workflow description and task list.',
          proposed_payload: {
            workflow: {
              id: 'workflow-1',
              name: 'Workflow One',
              description: 'New description',
              metadata: {main_agent_monitoring: {enabled: false}},
              entrypoint: 'task-1',
              default_runtime_adapter_id: 'native',
              agent_definitions: [],
              task_definitions: [{id: 'task-1', name: 'Task One'}],
              tool_definitions: [],
            },
          },
          metadata: {
            action: 'workflow_update',
            generated_by: 'main-agent',
          },
          created_at: '2026-05-06T00:00:00.000Z',
          updated_at: '2026-05-06T00:00:00.000Z',
        },
      ],
    });
    workflowsApi.getWorkflow.mockResolvedValue({
      id: 'workflow-1',
      name: 'Workflow One',
      description: 'Old description',
      metadata: {main_agent_monitoring: {enabled: true}},
      monitoring: {status: 'healthy', pending_reviews: 9},
      runtime_governance: {controls: {require_approval: true}},
      entrypoint: 'task-1',
      default_runtime_adapter_id: 'crewai',
      agent_definitions: [],
      task_definitions: [],
      tool_definitions: [],
    });

    renderConversationWorkspace();

    await waitFor(() => {
      expect(screen.getByText('Workflow update proposal')).toBeInTheDocument();
    });
    const proposalSection = screen
      .getByText('Workflow update proposal')
      .closest('div.space-y-1\\.5');
    expect(proposalSection).not.toBeNull();
    fireEvent.click(
      within(proposalSection as HTMLElement).getByRole('button', {name: 'Show details'})
    );
    expect(await screen.findByText('Detailed Generated Diff')).toBeInTheDocument();
    expect(screen.getAllByText('Full Proposed Payload').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Approval Metadata').length).toBeGreaterThan(0);
    expect(screen.getByText('description')).toBeInTheDocument();
    expect(screen.queryByText('monitoring', {exact: true})).not.toBeInTheDocument();
    expect(screen.queryByText('runtime_governance', {exact: true})).not.toBeInTheDocument();
    expect(screen.getByText('metadata.main_agent_monitoring.enabled')).toBeInTheDocument();
    expect(screen.getAllByText(/Old description -> New description/).length).toBeGreaterThan(0);
    expect(screen.getByText('default_runtime_adapter_id')).toBeInTheDocument();
    expect(screen.getAllByText(/crewai -> native/).length).toBeGreaterThan(0);
    expect(screen.getByText('task_definitions[task-1]')).toBeInTheDocument();
    expect(screen.getAllByText(/generated_by/).length).toBeGreaterThan(0);
  });

  it('does not render the visible workflows panel in the simplified chat shell', async () => {
    renderConversationWorkspace();

    expect(await screen.findByText('Conversation history')).toBeInTheDocument();
    expect(workflowsApi.listWorkflows).not.toHaveBeenCalled();
    expect(screen.queryByText('Accessible workflows')).not.toBeInTheDocument();
    expect(screen.queryByText('Visible Workflow')).not.toBeInTheDocument();
    expect(screen.queryByText('Approval required')).not.toBeInTheDocument();
    expect(screen.queryByText('Mutable')).not.toBeInTheDocument();
    expect(screen.queryByText('Hidden Workflow')).not.toBeInTheDocument();
  });

  it('shows a pending approval queue with payload summaries and decision actions', async () => {
    conversationsApi.listApprovalRequests.mockResolvedValue({
      items: [
        {
          id: 'approval-pending',
          approval_type: 'workflow_create',
          status: 'pending',
          target_type: 'workflow',
          target_id: 'workflow-new',
          requested_by_agent_id: 'agent-main-1',
          conversation_id: 'conversation-1',
          origin_message_id: 'message-approval',
          summary: 'Create Research Brief Workflow',
          diff_summary: 'Creates a workflow that drafts a research brief from a topic.',
          proposed_payload: {
            workflow: {
              id: 'workflow-new',
              name: 'Research Brief Workflow',
              default_runtime_adapter_id: 'native',
            },
            input_payload: {
              topic: 'local model routing',
            },
          },
          metadata: {
            action: 'workflow_create',
          },
          created_at: '2026-05-06T00:00:02.000Z',
          updated_at: '2026-05-06T00:00:02.000Z',
        },
        {
          id: 'approval-approved',
          approval_type: 'workflow_update',
          status: 'approved',
          target_type: 'workflow',
          target_id: 'workflow-old',
          requested_by_agent_id: 'agent-main-1',
          conversation_id: 'conversation-1',
          origin_message_id: 'message-approved',
          summary: 'Approved old action',
          proposed_payload: {},
          created_at: '2026-05-06T00:00:01.000Z',
          updated_at: '2026-05-06T00:00:01.000Z',
        },
      ],
    });
    conversationsApi.approveApprovalRequest.mockResolvedValue({
      approval_request: {
        id: 'approval-pending',
        approval_type: 'workflow_create',
        status: 'approved',
        target_type: 'workflow',
        target_id: 'workflow-new',
        requested_by_agent_id: 'agent-main-1',
        conversation_id: 'conversation-1',
        origin_message_id: 'message-approval',
        summary: 'Create Research Brief Workflow',
        proposed_payload: {},
        created_at: '2026-05-06T00:00:02.000Z',
        updated_at: '2026-05-06T00:00:03.000Z',
      },
    });

    renderConversationWorkspace();

    const panel = await screen.findByRole('region', {name: 'Pending approvals'});
    expect(within(panel).getByText('Create Research Brief Workflow')).toBeInTheDocument();
    expect(
      within(panel).getByText('Creates a workflow that drafts a research brief from a topic.')
    ).toBeInTheDocument();
    expect(within(panel).getByText('Research Brief Workflow')).toBeInTheDocument();
    expect(within(panel).getByText('topic')).toBeInTheDocument();
    expect(within(panel).queryByText('Approved old action')).not.toBeInTheDocument();
    expect(within(panel).getByTestId('pending-approvals-list')).toHaveClass('overflow-y-auto');

    fireEvent.click(within(panel).getByRole('button', {name: 'Collapse approvals'}));

    expect(
      within(panel).getByText('1 pending approval hidden. Expand to review and act on them.')
    ).toBeInTheDocument();
    expect(within(panel).queryByText('Create Research Brief Workflow')).not.toBeInTheDocument();
    expect(within(panel).queryByRole('button', {name: 'Expand approvals'})).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole('button', {name: 'Expand approvals'}));

    expect(within(panel).getByText('Create Research Brief Workflow')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', {name: 'Approve'}));

    await waitFor(() => {
      expect(conversationsApi.approveApprovalRequest).toHaveBeenCalledWith('approval-pending', {
        user_id: 'dev-user',
      });
    });
  });

  it('rejects pending approvals without applying the proposed payload', async () => {
    conversationsApi.listApprovalRequests.mockResolvedValue({
      items: [
        {
          id: 'approval-pending',
          approval_type: 'agent_update',
          status: 'pending',
          target_type: 'agent',
          target_id: 'agent-main-1',
          requested_by_agent_id: 'agent-main-1',
          conversation_id: 'conversation-1',
          origin_message_id: 'message-approval',
          summary: 'Update Research Agent',
          diff_summary: 'Changes the agent instructions.',
          proposed_payload: {
            diff: [
              {
                path: 'instructions',
                current: 'Keep existing instructions.',
                proposed: 'Use the new instructions.',
              },
            ],
            agent: {
              id: 'agent-main-1',
              name: 'Research Agent',
              instructions: 'Use the new instructions.',
            },
          },
          metadata: {
            action: 'agent_update',
            source: 'popup_assistant',
            source_page_context: {
              surface: 'agent.list',
              route: '/agents',
              title: 'Agents',
              selection: {agentId: 'agent-main-1'},
              entities: [{type: 'agent', id: 'agent-main-1', label: 'Research Agent'}],
            },
            source_provider_ids: ['agent.provider'],
          },
          created_at: '2026-05-06T00:00:02.000Z',
          updated_at: '2026-05-06T00:00:02.000Z',
        },
      ],
    });
    conversationsApi.rejectApprovalRequest.mockResolvedValue({
      approval_request: {
        id: 'approval-pending',
        approval_type: 'agent_update',
        status: 'rejected',
        target_type: 'agent',
        target_id: 'agent-main-1',
        requested_by_agent_id: 'agent-main-1',
        conversation_id: 'conversation-1',
        origin_message_id: 'message-approval',
        summary: 'Update Research Agent',
        proposed_payload: {},
        decision_reason: 'Rejected by user.',
        created_at: '2026-05-06T00:00:02.000Z',
        updated_at: '2026-05-06T00:00:03.000Z',
      },
    });

    renderConversationWorkspace();

    const panel = await screen.findByRole('region', {name: 'Pending approvals'});
    expect(within(panel).getByText('Update Research Agent')).toBeInTheDocument();
    expect(within(panel).getByText('Source: Agent: Research Agent')).toBeInTheDocument();
    expect(within(panel).getByText('agent.provider')).toBeInTheDocument();
    fireEvent.click(within(panel).getByText('Full Proposed Payload'));
    expect(within(panel).getByText('instructions')).toBeInTheDocument();

    fireEvent.click(within(panel).getByRole('button', {name: 'Reject'}));

    await waitFor(() => {
      expect(conversationsApi.rejectApprovalRequest).toHaveBeenCalledWith('approval-pending', {
        user_id: 'dev-user',
      });
    });
    expect(conversationsApi.approveApprovalRequest).not.toHaveBeenCalled();
  });

  it('renders execution timeline events inside execution chat cards', async () => {
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-execution',
          conversation_id: 'conversation-1',
          role: 'system',
          message_type: 'execution_started',
          execution_id: 'run-timeline-1',
          plain_text: 'Execution started.',
          content: {
            execution_id: 'run-timeline-1',
            workflow_id: 'workflow-1',
            workflow_name: 'Research Brief Workflow',
            status: 'running',
          },
          created_at: '2026-05-06T00:00:00.000Z',
        },
      ],
    });
    logsApi.getRunTimeline.mockResolvedValue({
      execution: {
        id: 'run-timeline-1',
        status: 'running',
      },
      execution_duration_ms: 450,
      events: [
        {
          id: 'event-1',
          execution_id: 'run-timeline-1',
          workflow_id: 'workflow-1',
          event_type: 'execution.started',
          sequence: 1,
          timestamp: '2026-05-06T00:00:01.000Z',
          payload: {
            summary: 'Started native execution.',
          },
        },
        {
          id: 'event-2',
          execution_id: 'run-timeline-1',
          workflow_id: 'workflow-1',
          event_type: 'tool.call.completed',
          sequence: 2,
          timestamp: '2026-05-06T00:00:02.000Z',
          payload: {
            tool_name: 'search_docs',
            message: 'Tool completed.',
          },
        },
      ],
    });

    renderConversationWorkspace();

    const executionCard = await screen.findByText('run-timeline-1');
    const executionContainer = executionCard.closest('div.mr-auto');
    expect(executionContainer).not.toBeNull();
    fireEvent.click(
      within(executionContainer as HTMLElement).getByRole('button', {name: 'Show details'})
    );
    expect(await screen.findByText('Execution timeline')).toBeInTheDocument();
    expect(screen.getByText('2 events')).toBeInTheDocument();
    expect(screen.getByText('450 ms')).toBeInTheDocument();
    expect(screen.getByText('execution started')).toBeInTheDocument();
    expect(screen.getByText('tool call completed')).toBeInTheDocument();
    expect(screen.getByText('Started native execution.')).toBeInTheDocument();
    expect(screen.getByText(/Tool completed/)).toBeInTheDocument();
    expect(logsApi.getRunTimeline).toHaveBeenCalledWith('run-timeline-1');
  });

  it('redacts sensitive fields in tool call and result cards', async () => {
    conversationsApi.listMessages.mockResolvedValue({
      items: [
        {
          id: 'message-tool-call',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'tool_call',
          plain_text: 'Calling tool.',
          content: {
            tool_name: 'http_request',
            tool_id: 'tool-http',
            arguments: {
              url: 'https://api.example.test/data',
              headers: {
                Authorization: 'Bearer super-secret-token',
              },
              api_key: 'sk-testsecret123456',
              max_tokens: 2000,
            },
          },
          created_at: '2026-05-06T00:00:00.000Z',
        },
        {
          id: 'message-tool-result',
          conversation_id: 'conversation-1',
          role: 'assistant',
          message_type: 'tool_result',
          plain_text: 'Tool result.',
          content: {
            tool_name: 'http_request',
            tool_id: 'tool-http',
            result: {
              status: 'ok',
              workflow_id: 'workflow-1',
              body: {
                access_token: 'ghp_supersecret123456',
                nested: {
                  password: 'plain-password',
                },
                safe_value: 'public result',
                input_token_estimate: 959,
                total_token_limit_verified: false,
                completion_tokens: 'secret-metric-string',
              },
            },
          },
          created_at: '2026-05-06T00:00:01.000Z',
        },
      ],
    });

    renderConversationWorkspace();

    expect(await screen.findByText('Tool call')).toBeInTheDocument();
    const toolCallSection = screen.getByText('Tool call').closest('div.space-y-1\\.5');
    const toolResultSection = screen.getByText('Tool result').closest('div.space-y-1\\.5');
    expect(toolCallSection).not.toBeNull();
    expect(toolResultSection).not.toBeNull();
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.queryByText('Executing')).not.toBeInTheDocument();
    fireEvent.click(
      within(toolCallSection as HTMLElement).getByRole('button', {name: 'Show details'})
    );
    expect(screen.getByText('Arguments (Redacted)')).toBeInTheDocument();
    expect(screen.queryByText('Result (Redacted)')).not.toBeInTheDocument();
    fireEvent.click(
      within(toolResultSection as HTMLElement).getByRole('button', {name: 'Show details'})
    );
    expect(screen.getByText('Result (Redacted)')).toBeInTheDocument();
    expect(screen.getAllByText(/\[REDACTED\]/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/max_tokens/)).toBeInTheDocument();
    expect(screen.getByText(/2000/)).toBeInTheDocument();
    expect(screen.getByText(/public result/)).toBeInTheDocument();
    expect(screen.getByText(/959/)).toBeInTheDocument();
    expect(screen.getByText(/\"total_token_limit_verified\": false/)).toBeInTheDocument();
    expect(screen.queryByText(/secret-metric-string/)).not.toBeInTheDocument();
    expect(screen.queryByText(/super-secret-token/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sk-testsecret123456/)).not.toBeInTheDocument();
    expect(screen.queryByText(/ghp_supersecret123456/)).not.toBeInTheDocument();
    expect(screen.queryByText(/plain-password/)).not.toBeInTheDocument();
  });

  it('shows a degraded simplified chat shell when main agent details are unavailable', async () => {
    window.localStorage.clear();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {
    });
    conversationsApi.getMainAgent.mockRejectedValue(new Error('main agent missing'));

    renderConversationWorkspace();

    expect(await screen.findByRole('heading', {name: 'Main Agent Chat'})).toBeInTheDocument();
    expect(screen.getByText('Chat with Main Agent.')).toBeInTheDocument();
    expect(
      await screen.findByText('Active main-agent details are temporarily unavailable.')
    ).toBeInTheDocument();
    expect(screen.getByText('Conversation will be created on first message')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', {name: 'Main agent setup required'})
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Assistant bootstrap')).not.toBeInTheDocument();
    expect(conversationsApi.getConversation).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      'Failed to resolve active main agent profile',
      expect.any(Error)
    );
    consoleError.mockRestore();
  });
});
