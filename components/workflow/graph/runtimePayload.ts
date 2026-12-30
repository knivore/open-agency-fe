import type { GraphRuntimeEvent } from '@/modules/react-flow-graph/types';

function summarizeRuntimePayloadValue(key: string, value: unknown) {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return `${key}: ${String(value)}`;
  }

  if (value && typeof value === 'object') {
    try {
      const serializedValue = JSON.stringify(value);
      return `${key}: ${
        serializedValue.length > 96 ? `${serializedValue.slice(0, 93)}...` : serializedValue
      }`;
    } catch {
      return `${key}: [object]`;
    }
  }

  return null;
}

export function runtimePayloadDirection(event: GraphRuntimeEvent) {
  const payload = event.payload ?? {};

  if (payload.error !== undefined || event.status === 'failed') {
    return {
      label: 'Error',
      className: 'border-red-200 bg-red-50 text-red-700',
      dotClassName: 'bg-red-500',
    };
  }

  if (payload.output !== undefined || payload.result !== undefined) {
    return {
      label: 'Output',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      dotClassName: 'bg-emerald-500',
    };
  }

  if (payload.artifactId !== undefined || payload.artifact_id !== undefined) {
    return {
      label: 'Artifact',
      className: 'border-violet-200 bg-violet-50 text-violet-700',
      dotClassName: 'bg-violet-500',
    };
  }

  if (payload.input !== undefined || payload.data !== undefined) {
    return {
      label: 'Input',
      className: 'border-sky-200 bg-sky-50 text-sky-700',
      dotClassName: 'bg-sky-500',
    };
  }

  if (event.type.startsWith('assignment.') || event.edgeId) {
    return {
      label: 'Flow',
      className: 'border-blue-200 bg-blue-50 text-blue-700',
      dotClassName: 'bg-blue-500',
    };
  }

  return {
    label: 'Status',
    className: 'border-neutral-200 bg-neutral-50 text-neutral-600',
    dotClassName: 'bg-neutral-400',
  };
}

export function runtimePayloadSummary(event: GraphRuntimeEvent) {
  const payload = event.payload ?? {};
  const preferredKeys = [
    'message',
    'summary',
    'error',
    'input',
    'output',
    'result',
    'data',
    'artifactId',
    'taskId',
    'agentId',
    'triggerType',
    'reason',
  ];
  const entry = preferredKeys
    .map((key) => [key, payload[key]] as const)
    .find(([, value]) => value !== undefined && value !== null);

  if (entry) {
    const [key, value] = entry;
    return summarizeRuntimePayloadValue(key, value);
  }

  const fallbackEntry = Object.entries(payload).find(
    ([, value]) => value !== undefined && value !== null
  );

  if (!fallbackEntry) {
    return null;
  }

  const [key, value] = fallbackEntry;
  if (key === 'runId') {
    return null;
  }

  return summarizeRuntimePayloadValue(key, value);
}
