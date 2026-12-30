import { isRecord } from '@/lib/utils';
import type { ExecutionEventRecord } from '@/types/runtime';

const LLM_PARSE_FAILURE = 'Failed to parse LLM response';

export function formatPayloadKey(key: string) {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export function cleanPayloadText(value: unknown) {
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function parseDisplayJsonText(value: string) {
  const initial = value.trim();
  const fencedJsonMatch = initial.match(/^```(?:json|JSON)?\s*\n([\s\S]*?)\n```$/);
  const trimmed = (fencedJsonMatch?.[1] ?? initial).trim();
  if (!trimmed || !/^[{[]/.test(trimmed)) {
    return null;
  }

  const candidates = [trimmed];
  if (/^[{[]\s*\\["]/.test(trimmed)) {
    candidates.push(trimmed.replace(/\\"/g, '"'));
  }
  if (trimmed.includes('\n')) {
    const escapedLineBreaks = trimmed.replace(/\r?\n/g, '\\n');
    candidates.push(escapedLineBreaks);
    if (/^[{[]\s*\\["]/.test(escapedLineBreaks)) {
      candidates.push(escapedLineBreaks.replace(/\\"/g, '"'));
    }
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (isRecord(parsed) || Array.isArray(parsed)) {
        return parsed;
      }
    } catch {
      // Some runtimes stringify JSON one layer too far; try the next display-safe form.
    }
  }

  return null;
}

export function isUnavailableThought(value: unknown) {
  const text = cleanPayloadText(value);
  return !text || text === LLM_PARSE_FAILURE;
}

export function hasThoughtParseError(payload: Record<string, unknown>) {
  return payload.thought_parse_error === true || payload.thoughtParseError === true;
}

export function stripFinalOutputLabel(value: string) {
  return value.replace(/^Final Output\s*\n+/i, '').trim();
}

export function payloadText(payload: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const text = cleanPayloadText(payload[key]);
    if (text) {
      return text;
    }
  }

  return null;
}

export function outputTextFromValue(value: unknown): string | null {
  const direct = cleanPayloadText(value);
  if (direct) {
    return direct;
  }

  if (isRecord(value)) {
    return (
      payloadText(value, ['final_output', 'finalOutput', 'content', 'text', 'output', 'Output']) ??
      (value.final_output != null ? JSON.stringify(value.final_output, null, 2) : null) ??
      (value.finalOutput != null ? JSON.stringify(value.finalOutput, null, 2) : null)
    );
  }

  return null;
}

export function finalOutputFromPayload(payload: Record<string, unknown>) {
  for (const key of ['final_output', 'finalOutput', 'output', 'Output']) {
    const output = outputTextFromValue(payload[key]);
    if (output) {
      return stripFinalOutputLabel(output);
    }
  }

  return null;
}

export function outputPayloadNodeOutputs(payload?: Record<string, unknown> | null) {
  const nodeOutputs = payload?.node_outputs ?? payload?.nodeOutputs;
  return isRecord(nodeOutputs) ? nodeOutputs : {};
}

export function payloadThought(payload: Record<string, unknown>) {
  return 'thought' in payload ? payload.thought : payload.Thought;
}

export function finalOutputForEvents(events: ExecutionEventRecord[]) {
  const completedEvents = events.filter((event) => event.event_type === 'execution.completed');
  for (let index = completedEvents.length - 1; index >= 0; index -= 1) {
    const payload = completedEvents[index].payload ?? {};
    const output = finalOutputFromPayload(payload);
    if (output) {
      return output;
    }
  }

  return null;
}

export function finalOutputArtifactForEvents(events: ExecutionEventRecord[]) {
  return (
    events.find((event) => {
      if (event.event_type !== 'artifact.created') {
        return false;
      }
      const payload = event.payload ?? {};
      const name = payloadText(payload, ['name', 'Name']);
      const uri = payloadText(payload, ['uri', 'Uri']);
      return (
        name === 'final_output.txt' ||
        uri?.endsWith('/final_output') ||
        uri?.includes('/final_output')
      );
    }) ?? null
  );
}

export function sanitizeDisplayPayload(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.trim() === LLM_PARSE_FAILURE ? 'Thought unavailable' : value;
  }

  if (Array.isArray(value)) {
    return value.map(sanitizeDisplayPayload);
  }

  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, sanitizeDisplayPayload(item)])
    );
  }

  return value;
}

export function normalizeMarkdownLikeText(value: string) {
  const lines = value.replace(/\r\n/g, '\n').split('\n');
  const normalized: string[] = [];
  let paragraphLines: string[] = [];

  const flushParagraph = () => {
    if (paragraphLines.length === 0) {
      return;
    }

    normalized.push(paragraphLines.join(' ').replace(/\s+/g, ' ').trim());
    paragraphLines = [];
  };

  // Agent outputs often arrive as hard-wrapped plain text rather than real markdown.
  // Re-group prose into paragraphs so the run story reads like a user-facing summary.
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      if (normalized[normalized.length - 1] !== '') {
        normalized.push('');
      }
      continue;
    }

    const isStructuredLine =
      /^(#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|\|)/.test(trimmed) ||
      /^([A-Z][A-Z\s]+:|[A-Z][A-Z\s]+$)/.test(trimmed) ||
      /^[A-Z][^:]{0,80}:$/.test(trimmed);

    if (isStructuredLine) {
      flushParagraph();
      normalized.push(line);
      continue;
    }

    paragraphLines.push(trimmed);
  }

  flushParagraph();

  return normalized.join('\n').trim();
}

export function eventPrimaryOutput(event: ExecutionEventRecord) {
  const payload = event.payload ?? {};

  if (event.event_type === 'agent.message.created') {
    return payloadText(payload, [
      'content',
      'message',
      'summary',
      'output',
      'final_output',
      'text',
    ]);
  }

  if (event.event_type === 'llm.response.created') {
    return payloadText(payload, ['output', 'Output', 'text', 'Text', 'content', 'message']);
  }

  if (event.event_type === 'execution.completed') {
    return finalOutputFromPayload(payload) ?? cleanPayloadText(payload.error);
  }

  if (event.event_type === 'artifact.created') {
    return payloadText(payload, ['content', 'text', 'message']);
  }

  return null;
}

export function showEventDetails(event: ExecutionEventRecord) {
  return (
    event.event_type === 'agent.message.created' ||
    event.event_type === 'llm.response.created' ||
    event.event_type === 'execution.completed' ||
    event.event_type === 'artifact.created' ||
    event.event_type === 'llm.request.created'
  );
}

function readableMessageContent(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const text = readableMessageContent(item);
      if (text) {
        return text;
      }
    }
    return null;
  }

  if (isRecord(value)) {
    return (
      readableMessageContent(value.text) ??
      readableMessageContent(value.content) ??
      readableMessageContent(value.input)
    );
  }

  return null;
}

function requestMessagePreview(payload: Record<string, unknown>) {
  if (!Array.isArray(payload.messages)) {
    return null;
  }

  for (let index = payload.messages.length - 1; index >= 0; index -= 1) {
    const message = payload.messages[index];
    if (!isRecord(message)) {
      continue;
    }

    const text = readableMessageContent(message.content);
    if (text) {
      return text;
    }
  }

  return null;
}

export function summarizeTimelineEvent(event: ExecutionEventRecord) {
  if (event.event_type === 'llm.request.created')
    return 'Model request submitted. Open Events to inspect its inputs.';
  if (event.event_type === 'llm.response.created')
    return 'Model response received. Open Events to inspect its output.';
  const summary = summarizeEventPayload(event);
  if (/^\s*[\[{]/.test(summary)) return 'Structured event details are available in Events.';
  return summary.length > 220 ? summary.slice(0, 217) + '…' : summary;
}

export function summarizeEventPayload(event: ExecutionEventRecord) {
  const payload = event.payload ?? {};

  if (event.event_type === 'llm.request.created') {
    const preview = requestMessagePreview(payload);
    if (preview) {
      return preview;
    }

    return hasThoughtParseError(payload) || isUnavailableThought(payloadThought(payload))
      ? 'Prompt sent to the model. Intermediate thought was not returned in a readable format.'
      : 'Prompt sent to the model with captured reasoning context.';
  }

  if (event.event_type === 'llm.response.created') {
    const response = payloadText(payload, [
      'output',
      'Output',
      'text',
      'Text',
      'content',
      'message',
    ]);
    return response
      ? (response.split('\n').find((line) => line.trim()) ?? 'Model response received.')
      : 'Model response received.';
  }

  if (event.event_type === 'artifact.created') {
    const name = payloadText(payload, ['name', 'Name', 'artifact_id', 'artifactId']);
    return name ? `Saved ${name}.` : 'Saved an execution artifact.';
  }

  if (event.event_type === 'execution.completed') {
    const error = cleanPayloadText(payload.error);
    const output = finalOutputFromPayload(payload);
    if (error) {
      return `Run ended with an error: ${error}`;
    }
    return output
      ? 'Run completed and produced a final output.'
      : 'Run completed without a final output.';
  }

  const candidateKeys = [
    'error',
    'content',
    'message',
    'summary',
    'reason',
    'task_name',
    'tool_name',
    'status',
  ];
  for (const key of candidateKeys) {
    const value = payload[key];
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  }

  if (Array.isArray(payload.messages)) {
    return `${payload.messages.length} message${payload.messages.length === 1 ? '' : 's'} in request payload`;
  }

  if (typeof payload.node_id === 'string') {
    return payload.node_id;
  }

  if (Object.keys(payload).length > 0) {
    const keys = Object.keys(payload).slice(0, 4).map(formatPayloadKey).join(', ');
    return `${Object.keys(payload).length} payload field${Object.keys(payload).length === 1 ? '' : 's'}: ${keys}`;
  }

  return 'No payload';
}

export function textLikeField(key?: string) {
  const normalized = key?.toLowerCase();
  return (
    normalized === 'content' ||
    normalized === 'message' ||
    normalized === 'text' ||
    normalized === 'prompt' ||
    normalized === 'instructions'
  );
}

export function filterPayloadEntries(
  payload: Record<string, unknown>,
  excludedKeys: string[] = []
): Array<[string, unknown]> {
  const excluded = new Set(excludedKeys.map((key) => key.toLowerCase()));
  return Object.entries(payload).filter(
    ([key, value]) => value !== undefined && !excluded.has(key.toLowerCase())
  );
}
