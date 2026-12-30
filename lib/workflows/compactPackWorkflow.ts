import type { MemoryRecord } from '@/types/memory';
import type { WorkflowDefinition } from '@/types/workflows';
function compactWorkflowName(title: string) {
  const base = title.replace(/^saved\s+/i, '').trim();
  const name = base ? `Workflow from ${base}` : 'Workflow from compact pack';
  return name.length > 90 ? `${name.slice(0, 87)}...` : name;
}

// Each entry point supplies its own title and mode so saved drafts retain their original metadata.
export function workflowFromCompactPack(
  pack: MemoryRecord,
  {
    mode,
    title,
    generatedBy,
  }: {
    mode: string;
    title: string;
    generatedBy: 'conversation-compact-ui' | 'memory-ops-compact-ui';
  }
): WorkflowDefinition {
  const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const workflowId = `workflow-context-pack-${suffix}`;
  const agentId = `agent-context-pack-${suffix}`;
  const taskId = `task-context-pack-${suffix}`;
  const nodeId = `node-${taskId}`;
  const sourceConversationId = pack.source_conversation_id ?? pack.conversation_id ?? null;

  return {
    id: workflowId,
    name: compactWorkflowName(title),
    description: `Draft workflow created from a ${mode} compact context pack.`,
    nodes: [
      {
        id: nodeId,
        name: 'Plan from compact context',
        node_type: 'task',
        task_id: taskId,
        agent_id: agentId,
        metadata: {
          generated_by: generatedBy,
          context_pack_id: pack.id,
        },
      },
    ],
    edges: [],
    entrypoint: nodeId,
    agent_definitions: [
      {
        id: agentId,
        name: 'Context Pack Planner',
        role: 'Transform compact context into executable workflow steps.',
        instructions:
          'Use the supplied context pack as source material. Preserve decisions, constraints, and open questions while turning the work into clear execution steps.',
        tool_ids: [],
        handoff_agent_ids: [],
        metadata: {
          created_from: 'context_pack',
          context_pack_id: pack.id,
        },
      },
    ],
    task_definitions: [
      {
        id: taskId,
        name: 'Plan next execution from compact context',
        description: 'Read the compact context pack and produce an executable workflow plan.',
        instructions: `Compact context pack:\n\n${pack.content}`,
        expected_output:
          'A concise workflow plan with tasks, blockers, required inputs, and expected outputs.',
        agent_id: agentId,
        tool_ids: [],
        depends_on_task_ids: [],
        human_approval_required: false,
      },
    ],
    tool_definitions: [],
    allowed_runtime_adapter_ids: ['native'],
    default_runtime_adapter_id: 'native',
    versioning: {
      version: '1.0.0',
      revision: 1,
      labels: ['draft', 'context-pack'],
    },
    metadata: {
      inputs: ['context_pack_id'],
      process: 'sequential',
      created_from: 'context_pack',
      context_pack_id: pack.id,
      context_pack_mode: mode,
      context_pack_summary: pack.summary ?? null,
      source_conversation_id: sourceConversationId,
    },
  };
}
