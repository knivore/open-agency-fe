import {
  Bot,
  MessagesSquare,
  Workflow,
  Moon,
  Wrench,
  BookOpen,
  CodeXml,
  ScanEye,
  Users,
  Brain,
  MessageCircleQuestion,
  ListTree,
  SlidersHorizontal,
  SquareTerminal,
  ShieldCheck,
  Server,
} from 'lucide-react';
import type { GraphDocument } from '@/modules/react-flow-graph/types';
import type { AgentDecision, AgentPolicy } from '@/types/workflows';

// The IDs here are also the typed keys of the runtime policy. Self-review
// owns monitoring controls. Steps opens the native workflow revision.
export const capabilities = {
  chat: { title: 'Voice and chat', icon: MessagesSquare },
  context: { title: 'Context', icon: Brain },
  clarify: { title: 'Clarification', icon: MessageCircleQuestion },
  skills: { title: 'Skills', icon: BookOpen },
  main: { title: 'Main Agent', icon: Bot },
  tools: { title: 'Tools and approvals', icon: Wrench },
  agents: { title: 'Agent health', icon: Users },
  workflows: { title: 'Workflow monitoring', icon: Workflow },
  code: { title: 'Code Mode', icon: CodeXml },
  learning: { title: 'Daily learning', icon: Moon },
  self: { title: 'Self-review', icon: ScanEye },
  steps: { title: 'Workflow steps', icon: ListTree },
  autonomy: { title: 'Autonomy and approvals', icon: SlidersHorizontal },
  coder: { title: 'Coder', icon: SquareTerminal },
  reviewer: { title: 'Reviewer', icon: ShieldCheck },
  models: { title: 'Model management', icon: Server },
} satisfies Record<
  keyof AgentPolicy | 'self' | 'steps' | 'autonomy' | 'coder' | 'reviewer' | 'models',
  { title: string; icon: typeof Bot }
>;
export type Capability = keyof typeof capabilities;
export function hasPolicy(id: Capability): id is keyof AgentPolicy {
  return !['self', 'steps', 'autonomy', 'coder', 'reviewer', 'models'].includes(id);
}
export const keys = Object.keys(capabilities) as Capability[];
const phone: Capability[] = [
  'chat',
  'context',
  'clarify',
  'main',
  'skills',
  'tools',
  'agents',
  'code',
  'workflows',
  'steps',
  'self',
  'learning',
  'coder',
  'autonomy',
  'reviewer',
  'models',
];
const links: [Capability, Capability][] = [
  ['chat', 'context'],
  ['context', 'clarify'],
  ['context', 'main'],
  ['skills', 'main'],
  ['main', 'tools'],
  ['main', 'agents'],
  ['tools', 'code'],
  ['main', 'workflows'],
  ['workflows', 'steps'],
  ['workflows', 'self'],
  ['self', 'learning'],
  ['learning', 'autonomy'],
  ['autonomy', 'coder'],
  ['coder', 'reviewer'],
  ['autonomy', 'models'],
];

// Connections describe behavior. They must never be serialized as extra
// task dependencies into an ordinary workflow's design or run snapshot.
export function operatingGraph(compact: boolean): GraphDocument {
  const order = compact ? phone : keys;
  const columns = compact ? 2 : 3;
  const point = (id: Capability) => ({
    x: (order.indexOf(id) % columns) * (compact ? 198 : 275),
    y: Math.floor(order.indexOf(id) / columns) * (compact ? 98 : 123),
  });
  return {
    id: 'main-agent-capabilities',
    schemaVersion: 'graph.document.v1',
    nodes: order.map((id) => ({
      id,
      type: 'capability',
      label: capabilities[id].title,
      position: point(id),
      size: compact ? { width: 166, height: 76 } : { width: 216, height: 92 },
    })),
    edges: links.map(([source, target]) => {
      const start = point(source),
        end = point(target);
      const vertical = start.x === end.x;
      const right = start.x < end.x;
      const lower = start.y < end.y;
      // A diagonal branch should use the free row gap on wide layouts.
      // On phones the column gap stays clear even across multiple rows.
      const acrossRow = start.y !== end.y && (!compact || vertical);
      return {
        id: source + '-' + target,
        type: 'relationship',
        source,
        target,
        sourceHandle: acrossRow ? (lower ? 'Bottom' : 'Top') : right ? 'Right' : 'Left',
        targetHandle: acrossRow ? (lower ? 'Top' : 'Bottom') : right ? 'Left' : 'Right',
      };
    }),
  };
}

export function recordedSignals(trace?: AgentDecision) {
  const result: Partial<Record<Capability, string>> = {};
  if (!trace) return result;
  const { plan, route, events } = trace;
  if (plan) {
    result.chat = plan.page ? 'Screen attached' : 'No screen attached';
    if (plan.compacted) result.context = 'Earlier turns summarized';
    if (plan.clarification) result.clarify = 'Follow-up linked';
    if (plan.specialist) result.agents = 'Specialist selected';
    if (plan.procedure) result.skills = 'Procedure selected';
  }
  if (route)
    result.main =
      (route.shadow ? 'Prediction · ' : '') + (route.mode ?? 'Recorded').replaceAll('_', ' ');
  const receipts = events.filter((e) => e.kind === 'tool_completed' || e.kind === 'tool_failed');
  const failed = receipts.filter((e) => e.kind === 'tool_failed').length;
  if (receipts.length) result.tools = receipts.length + ' calls · ' + failed + ' failed';
  if (receipts.some((e) => e.tool_id === 'agency.workflow.run'))
    result.workflows = 'Launch attempted';
  if (events.some((e) => e.kind === 'program_summary')) result.code = 'Program summary';
  if (events.some((e) => e.kind === 'clarification_check')) result.clarify = 'Clarification check';
  if (events.some((e) => e.kind === 'evidence_check')) result.self = 'Evidence checked';
  if (events.some((e) => e.kind === 'direct_reply')) result.main = 'Reply recorded';
  return result;
}
