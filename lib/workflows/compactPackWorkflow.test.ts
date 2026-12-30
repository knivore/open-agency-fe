import { describe, it, expect } from 'vitest';
import { workflowFromCompactPack } from './compactPackWorkflow';
import type { MemoryRecord } from '@/types/memory';

const pack: MemoryRecord = {
  id: 'pack',
  scope: 'conversation',
  tags: [],
  sensitive: false,
  content: 'Keep the release criteria.',
  source_conversation_id: 'source',
  conversation_id: 'other',
};
describe('workflow drafts from compact context', () => {
  it.each(['conversation-compact-ui', 'memory-ops-compact-ui'] as const)(
    'retains the entry point and source supplied by %s',
    (generatedBy) => {
      const draft = workflowFromCompactPack(pack, {
        title: 'Saved Launch plan',
        mode: 'release_notes',
        generatedBy,
      });
      expect(draft.name).toBe('Workflow from Launch plan');
      expect(draft.metadata).toMatchObject({
        source_conversation_id: 'source',
        context_pack_id: 'pack',
        context_pack_mode: 'release_notes',
      });
      expect(draft.nodes?.[0]).toMatchObject({
        id: draft.entrypoint,
        metadata: { generated_by: generatedBy, context_pack_id: 'pack' },
        task_id: draft.task_definitions?.[0].id,
        agent_id: draft.agent_definitions?.[0].id,
      });
      expect(draft.task_definitions?.[0].instructions).toContain('Keep the release criteria.');
    }
  );
  it('creates independent drafts and falls back to the current conversation', () => {
    const input = { ...pack, source_conversation_id: null };
    const options = {
      title: 'x'.repeat(150),
      mode: 'handoff',
      generatedBy: 'memory-ops-compact-ui',
    } as const;
    const first = workflowFromCompactPack(input, options);
    const second = workflowFromCompactPack(input, options);
    expect(first.name).toHaveLength(90);
    expect(first.metadata?.source_conversation_id).toBe('other');
    expect(first.id).not.toBe(second.id);
    expect(first.entrypoint).not.toBe(second.entrypoint);
  });
});
