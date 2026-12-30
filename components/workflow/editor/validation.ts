interface BackendWorkflowValidationIssue {
  code?: unknown;
  message?: unknown;
  severity?: unknown;
}

export interface BackendWorkflowValidationSummary {
  errors: string[];
  warnings: string[];
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function backendValidationIssueMessage(issue: BackendWorkflowValidationIssue) {
  const message = typeof issue.message === 'string' && issue.message.trim() ? issue.message : null;
  const code = typeof issue.code === 'string' && issue.code.trim() ? issue.code : null;

  if (message && code) {
    return `${message} (${code})`;
  }

  return message ?? code ?? 'Backend validation issue';
}

export function summarizeBackendValidation(value: unknown): BackendWorkflowValidationSummary {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { errors: [], warnings: [] };
  }

  const payload = value as Record<string, unknown>;
  const errors = Array.isArray(payload.validation_errors)
    ? payload.validation_errors.map((issue) =>
        backendValidationIssueMessage(issue as BackendWorkflowValidationIssue)
      )
    : [];
  const warnings = Array.isArray(payload.validation_warnings)
    ? payload.validation_warnings.map((issue) =>
        backendValidationIssueMessage(issue as BackendWorkflowValidationIssue)
      )
    : [];

  return { errors, warnings };
}
