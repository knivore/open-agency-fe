import { isRecord } from '@/lib/utils';
import type { ApprovalRequest } from '@/types/conversations';
import { truncatePreview, formatValue, stableJson } from '../chat/payload';

function diffValuePreview(value: unknown) {
  if (value === undefined) {
    return 'Not set';
  }
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'string') {
    return truncatePreview(value.trim() || '""');
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.length === 0
      ? 'Empty list'
      : `${value.length} item${value.length === 1 ? '' : 's'}`;
  }
  if (isRecord(value)) {
    const id = typeof value.id === 'string' && value.id.trim() ? value.id.trim() : null;
    const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : null;
    if (id && name && id !== name) {
      return `{id: ${id}, name: ${name}}`;
    }
    if (id) {
      return `{id: ${id}}`;
    }
    if (name) {
      return `{name: ${name}}`;
    }
    return `{${Object.keys(value).length} field${Object.keys(value).length === 1 ? '' : 's'}}`;
  }
  return truncatePreview(formatValue(value));
}

export function diffChangeSummary(current: unknown, proposed: unknown) {
  if (current === undefined) {
    return `Added ${diffValuePreview(proposed)}`;
  }
  if (proposed === undefined) {
    return `Removed ${diffValuePreview(current)}`;
  }
  return `${diffValuePreview(current)} -> ${diffValuePreview(proposed)}`;
}

function valuesEqual(left: unknown, right: unknown) {
  return stableJson(left) === stableJson(right);
}

function arrayDiffItemToken(value: unknown, index: number) {
  if (isRecord(value)) {
    const id = typeof value.id === 'string' && value.id.trim() ? value.id.trim() : null;
    if (id) {
      return id;
    }
    const name = typeof value.name === 'string' && value.name.trim() ? value.name.trim() : null;
    if (name) {
      return name;
    }
  }
  return String(index);
}

function arrayDiffItemPath(path: string, token: string) {
  return path ? `${path}[${token}]` : `[${token}]`;
}

export function buildObjectDiffRows(
  current: unknown,
  proposed: unknown,
  path = '',
  rows: Array<{ path: string; current: unknown; proposed: unknown }> = []
) {
  if (valuesEqual(current, proposed)) {
    return rows;
  }

  if (isRecord(current) && isRecord(proposed)) {
    const keys = Array.from(new Set([...Object.keys(current), ...Object.keys(proposed)])).sort();
    for (const key of keys) {
      buildObjectDiffRows(current[key], proposed[key], path ? `${path}.${key}` : key, rows);
    }
    return rows;
  }

  if (Array.isArray(current) && Array.isArray(proposed)) {
    // Workflow definitions are usually keyed by ids. Matching array items by identity keeps the
    // approval view anchored to the changed task/agent/tool instead of dumping whole list blobs.
    const currentTokens = new Map(
      current.map((item, index) => [arrayDiffItemToken(item, index), item])
    );
    const proposedTokens = new Map(
      proposed.map((item, index) => [arrayDiffItemToken(item, index), item])
    );
    const tokens = Array.from(new Set([...currentTokens.keys(), ...proposedTokens.keys()])).sort();
    for (const token of tokens) {
      buildObjectDiffRows(
        currentTokens.get(token),
        proposedTokens.get(token),
        arrayDiffItemPath(path, token),
        rows
      );
    }
    return rows;
  }

  rows.push({ path: path || 'root', current, proposed });
  return rows;
}

export function workflowDefinitionForDiff(workflow: Record<string, unknown>) {
  // Workflow GET enriches the definition with read-only operator views. They are
  // absent from saved proposals; comparing them would falsely imply removal.
  // Persisted policy settings under metadata must remain part of the review.
  const definition = { ...workflow };
  delete definition.monitoring;
  delete definition.runtime_governance;
  return definition;
}

interface ApprovalDiffRow {
  path: string;
  current: unknown;
  proposed: unknown;
}

export function approvalDiffRows(approval: ApprovalRequest): ApprovalDiffRow[] {
  const payload = isRecord(approval.proposed_payload) ? approval.proposed_payload : null;
  const diff: unknown = payload?.diff;
  if (!Array.isArray(diff)) {
    return [];
  }
  return diff.filter(
    (row): row is ApprovalDiffRow => isRecord(row) && typeof row.path === 'string'
  );
}
