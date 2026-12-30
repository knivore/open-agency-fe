import { useState, useMemo } from 'react';
import type { AgentDefinition } from '@/types/agents';
import type { Conversation } from '@/types/conversations';
import type { MemoryRecord, MemoryScope, MemoryType } from '@/types/memory';
import type { WorkflowDefinition } from '@/types/workflows';
import { memoriesApi } from '@/lib/api/backend/memory';
import { appFeedback } from '@/lib/appFeedback';
import { parseTagList } from '../memory/labels';

// An unbound decision or task belongs to its author. Workspace memory requires
// an explicit workspace ID, which these two forms do not collect.
function commitmentBinding(workflowId: string, conversationId: string) {
  const scope: MemoryScope = workflowId ? 'workflow' : conversationId ? 'conversation' : 'user';
  return {
    scope,
    workflow_id: workflowId || undefined,
    conversation_id: conversationId || undefined,
  };
}

export const preferenceTemplates = [
  {
    key: 'timezone',
    label: 'Timezone',
    placeholder: 'Asia/Singapore',
    summaryPrefix: 'Timezone preference',
    contentPrefix: 'User timezone preference is',
    tags: ['preference', 'timezone'],
  },
  {
    key: 'tone',
    label: 'Response tone',
    placeholder: 'Concise and direct',
    summaryPrefix: 'Preferred response tone',
    contentPrefix: 'User prefers responses in a',
    tags: ['preference', 'tone'],
  },
  {
    key: 'language',
    label: 'Preferred language',
    placeholder: 'English',
    summaryPrefix: 'Preferred language',
    contentPrefix: 'User prefers communication in',
    tags: ['preference', 'language'],
  },
  {
    key: 'formatting',
    label: 'Formatting preference',
    placeholder: 'Short bullets with clear headings',
    summaryPrefix: 'Formatting preference',
    contentPrefix: 'User prefers output formatted as',
    tags: ['preference', 'formatting'],
  },
  {
    key: 'monitoring_policy',
    label: 'Monitoring policy',
    placeholder: 'Escalate stalled runs after 20 minutes and propose the smallest safe recovery',
    summaryPrefix: 'Monitoring preference',
    contentPrefix: 'User monitoring preference is',
    tags: ['preference', 'monitoring', 'main-agent'],
  },
] as const;

export const workspaceNoteCategories = [
  { key: 'policy', label: 'Policy note', tags: ['workspace', 'policy'] },
  { key: 'project', label: 'Project context', tags: ['workspace', 'project'] },
  { key: 'handoff', label: 'Handoff note', tags: ['workspace', 'handoff'] },
  { key: 'playbook', label: 'Playbook note', tags: ['workspace', 'playbook'] },
] as const;

export type GuidedAction =
  | 'preference'
  | 'workspace_note'
  | 'decision'
  | 'task_commitment'
  | 'custom_memory'
  | 'correct_memory';

