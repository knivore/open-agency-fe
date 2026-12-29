// Preserve the original first-match semantics, except that the first pending
// decision outranks ordinary work. The index lives for just one snapshot.
export function indexAgents<T extends { agentId?: string; approval?: boolean }>(
  rows: readonly T[]
) {
  const result = new Map<string, T>();
  for (const row of rows) {
    const id = row.agentId;
    if (!id) continue;
    const first = result.get(id);
    if (!first || (!first.approval && row.approval)) result.set(id, row);
  }
  return result;
}
