import { Bot, Hammer, Database, FileText, ShieldCheck, GitBranch, ListChecks } from 'lucide-react';
import { workflowGraphNodeTypes } from '@/lib/workflows/workflowGraphAdapter';

export function nodeTone(type: string) {
  if (type === workflowGraphNodeTypes.agent) {
    return {
      icon: <Bot className="h-4 w-4 text-cyan-700 dark:text-cyan-100" />,
      badge: 'Agent',
      accentClassName: 'bg-cyan-500',
      className:
        'border-cyan-300 bg-gradient-to-br from-cyan-50 via-sky-50 to-white shadow-cyan-950/5 dark:border-cyan-300/28 dark:bg-slate-900 dark:bg-none dark:shadow-cyan-950/28',
      badgeClassName:
        'border-cyan-300 bg-cyan-100 text-cyan-900 dark:border-cyan-300/30 dark:bg-cyan-400/10 dark:text-cyan-100',
    };
  }

  if (type === workflowGraphNodeTypes.tool) {
    return {
      icon: <Hammer className="h-4 w-4 text-violet-700 dark:text-violet-100" />,
      badge: 'Tools',
      accentClassName: 'bg-violet-500',
      className:
        'border-violet-300 bg-gradient-to-br from-violet-50 via-fuchsia-50 to-white shadow-violet-950/5 dark:border-violet-300/28 dark:bg-slate-900 dark:bg-none dark:shadow-violet-950/28',
      badgeClassName:
        'border-violet-300 bg-violet-100 text-violet-900 dark:border-violet-300/30 dark:bg-violet-400/10 dark:text-violet-100',
    };
  }

  if (type === workflowGraphNodeTypes.memory) {
    return {
      icon: <Database className="h-4 w-4 text-teal-700 dark:text-teal-200" />,
      badge: 'Memory',
      accentClassName: 'bg-teal-500',
      className: 'border-teal-200 bg-teal-50/70 dark:border-teal-400/25 dark:bg-teal-500/12',
      badgeClassName:
        'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-400/30 dark:bg-teal-500/12 dark:text-teal-100',
    };
  }

  if (type === workflowGraphNodeTypes.artifact) {
    return {
      icon: <FileText className="h-4 w-4 text-cyan-700 dark:text-cyan-200" />,
      badge: 'Artifact',
      accentClassName: 'bg-cyan-500',
      className: 'border-cyan-200 bg-cyan-50/70 dark:border-cyan-400/25 dark:bg-cyan-500/12',
      badgeClassName:
        'border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-400/30 dark:bg-cyan-500/12 dark:text-cyan-100',
    };
  }

  if (type === workflowGraphNodeTypes.approval) {
    return {
      icon: <ShieldCheck className="h-4 w-4 text-blue-700 dark:text-blue-200" />,
      badge: 'Approval',
      accentClassName: 'bg-blue-500',
      className: 'border-blue-200 bg-blue-50/70 dark:border-blue-400/25 dark:bg-blue-500/12',
      badgeClassName:
        'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-400/30 dark:bg-blue-500/12 dark:text-blue-100',
    };
  }

  if (type === workflowGraphNodeTypes.router) {
    return {
      icon: <GitBranch className="h-4 w-4 text-indigo-700 dark:text-indigo-200" />,
      badge: 'Router',
      accentClassName: 'bg-indigo-500',
      className:
        'border-indigo-200 bg-indigo-50/70 dark:border-indigo-400/25 dark:bg-indigo-500/12',
      badgeClassName:
        'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-500/12 dark:text-indigo-100',
    };
  }

  return {
    icon: <ListChecks className="h-4 w-4 text-amber-700 dark:text-amber-100" />,
    badge: 'Task',
    accentClassName: 'bg-amber-500',
    className:
      'border-amber-300 bg-gradient-to-br from-amber-50 via-yellow-50 to-white shadow-amber-950/5 dark:border-amber-300/28 dark:bg-slate-900 dark:bg-none dark:shadow-amber-950/28',
    badgeClassName:
      'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-300/30 dark:bg-amber-400/10 dark:text-amber-100',
  };
}

export function runtimeStatusClassName(status: string | undefined) {
  if (status === 'running') {
    return 'border-sky-400 bg-sky-50/90 ring-2 ring-sky-100 animate-pulse dark:border-sky-300 dark:bg-sky-500/16 dark:ring-sky-400/20';
  }

  if (status === 'queued') {
    return 'border-blue-300 bg-blue-50/90 ring-2 ring-blue-100 animate-pulse dark:border-blue-300 dark:bg-blue-500/16 dark:ring-blue-400/20';
  }

  if (status === 'waiting') {
    return 'border-amber-400 bg-amber-50/90 ring-2 ring-amber-100 animate-pulse dark:border-amber-300 dark:bg-amber-400/16 dark:ring-amber-300/20';
  }

  if (status === 'succeeded' || status === 'completed') {
    return 'border-emerald-300 bg-emerald-50/90 ring-2 ring-emerald-100 dark:border-emerald-300 dark:bg-emerald-500/16 dark:ring-emerald-400/20';
  }

  if (status === 'failed' || status === 'blocked') {
    return 'border-red-400 bg-red-50/90 ring-2 ring-red-100 dark:border-red-300 dark:bg-red-500/16 dark:ring-red-400/20';
  }

  if (status === 'skipped') {
    return 'border-neutral-300 bg-neutral-50/90 opacity-75 dark:border-slate-500 dark:bg-slate-500/10';
  }

  return null;
}

export function runtimeEventStatusClassName(status: string | undefined) {
  if (status === 'running' || status === 'transmitting' || status === 'queued') {
    return 'border-sky-200 bg-sky-50 text-sky-700';
  }

  if (status === 'waiting' || status === 'blocked') {
    return 'border-amber-200 bg-amber-50 text-amber-700';
  }

  if (status === 'succeeded' || status === 'completed') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }

  if (status === 'failed') {
    return 'border-red-200 bg-red-50 text-red-700';
  }

  return 'border-neutral-200 bg-neutral-50 text-neutral-600';
}
