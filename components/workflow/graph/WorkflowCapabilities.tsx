'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { WorkflowToolCatalog } from '@/lib/api/backend/tools';
import { toolDisplayName } from '@/lib/tools/displayName';
import type { WorkflowDefinition } from '@/types/workflows';

type Operation = NonNullable<WorkflowToolCatalog['workflow_capabilities']>[number] & {
  name: string;
  approval: boolean;
};

type Scope = { taskId?: string; taskName?: string; operations: Operation[] };
const Capabilities = createContext(new Map<string, Scope[]>());

export function WorkflowCapabilityProvider({
  catalog,
  workflow,
  children,
}: {
  catalog?: WorkflowToolCatalog;
  workflow: Pick<WorkflowDefinition, 'agent_definitions' | 'task_definitions'>;
  children: ReactNode;
}) {
  const { agent_definitions, task_definitions } = workflow;
  // Keep the current user's catalog outside saved workflow and replay documents.
  const byAgent = useMemo(() => {
    const result = new Map<string, Scope[]>();
    if (!catalog?.workflow_capabilities) return result;
    const records = new Map(catalog.items.map((tool) => [tool.id, tool]));
    const visible = new Map<string, Operation>();
    for (const row of catalog.workflow_capabilities) {
      const tool = records.get(row.id);
      if (!tool) continue;
      visible.set(row.id, {
        ...row,
        name: toolDisplayName(tool),
        approval: tool.security?.requires_approval === true,
      });
    }
    function resolve(ids: string[]) {
      return Array.from(new Set(ids), (id) => visible.get(id)).filter(
        (op): op is Operation => !!op
      );
    }
    for (const agent of agent_definitions ?? []) {
      result.set(agent.id, [{ operations: resolve(agent.tool_ids ?? agent.toolIds ?? []) }]);
    }
    // Native tasks use their own nonempty tool list instead of inheriting agent defaults.
    for (const task of task_definitions ?? []) {
      if (task.agent_id && task.tool_ids?.length) {
        result
          .get(task.agent_id)
          ?.push({ taskId: task.id, taskName: task.name, operations: resolve(task.tool_ids) });
      }
    }
    return result;
  }, [catalog, agent_definitions, task_definitions]);
  return <Capabilities.Provider value={byAgent}>{children}</Capabilities.Provider>;
}

type Selection = { agentId?: string | null; toolIds?: string[] };

function useCapabilities({ agentId, toolIds }: Selection) {
  const byAgent = useContext(Capabilities);
  const scopes = agentId ? byAgent.get(agentId) : undefined;
  if (!scopes) return null;
  const selected = toolIds && new Set(toolIds);
  const sections = scopes
    .map((scope) => ({
      ...scope,
      operations: selected
        ? scope.operations.filter((op) => selected.has(op.id))
        : scope.operations,
    }))
    .filter((scope) => scope.operations.length);
  if (!sections.length) return null;
  const operations = sections.flatMap((scope) => scope.operations);
  const skills = [...new Set(operations.flatMap((op) => op.skills))].sort();
  return { sections, skills, codeMode: operations.some((op) => op.code_mode) };
}

function count(n: number, noun: string) {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

export function useCapabilitySummary(selection: Selection) {
  const data = useCapabilities(selection);
  if (!data) return null;
  return [
    data.skills.length ? count(data.skills.length, 'skill') : null,
    data.codeMode ? 'Code Mode via Main Agent' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function OperationScope({ scope }: { scope: Scope }) {
  const groups = new Map<string, Operation[]>();
  for (const op of scope.operations) {
    const key = op.group ? 'group/' + op.group : 'single/' + op.id;
    const group = groups.get(key) ?? [];
    group.push(op);
    groups.set(key, group);
  }
  return (
    <div className="space-y-1.5 border-t border-border pt-2">
      <p className="font-semibold">
        {scope.taskId ? `Task override · ${scope.taskName || scope.taskId}` : 'Agent defaults'}
      </p>
      <p className="text-muted-foreground">
        {count(groups.size, 'tool')} for {count(scope.operations.length, 'operation')}
      </p>
      {Array.from(groups, ([key, ops]) => (
        <div key={key} className="space-y-1">
          {ops.length > 1 && <code className="block break-all text-xs">{ops[0].group}</code>}
          <ul className="space-y-1 border-l-2 border-border pl-2">
            {ops.map((op) => (
              <li key={op.id} className="flex flex-wrap items-center gap-x-2">
                <span title={op.id}>{op.name}</span>
                {op.approval && (
                  <span className="font-medium text-amber-800 dark:text-amber-300">
                    Approval required
                  </span>
                )}
                {op.code_mode && (
                  <span className="text-muted-foreground">Code Mode via Main Agent</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function CapabilityDetails(selection: Selection) {
  const data = useCapabilities(selection);
  if (!data) return null;
  const { sections, skills, codeMode } = data;
  return (
    <section
      aria-label="Agent capabilities"
      className="space-y-2 rounded-xl border border-border bg-muted/30 p-3 text-xs leading-5 text-foreground [overflow-wrap:anywhere]"
    >
      <h4 className="text-sm font-semibold">Current capabilities</h4>
      {skills.length > 0 && (
        <div>
          <p className="text-muted-foreground">Related skills provide guidance only</p>
          <ul className="mt-1 flex flex-wrap gap-1">
            {skills.map((skill) => (
              <li key={skill} className="rounded-md border border-border bg-background px-1.5">
                {skill}
              </li>
            ))}
          </ul>
        </div>
      )}
      {codeMode && (
        <p>
          Eligible reads can run in Code Mode if the Main Agent has access and its model supports
          tools. Workflow tasks use their assigned tools directly.
        </p>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer rounded-md py-3 font-medium focus-visible:outline-2 focus-visible:outline-ring">
          Tool groups and approvals
        </summary>
        <div className="space-y-3">
          {sections.map((scope) => (
            <OperationScope
              key={scope.taskId ? 'task/' + scope.taskId : 'defaults'}
              scope={scope}
            />
          ))}
        </div>
      </details>
    </section>
  );
}