export function useGuidedMemory({
  agents,
  conversations,
  memories,
  workflows,
  onCreated,
}: {
  agents: AgentDefinition[];
  conversations: Conversation[];
  memories: MemoryRecord[];
  workflows: WorkflowDefinition[];
  onCreated: () => Promise<void> | void;
}) {
  const [action, setAction] = useState<GuidedAction>('preference');
  const [preferenceTemplateKey, setPreferenceTemplateKey] =
    useState<(typeof preferenceTemplates)[number]['key']>('timezone');
  const [preferenceValue, setPreferenceValue] = useState('');
  const [preferenceAgentId, setPreferenceAgentId] = useState('');
  const [preferenceImportance, setPreferenceImportance] = useState('70');
  const [workspaceId, setWorkspaceId] = useState('');
  const [workspaceCategoryKey, setWorkspaceCategoryKey] =
    useState<(typeof workspaceNoteCategories)[number]['key']>('project');
  const [workspaceTitle, setWorkspaceTitle] = useState('');
  const [workspaceNote, setWorkspaceNote] = useState('');
  const [workspaceImportance, setWorkspaceImportance] = useState('60');
  const [decisionSummary, setDecisionSummary] = useState('');
  const [decisionContent, setDecisionContent] = useState('');
  const [decisionWorkflowId, setDecisionWorkflowId] = useState('');
  const [decisionConversationId, setDecisionConversationId] = useState('');
  const [decisionImportance, setDecisionImportance] = useState('75');
  const [taskSummary, setTaskSummary] = useState('');
  const [taskContent, setTaskContent] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskAgentId, setTaskAgentId] = useState('');
  const [taskWorkflowId, setTaskWorkflowId] = useState('');
  const [taskConversationId, setTaskConversationId] = useState('');
  const [taskImportance, setTaskImportance] = useState('70');
  const [customWorkspaceId, setCustomWorkspaceId] = useState('');
  const [customScope, setCustomScope] = useState<MemoryScope>('user');
  const [customType, setCustomType] = useState<MemoryType>('fact');
  const [customSummary, setCustomSummary] = useState('');
  const [customContent, setCustomContent] = useState('');
  const [customTags, setCustomTags] = useState('');
  const [customImportance, setCustomImportance] = useState('50');
  const [customSensitive, setCustomSensitive] = useState(false);
  const [customAgentId, setCustomAgentId] = useState('');
  const [customWorkflowId, setCustomWorkflowId] = useState('');
  const [customConversationId, setCustomConversationId] = useState('');
  const [selectedMemoryId, setSelectedMemoryId] = useState('');
  const [correctedSummary, setCorrectedSummary] = useState('');
  const [correctedContent, setCorrectedContent] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const selectedPreferenceTemplate =
    preferenceTemplates.find((item) => item.key === preferenceTemplateKey) ??
    preferenceTemplates[0];
  const selectedWorkspaceCategory =
    workspaceNoteCategories.find((item) => item.key === workspaceCategoryKey) ??
    workspaceNoteCategories[0];
  const editableMemories = useMemo(
    () => memories.filter((memory) => memory.status !== 'superseded'),
    [memories]
  );
  const selectedMemory = useMemo(
    () => editableMemories.find((memory) => memory.id === selectedMemoryId) ?? null,
    [editableMemories, selectedMemoryId]
  );
  const resetShared = () => {
    setConfirmed(false);
    setError(null);
  };

  const handleCorrectionTargetChange = (memoryId: string) => {
    const nextMemory = editableMemories.find((memory) => memory.id === memoryId) ?? null;
    setSelectedMemoryId(memoryId);
    setCorrectedSummary(nextMemory?.summary ?? '');
    setCorrectedContent(nextMemory?.content ?? '');
  };

  const handleSavePreference = async () => {
    if (isPending) return;
    const selectedAgentId = preferenceAgentId.trim();
    const selectedAgent = agents.find((agent) => agent.id === selectedAgentId) ?? null;
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.createMemory({
        confirmed,
        memory: {
          scope: 'user',
          memory_type: 'preference',
          importance: Number(preferenceImportance) || 70,
          summary: `${selectedPreferenceTemplate.summaryPrefix}: ${preferenceValue.trim()}`,
          content: `${selectedPreferenceTemplate.contentPrefix} ${preferenceValue.trim()}.`,
          agent_id: selectedAgentId || undefined,
          tags: [
            ...selectedPreferenceTemplate.tags,
            ...(selectedAgent ? ['agent-preference', `agent:${selectedAgent.id}`] : []),
          ],
        },
      });
      await onCreated();
      setPreferenceValue('');
      setPreferenceAgentId('');
      resetShared();
      appFeedback.success('Preference saved.');
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Failed to save preference.');
    } finally {
      setIsPending(false);
    }
  };

  const handleSaveWorkspaceNote = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.createMemory({
        confirmed,
        memory: {
          scope: 'workspace',
          workspace_id: workspaceId.trim(),
          memory_type: 'fact',
          importance: Number(workspaceImportance) || 60,
          summary: workspaceTitle.trim(),
          content: workspaceNote.trim(),
          tags: [...selectedWorkspaceCategory.tags, selectedWorkspaceCategory.key],
        },
      });
      await onCreated();
      setWorkspaceTitle('');
      setWorkspaceNote('');
      setWorkspaceId('');
      resetShared();
      appFeedback.success('Workspace note saved.');
    } catch (createError) {
      setError(
        createError instanceof Error ? createError.message : 'Failed to save workspace note.'
      );
    } finally {
      setIsPending(false);
    }
  };

  const handleSaveDecision = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.createMemory({
        confirmed,
        memory: {
          ...commitmentBinding(decisionWorkflowId, decisionConversationId),
          memory_type: 'decision',
          importance: Number(decisionImportance) || 75,
          summary: decisionSummary.trim(),
          content: decisionContent.trim(),
          tags: ['decision', 'operator-created'],
        },
      });
      await onCreated();
      setDecisionSummary('');
      setDecisionContent('');
      setDecisionWorkflowId('');
      setDecisionConversationId('');
      resetShared();
      appFeedback.success('Decision memory saved.');
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Failed to save decision.');
    } finally {
      setIsPending(false);
    }
  };

  const handleSaveTaskCommitment = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.createMemory({
        confirmed,
        memory: {
          ...commitmentBinding(taskWorkflowId, taskConversationId),
          agent_id: taskAgentId || undefined,
          memory_type: 'task_commitment',
          importance: Number(taskImportance) || 70,
          summary: taskSummary.trim(),
          content: taskContent.trim(),
          tags: ['task_commitment', 'operator-created'],
          metadata: taskDueDate ? { due_date: taskDueDate } : {},
        },
      });
      await onCreated();
      setTaskSummary('');
      setTaskContent('');
      setTaskDueDate('');
      setTaskAgentId('');
      setTaskWorkflowId('');
      setTaskConversationId('');
      resetShared();
      appFeedback.success('Task commitment saved.');
    } catch (createError) {
      setError(
        createError instanceof Error ? createError.message : 'Failed to save task commitment.'
      );
    } finally {
      setIsPending(false);
    }
  };

  const handleSaveCustomMemory = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.createMemory({
        confirmed,
        memory: {
          scope: customScope,
          workspace_id: customScope === 'workspace' ? customWorkspaceId.trim() : undefined,
          memory_type: customType,
          importance: Number(customImportance) || 50,
          summary: customSummary.trim() || null,
          content: customContent.trim(),
          sensitive: customSensitive,
          tags: parseTagList(customTags),
          agent_id: customAgentId || undefined,
          workflow_id: customWorkflowId || undefined,
          conversation_id: customConversationId || undefined,
        },
      });
      await onCreated();
      setCustomWorkspaceId('');
      setCustomSummary('');
      setCustomContent('');
      setCustomTags('');
      setCustomSensitive(false);
      setCustomAgentId('');
      setCustomWorkflowId('');
      setCustomConversationId('');
      resetShared();
      appFeedback.success('Custom memory saved.');
    } catch (createError) {
      setError(
        createError instanceof Error ? createError.message : 'Failed to save custom memory.'
      );
    } finally {
      setIsPending(false);
    }
  };

  const handleCorrectMemory = async () => {
    if (isPending) return;
    if (!selectedMemory) {
      return;
    }
    setError(null);
    setIsPending(true);
    try {
      await memoriesApi.updateMemory(selectedMemory.id, {
        confirmed,
        patch: {
          summary: correctedSummary.trim() || null,
          content: correctedContent.trim(),
        },
      });
      await onCreated();
      resetShared();
      appFeedback.success('Memory corrected.');
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Failed to correct memory.');
    } finally {
      setIsPending(false);
    }
  };

  return {
    setAction,
    setError,
    action,
    preferenceTemplateKey,
    setPreferenceTemplateKey,
    isPending,
    preferenceValue,
    setPreferenceValue,
    selectedPreferenceTemplate,
    preferenceAgentId,
    setPreferenceAgentId,
    agents,
    preferenceImportance,
    setPreferenceImportance,
    handleSavePreference,
    workspaceId,
    setWorkspaceId,
    workspaceCategoryKey,
    setWorkspaceCategoryKey,
    workspaceImportance,
    setWorkspaceImportance,
    workspaceTitle,
    setWorkspaceTitle,
    workspaceNote,
    setWorkspaceNote,
    handleSaveWorkspaceNote,
    decisionWorkflowId,
    setDecisionWorkflowId,
    workflows,
    decisionConversationId,
    setDecisionConversationId,
    conversations,
    decisionImportance,
    setDecisionImportance,
    decisionSummary,
    setDecisionSummary,
    decisionContent,
    setDecisionContent,
    handleSaveDecision,
    taskAgentId,
    setTaskAgentId,
    taskWorkflowId,
    setTaskWorkflowId,
    taskDueDate,
    setTaskDueDate,
    taskImportance,
    setTaskImportance,
    taskConversationId,
    setTaskConversationId,
    taskSummary,
    setTaskSummary,
    taskContent,
    setTaskContent,
    handleSaveTaskCommitment,
    customWorkspaceId,
    setCustomWorkspaceId,
    customScope,
    setCustomScope,
    customType,
    setCustomType,
    customImportance,
    setCustomImportance,
    customSensitive,
    setCustomSensitive,
    customAgentId,
    setCustomAgentId,
    customWorkflowId,
    setCustomWorkflowId,
    customConversationId,
    setCustomConversationId,
    customSummary,
    setCustomSummary,
    customContent,
    setCustomContent,
    customTags,
    setCustomTags,
    handleSaveCustomMemory,
    selectedMemoryId,
    handleCorrectionTargetChange,
    editableMemories,
    correctedSummary,
    setCorrectedSummary,
    selectedMemory,
    correctedContent,
    setCorrectedContent,
    handleCorrectMemory,
    confirmed,
    setConfirmed,
    error,
  };
}

export type GuidedMemory = ReturnType<typeof useGuidedMemory>;
