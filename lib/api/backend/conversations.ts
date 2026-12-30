import type {JsonObject} from '@/types/api';
import {agencyApiClient} from '@/lib/api/clientInstances';
import {isApiError} from '@/lib/api/errors';
import {backendRoutes} from '@/lib/api/backend/routes';
import {encodePathSegment} from '@/lib/api/path';
import type {AgentDefinition} from '@/types/agents';
import type {
  ApprovalRequest,
  Conversation,
  ConversationCompactPackListResponse,
  ConversationCompactPayload,
  ConversationCompactResponse,
  ConversationContextUsage,
  ConversationMessage,
  ConversationPostMessageResponse,
  ConversationStreamEvent,
  ConversationSpeechMode,
  ReviewIntent,
  MainAgent,
} from '@/types/conversations';
import type {CrudListResponse} from '@/types/api';

export type TranscriptDecision = boolean | {action: string; targets: string[]};

const FALLBACK_MAIN_AGENT_ID = 'main-agent';
const CONVERSATION_LLM_REQUEST_TIMEOUT_MS = 180_000;
const MISSING_MAIN_AGENT_ROUTE_DETAILS = [
  "Conversation 'main-agent' not found",
  "Conversation 'main-agent-profile' not found",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMissingMainAgentRoute(error: unknown) {
  if (!isApiError(error) || error.status !== 404) {
    return false;
  }

  const detail =
    isRecord(error.raw) && typeof error.raw.detail === 'string'
      ? error.raw.detail
      : typeof error.message === 'string'
        ? error.message
        : '';

  return MISSING_MAIN_AGENT_ROUTE_DETAILS.some((candidate) => detail.includes(candidate));
}

function toMainAgentContract(agent: AgentDefinition): MainAgent {
  return {
    id: 'main-agent',
    name: agent.name,
    description: agent.role ?? null,
    agent_id: agent.id,
    default_workflow_id: '',
    default_model_profile_id: agent.model_profile_id ?? null,
    enabled:
      isRecord(agent.metadata) && typeof agent.metadata.enabled === 'boolean'
        ? agent.metadata.enabled
        : true,
    metadata: agent.metadata,
  };
}

export const conversationsApi = {
  listConversations() {
    return agencyApiClient.get<CrudListResponse<Conversation>>(backendRoutes.conversations.list());
  },
  async getMainAgent() {
    try {
      return await agencyApiClient.get<MainAgent>(backendRoutes.conversations.mainAgent());
    } catch (error) {
      if (!isMissingMainAgentRoute(error)) {
        throw error;
      }

      const agent = await agencyApiClient.get<AgentDefinition>(
        backendRoutes.agents.byId(FALLBACK_MAIN_AGENT_ID)
      );
      return toMainAgentContract(agent);
    }
  },
  async updateMainAgent(patch: Record<string, unknown>) {
    try {
      return await agencyApiClient.patch<MainAgent>(
        backendRoutes.conversations.updateMainAgent(),
        patch
      );
    } catch (error) {
      if (!isMissingMainAgentRoute(error)) {
        throw error;
      }

      const agentPatch: Record<string, unknown> = {};
      if (typeof patch.name === 'string') {
        agentPatch.name = patch.name;
      }
      if (Object.prototype.hasOwnProperty.call(patch, 'description')) {
        agentPatch.role = patch.description;
      }
      if (
        typeof patch.default_model_profile_id === 'string' ||
        patch.default_model_profile_id === null
      ) {
        agentPatch.model_profile_id = patch.default_model_profile_id;
      }

      const updatedAgent = await agencyApiClient.put<AgentDefinition>(
        backendRoutes.agents.byId(FALLBACK_MAIN_AGENT_ID),
        agentPatch
      );
      return toMainAgentContract(updatedAgent);
    }
  },
  createConversation(payload: Record<string, unknown>) {
    return agencyApiClient.post<Conversation>(backendRoutes.conversations.create(), payload);
  },
  resolveChannelConversation(channelType: string, payload: Record<string, unknown>) {
    return agencyApiClient.post<Conversation>(
      backendRoutes.conversations.resolveChannel(channelType),
      payload
    );
  },
  upsertChannelIdentityMapping(payload: Record<string, unknown>) {
    return agencyApiClient.post<Record<string, unknown>>(
      backendRoutes.conversations.channelIdentityMappings(),
      payload
    );
  },
  deliverChannelConversation(conversationId: string, payload: Record<string, unknown>) {
    return agencyApiClient.post<Record<string, unknown>>(
      backendRoutes.conversations.deliverChannelConversation(conversationId),
      payload
    );
  },
  getConversation(conversationId: string) {
    return agencyApiClient.get<Conversation>(backendRoutes.conversations.byId(conversationId));
  },
  updateConversation(conversationId: string, patch: Record<string, unknown>) {
    return agencyApiClient.patch<Conversation>(
      backendRoutes.conversations.byId(conversationId),
      patch
    );
  },
  stopTurn(conversationId: string, originMessageId: string) {
    return agencyApiClient.post<{ status: 'stop_requested'; turn_id: string }>(
      `${backendRoutes.conversations.byId(conversationId)}/turns/${encodePathSegment(originMessageId)}/stop`,
      {}
    );
  },
  listMessages(conversationId: string, options?: { timeoutMs?: number }) {
    return agencyApiClient.get<CrudListResponse<ConversationMessage>>(
      backendRoutes.conversations.messages(conversationId),
      options
    );
  },
  getContextUsage(conversationId: string) {
    return agencyApiClient.get<ConversationContextUsage>(
      backendRoutes.conversations.contextUsage(conversationId)
    );
  },
  compactConversation(conversationId: string, payload: ConversationCompactPayload) {
    return agencyApiClient.post<ConversationCompactResponse>(
      backendRoutes.conversations.compact(conversationId),
      payload,
      {timeoutMs: CONVERSATION_LLM_REQUEST_TIMEOUT_MS}
    );
  },
  listCompactPacks(
    conversationId: string,
    query: { mode?: string; limit?: number; include_superseded?: boolean } = {}
  ) {
    return agencyApiClient.get<ConversationCompactPackListResponse>(
      backendRoutes.conversations.compactPacks(conversationId),
      {
        query: {
          mode: query.mode || undefined,
          limit: query.limit ?? 20,
          include_superseded: query.include_superseded ?? undefined,
        },
      }
    );
  },
  postMessage(conversationId: string, payload: Record<string, unknown>) {
    return agencyApiClient.post<ConversationPostMessageResponse>(
      backendRoutes.conversations.messages(conversationId),
      payload,
      {timeoutMs: CONVERSATION_LLM_REQUEST_TIMEOUT_MS}
    );
  },
  async postAudioMessage(conversationId: string, audio: File, options: {
    recordingId: string; stopTarget?: string; allowFollowup?: boolean; pageContext?: JsonObject;
    reviewId?: string;
    routeTranscript?: (text: string) => TranscriptDecision;
  }) {
    const body = new FormData();
    body.set('audio', audio);
    body.set('recording_id', options.recordingId);
    if (options.pageContext) body.set('page_context', JSON.stringify(options.pageContext));
    if (options.reviewId) body.set('review_id', options.reviewId);
    if (options.stopTarget) body.set('stop_target', options.stopTarget);
    if (options.allowFollowup) body.set('allow_followup', 'true');
    if (options.routeTranscript) body.set('client_routing', 'true');
    const path = `${backendRoutes.conversations.messages(conversationId)}/audio`;
    const timeoutMs = CONVERSATION_LLM_REQUEST_TIMEOUT_MS;
    const result = await agencyApiClient.post<ConversationPostMessageResponse | ReviewIntent | {routing_id: string; transcript: string}>(
      path, body, {timeoutMs}
    );
    // Stops, upload replays and older servers already return a committed message.
    if ('message' in result || 'review_intent' in result) return result;
    const decision = options.routeTranscript?.(result.transcript) ?? false;
    const dispatch = typeof decision === 'boolean' ? {handled: decision} : {handled: true, window: decision};
    return agencyApiClient.post<ConversationPostMessageResponse>(
      `${path}/${encodeURIComponent(result.routing_id)}/dispatch`, dispatch, {timeoutMs}
    );
  },
  prepareLiveVoice(conversationId?: string) {
    return agencyApiClient.post<void>(backendRoutes.conversations.voicePrepare(), undefined,
      {query: {conversation_id: conversationId}});
  },
  prepareLiveSpeech(pcm: Blob) {
    return agencyApiClient.post<void>(backendRoutes.conversations.voicePreview(), pcm, {
      query: {prepare: true}, timeoutMs: 6_000,
    });
  },
  previewLiveSpeech(pcm: Blob, signal: AbortSignal, conversationId?: string, overlapMessageId?: string, woke = false) {
    return agencyApiClient.post<{text?: string; decision?: 'ignore' | 'quiet' | 'stop' | 'request'; recording_id?: string} | null>(
      backendRoutes.conversations.voicePreview(), pcm,
      {signal, query: {
        conversation_id: conversationId,
        ...(overlapMessageId && {overlap_message_id: overlapMessageId, wake_detected: woke || undefined}),
      }},
    );
  },
  async getMessageSpeech(conversationId: string, messageId: string, signal: AbortSignal,
    mode?: ConversationSpeechMode, format: 'pcm' | 'file' = 'pcm') {
    const purpose = typeof mode === 'object'
      ? 'reviewId' in mode ? {pending_approval: true, voice_review: mode.mode}
        : {workflow_approval_id: mode.workflowApprovalId}
      : mode === 'continuation' ? {continuation: true}
      : mode === 'spell' ? {spell: true} : {progress: mode};
    const response = await agencyApiClient.get<Response>(
      `${backendRoutes.conversations.messages(conversationId)}/${encodePathSegment(messageId)}/speech`,
      {responseType: 'raw', signal, query: {format, ...purpose, verify_completion: format === 'pcm' || undefined},
        timeoutMs: CONVERSATION_LLM_REQUEST_TIMEOUT_MS}
    );
    if (!response.headers.get('content-type')?.startsWith('audio/')) {
      throw new Error('The server did not return playable speech.');
    }
    return response;
  },
  listApprovalRequests(conversationId: string) {
    return agencyApiClient.get<CrudListResponse<ApprovalRequest>>(
      backendRoutes.conversations.approvalRequests(conversationId)
    );
  },
  approveApprovalRequest(
    approvalRequestId: string,
    payload: {
      user_id: string;
      reason?: string | null;
      steering_parameters?: Record<string, unknown> | null;
    }
  ) {
    return agencyApiClient.post<
      ConversationPostMessageResponse & { approval_request: ApprovalRequest }
    >(backendRoutes.conversations.approveApprovalRequest(approvalRequestId), payload, {
      timeoutMs: CONVERSATION_LLM_REQUEST_TIMEOUT_MS,
    });
  },
  rejectApprovalRequest(
    approvalRequestId: string,
    payload: { user_id: string; reason?: string | null }
  ) {
    return agencyApiClient.post<
      ConversationPostMessageResponse & { approval_request: ApprovalRequest }
    >(backendRoutes.conversations.rejectApprovalRequest(approvalRequestId), payload, {
      timeoutMs: CONVERSATION_LLM_REQUEST_TIMEOUT_MS,
    });
  },
  requestChangesToApprovalRequest(
    approvalRequestId: string,
    payload: { user_id: string; reason?: string | null }
  ) {
    return agencyApiClient.post<
      ConversationPostMessageResponse & { approval_request: ApprovalRequest }
    >(backendRoutes.conversations.requestChangesToApprovalRequest(approvalRequestId), payload, {
      timeoutMs: CONVERSATION_LLM_REQUEST_TIMEOUT_MS,
    });
  },
  splitApprovalRequest(
    approvalRequestId: string,
    payload: { user_id: string; reason?: string | null }
  ) {
    return agencyApiClient.post<
      ConversationPostMessageResponse & {
      approval_request: ApprovalRequest;
      approval_requests?: ApprovalRequest[];
    }
    >(backendRoutes.conversations.splitApprovalRequest(approvalRequestId), payload, {
      timeoutMs: CONVERSATION_LLM_REQUEST_TIMEOUT_MS,
    });
  },
  getStreamUrl(conversationId: string, after?: string, voiceOrigin?: string) {
    const url = new URL(
      `/api/conversations/${encodePathSegment(conversationId)}/stream`,
      typeof window === 'undefined' ? 'http://localhost' : window.location.origin
    );
    if (after) {
      url.searchParams.set('after', after);
    }
    if (voiceOrigin) url.searchParams.set('voice_origin', voiceOrigin);
    return `${url.pathname}${url.search}`;
  },
  parseStreamEvent(data: string) {
    return JSON.parse(data) as ConversationStreamEvent;
  },
  async findExecutionContext(executionId: string): Promise<{
    conversation: Conversation | null;
    messages: ConversationMessage[];
    approvals: ApprovalRequest[];
  }> {
    const conversations = await this.listConversations();
    const ordered = [...conversations.items].sort((left, right) => {
      const leftTime = new Date(left.updated_at).getTime();
      const rightTime = new Date(right.updated_at).getTime();
      return rightTime - leftTime;
    });

    for (const conversation of ordered) {
      const messages = await this.listMessages(conversation.id);
      const matched = messages.items.some((message) => message.execution_id === executionId);
      if (!matched) {
        continue;
      }

      const approvals = await this.listApprovalRequests(conversation.id);
      return {
        conversation,
        messages: messages.items,
        approvals: approvals.items.filter((approval) => {
          const metadataExecutionId =
            approval.metadata && typeof approval.metadata.execution_id === 'string'
              ? approval.metadata.execution_id
              : null;
          return approval.target_id === executionId || metadataExecutionId === executionId;
        }),
      };
    }

    return {
      conversation: null,
      messages: [],
      approvals: [],
    };
  },
};
