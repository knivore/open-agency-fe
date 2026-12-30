import {
  type PersonaAgentVersionNotice,
  shortPersonaVersionId,
  type PersonaAgentSnapshotField,
} from '@/lib/workflows/personaVersioning';
import type { AgentDefinition } from '@/types/agents';

export function personaNoticeKey(notice: PersonaAgentVersionNotice) {
  return `${notice.agentId}:${notice.workflowPersonaVersionId ?? 'unknown'}:${notice.currentPersonaVersionId}`;
}

export const noModelProfileValue = '__no-model-profile__';

export function profileNameFor(
  profileId: string | null | undefined,
  profiles: Array<{ id: string; name: string }>
) {
  if (!profileId) {
    return 'No profile';
  }

  return profiles.find((profile) => profile.id === profileId)?.name || profileId;
}

function personaSlugFromAgent(agent: AgentDefinition) {
  const slug = agent.metadata?.persona_slug;
  const generatedFromPersonaFactory = agent.metadata?.generated_from_persona_factory === true;
  return typeof slug === 'string' && slug.trim()
    ? slug.trim()
    : generatedFromPersonaFactory
      ? agent.name
      : null;
}

export function isPersonaBackedAgent(agent: AgentDefinition) {
  return Boolean(personaSlugFromAgent(agent) || agent.metadata?.persona_id);
}

export function graphAgentOptionLabel(agent: AgentDefinition, notice?: PersonaAgentVersionNotice) {
  const personaSlug = notice?.personaSlug ?? personaSlugFromAgent(agent);
  if (!personaSlug) {
    return agent.name;
  }

  const versionId = notice?.workflowPersonaVersionId;
  return `${agent.name} (@${personaSlug}${versionId ? ` ${shortPersonaVersionId(versionId)}` : ''})`;
}

export function personaSnapshotFieldLabel(field: PersonaAgentSnapshotField) {
  if (field === 'model_profile_id') {
    return 'Model profile';
  }
  if (field === 'tool_ids') {
    return 'Tools';
  }
  if (field === 'memory_ids') {
    return 'Memory';
  }
  if (field === 'handoff_agent_ids') {
    return 'Handoffs';
  }
  if (field === 'system_prompt') {
    return 'System prompt';
  }
  return field.replace(/_/g, ' ').replace(/^\w/, (value) => value.toUpperCase());
}
