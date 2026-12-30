import type {
  WorkflowMonitoringOperatorPayload,
  WorkflowRuntimeGovernanceOperatorPayload,
} from '@/types/workflows';

export function applyMonitoringPatch(
  monitoring: WorkflowMonitoringOperatorPayload,
  patch: Record<string, unknown>
): WorkflowMonitoringOperatorPayload {
  const next: WorkflowMonitoringOperatorPayload = {
    ...monitoring,
    controls: {
      ...monitoring.controls,
    },
  };

  if (typeof patch.enabled === 'boolean') {
    next.enabled = patch.enabled;
    next.exempted = !patch.enabled;
    next.controls.enabled = patch.enabled;
  }
  if (typeof patch.reason === 'string') {
    next.reason = patch.reason;
  }
  if (typeof patch.level === 'string') {
    next.level = patch.level;
    next.controls.level = patch.level;
  }
  if (typeof patch.allow_self_monitoring === 'boolean') {
    next.controls.allow_self_monitoring = patch.allow_self_monitoring;
  }

  (
    [
      'allow_improvement_proposals',
      'route_improvement_proposals_to_approval',
      'supervise_token_usage',
      'supervise_context_health',
      'supervise_subagents',
      'supervise_tool_failures',
      'delegate_hitl_to_main_agent',
      'route_steering_requests_to_approval',
    ] as const
  ).forEach((key) => {
    if (typeof patch[key] === 'boolean') {
      next.controls[key] = patch[key];
    }
  });

  (
    [
      'excluded_subagent_ids',
      'excluded_task_ids',
      'allowed_steering_actions',
      'auto_apply_steering_actions',
    ] as const
  ).forEach((key) => {
    const value = patch[key];
    if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
      next.controls[key] = value;
    }
  });

  return next;
}

export function applyRuntimeGovernancePatch(
  governance: WorkflowRuntimeGovernanceOperatorPayload,
  patch: Record<string, unknown>
): WorkflowRuntimeGovernanceOperatorPayload {
  const next: WorkflowRuntimeGovernanceOperatorPayload = {
    ...governance,
    token_budget: {
      ...governance.token_budget,
    },
    context_compaction: {
      ...governance.context_compaction,
    },
    execution_policy: {
      ...(governance.execution_policy ?? {
        configured: false,
        approval_mode: 'task_policy',
        effective_concurrency_limit: 1,
      }),
    },
  };
  const tokenBudget = patch.tokenBudget ?? patch.token_budget;
  const contextCompaction = patch.contextCompaction ?? patch.context_compaction;
  const executionPolicy = patch.executionPolicy ?? patch.execution_policy;

  if (tokenBudget && typeof tokenBudget === 'object' && !Array.isArray(tokenBudget)) {
    const tokenPatch = tokenBudget as Record<string, unknown>;
    const hasTokenField = (key: string) => Object.prototype.hasOwnProperty.call(tokenPatch, key);
    const assignNumber = (
      camelKey: string,
      snakeKey: keyof WorkflowRuntimeGovernanceOperatorPayload['token_budget']
    ) => {
      if (hasTokenField(camelKey)) {
        const value = tokenPatch[camelKey];
        next.token_budget[snakeKey] = typeof value === 'number' ? value : null;
      }
    };
    assignNumber('runTotalTokens', 'run_total_tokens');
    assignNumber('workflowTotalTokens', 'workflow_total_tokens');
    assignNumber('agentTotalTokens', 'agent_total_tokens');
    assignNumber('warnRatio', 'warn_ratio');
    assignNumber('hardRatio', 'hard_ratio');
    if (typeof tokenPatch.action === 'string') {
      next.token_budget.action = tokenPatch.action;
    }
    // Keep the explicit-config signal aligned with backend semantics so
    // default display values are not mistaken for saved workflow policy.
    next.token_budget.configured = Boolean(
      next.token_budget.run_total_tokens !== null ||
      next.token_budget.workflow_total_tokens !== null ||
      next.token_budget.agent_total_tokens !== null ||
      hasTokenField('action') ||
      hasTokenField('warnRatio') ||
      hasTokenField('hardRatio')
    );
  }

  if (
    contextCompaction &&
    typeof contextCompaction === 'object' &&
    !Array.isArray(contextCompaction)
  ) {
    const compactionPatch = contextCompaction as Record<string, unknown>;
    const assignNumber = (
      camelKey: string,
      snakeKey: keyof WorkflowRuntimeGovernanceOperatorPayload['context_compaction']
    ) => {
      if (Object.prototype.hasOwnProperty.call(compactionPatch, camelKey)) {
        const value = compactionPatch[camelKey];
        // Clearing a compaction field means "let the backend restore its default",
        // not "force the UI cache to zero" before the response arrives.
        if (typeof value === 'number') {
          next.context_compaction[snakeKey] = value;
        }
      }
    };
    if (typeof compactionPatch.enabled === 'boolean') {
      next.context_compaction.enabled = compactionPatch.enabled;
    }
    if (typeof compactionPatch.persistContextPack === 'boolean') {
      next.context_compaction.persist_context_pack = compactionPatch.persistContextPack;
      next.context_compaction.persist_context_pack_source = 'workflow';
    }
    assignNumber('preserveRecentMessages', 'preserve_recent_messages');
    assignNumber('oversizedMessageTokens', 'oversized_message_tokens');
    assignNumber('minEstimatedTokensSaved', 'min_estimated_tokens_saved');
    assignNumber('maxSummaryChars', 'max_summary_chars');
  }

  if (executionPolicy && typeof executionPolicy === 'object' && !Array.isArray(executionPolicy)) {
    const policyPatch = executionPolicy as Record<string, unknown>;
    const hasPolicyField = (key: string) => Object.prototype.hasOwnProperty.call(policyPatch, key);
    const assignNumber = (
      camelKey: string,
      snakeKey: 'max_runtime_seconds' | 'max_retries' | 'concurrency_limit'
    ) => {
      if (hasPolicyField(camelKey)) {
        const value = policyPatch[camelKey];
        next.execution_policy![snakeKey] = typeof value === 'number' ? value : null;
      }
    };
    assignNumber('maxRuntimeSeconds', 'max_runtime_seconds');
    assignNumber('maxRetries', 'max_retries');
    assignNumber('concurrencyLimit', 'concurrency_limit');
    if (typeof policyPatch.approvalMode === 'string') {
      next.execution_policy!.approval_mode = policyPatch.approvalMode;
    }
    next.execution_policy!.configured = Boolean(
      next.execution_policy!.max_runtime_seconds !== null ||
      next.execution_policy!.max_retries !== null ||
      next.execution_policy!.concurrency_limit !== null ||
      hasPolicyField('approvalMode')
    );
  }

  return next;
}
