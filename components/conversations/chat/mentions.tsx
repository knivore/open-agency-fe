import type { ReactNode } from 'react';
import type { PersonaDefinition } from '@/types/personas';
import type { JsonObject } from '@/types/api';
import { type GoalOperatorSummary, goalMentionHandle } from '@/types/goals';
import type { ConversationMessage } from '@/types/conversations';
import { isRecord } from '@/lib/utils';
import { cleanLabel } from './context';

export function isInvokablePersona(persona: PersonaDefinition) {
  return Boolean(persona.slug && (persona.status === 'published' || persona.published_agent_id));
}

export function personaMentionsFromText(text: string, personas: PersonaDefinition[]) {
  const personaBySlug = new Map(personas.map((persona) => [persona.slug.toLowerCase(), persona]));
  const mentions = new Map<string, JsonObject>();

  for (const match of text.matchAll(/(^|\s)@([a-z0-9][a-z0-9_-]*)/gi)) {
    const persona = personaBySlug.get(match[2].toLowerCase());
    if (!persona || mentions.has(persona.slug)) {
      continue;
    }
    mentions.set(persona.slug, {
      persona_id: persona.id,
      persona_slug: persona.slug,
      persona_name: persona.name,
      current_version_id: persona.current_version_id ?? null,
      published_agent_id: persona.published_agent_id ?? null,
    });
  }

  return Array.from(mentions.values());
}

export function trailingPersonaMentionQuery(text: string) {
  const match = text.match(/(?:^|\s)@([a-z0-9_-]*)$/i);
  return match ? match[1].toLowerCase() : null;
}

export function replaceTrailingPersonaMention(text: string, slug: string) {
  const mention = `@${slug}`;
  if (/(?:^|\s)@[a-z0-9_-]*$/i.test(text)) {
    return text.replace(/(^|\s)@[a-z0-9_-]*$/i, (_match, prefix: string) => `${prefix}${mention} `);
  }
  const trimmed = text.trim();
  return trimmed ? `${mention} ${trimmed}` : `${mention} `;
}

export function goalMentionsFromText(text: string, selectedGoal: GoalOperatorSummary | null) {
  const mentions: JsonObject[] = [];
  const hasGenericGoalMention = /(^|\s)@goal(\s|$|:)/i.test(text);
  if (selectedGoal && hasGenericGoalMention) {
    mentions.push({
      goal_id: selectedGoal.goal.id,
      objective: selectedGoal.goal.objective,
      status: selectedGoal.goal.status,
      mention: `@goal:${goalMentionHandle(selectedGoal)}`,
    });
  }
  return mentions;
}

export function replaceTrailingGoalMention(text: string, goal: GoalOperatorSummary) {
  const mention = `@goal:${goalMentionHandle(goal)}`;
  if (/(?:^|\s)@goal(?::[a-z0-9_-]*)?$/i.test(text)) {
    return text.replace(
      /(^|\s)@goal(?::[a-z0-9_-]*)?$/i,
      (_match, prefix: string) => `${prefix}${mention} `
    );
  }
  const trimmed = text.trim();
  return trimmed ? `${mention} ${trimmed}` : `${mention} `;
}

export function renderMentionHighlights(
  text: string,
  personas: PersonaDefinition[],
  selectedGoal: GoalOperatorSummary | null
) {
  if (!text) {
    return null;
  }
  const personaSlugs = new Set(personas.map((persona) => persona.slug.toLowerCase()));
  const goalHandle = selectedGoal ? goalMentionHandle(selectedGoal).toLowerCase() : null;
  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const match of text.matchAll(/@goal(?::[a-z0-9_-]+)?|@[a-z0-9][a-z0-9_-]*/gi)) {
    const index = match.index ?? 0;
    const value = match[0];
    if (index > cursor) {
      parts.push(text.slice(cursor, index));
    }
    const lower = value.toLowerCase();
    const isGoalMention =
      lower === '@goal' || (goalHandle !== null && lower === `@goal:${goalHandle}`);
    const isPersonaMention = !isGoalMention && personaSlugs.has(lower.slice(1));
    parts.push(
      <span
        key={`${index}-${value}`}
        className={
          isGoalMention || isPersonaMention
            ? 'rounded-md bg-primary-50 px-1 font-semibold text-primary-800 ring-1 ring-primary-100'
            : 'text-slate-900 dark:text-slate-100'
        }
      >
        {value}
      </span>
    );
    cursor = index + value.length;
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

export function personaAttributionLabel(message: ConversationMessage) {
  if (message.role !== 'assistant' || !isRecord(message.metadata)) {
    return null;
  }
  const delivery = cleanLabel(message.metadata.delivery);
  const slug = cleanLabel(message.metadata.persona_slug);
  return delivery === 'persona' && slug ? `Answered as @${slug}` : null;
}
