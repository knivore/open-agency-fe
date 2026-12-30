import { expect, test } from '@playwright/test';

import { signInTo, backendUrl as backendBaseUrl, devAuthHeaders } from './support/session';
const activeConversationStorageKey = 'agency.active_conversation_id';

function workflowPayload(workflowId: string, workflowName: string) {
  return {
    id: workflowId,
    name: workflowName,
    description: 'Protected workflow smoke test fixture.',
    entrypoint: 'manual',
    nodes: [],
    edges: [],
    task_definitions: [],
    agent_definitions: [],
    tool_definitions: [],
    allowed_runtime_adapter_ids: ['native'],
    default_runtime_adapter_id: 'native',
    metadata: {
      visible_to_main_agent: true,
      protected_execution: true,
    },
  };
}

test.describe('assistant protected execution', () => {
  test('approves a protected workflow and renders execution lifecycle messages', async ({
    page,
    request,
  }) => {
    const workflowId = `workflow-protected-e2e-${Date.now()}`;
    const workflowName = `Protected E2E Workflow ${Date.now()}`;

    const headers = devAuthHeaders();
    await signInTo(page, '/workflows');
    const created = await request.post(`${backendBaseUrl}/workflows`, {
      headers,
      data: workflowPayload(workflowId, workflowName),
    });
    expect(created.ok(), await created.text()).toBe(true);
    try {
      await page.getByRole('button', { name: /^Expand .+ conversation$/ }).click();
      const chat = page.getByRole('region', { name: 'Assistant chat' });
      await expect(chat).toBeVisible();
      const initialMessage = `Protected execution smoke setup ${Date.now()}`;
      await chat.getByRole('textbox', { name: /^Message / }).fill(initialMessage);
      await chat.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(chat.getByText(initialMessage, { exact: true })).toBeVisible({ timeout: 20000 });
      await expect(chat.getByText(`I received your message: ${initialMessage}`)).toBeVisible({
        timeout: 20000,
      });
      await page.waitForFunction(
        (storageKey) => window.localStorage.getItem(storageKey),
        activeConversationStorageKey
      );
      const conversationId = await page.evaluate(
        (storageKey) => window.localStorage.getItem(storageKey),
        activeConversationStorageKey
      );
      expect(conversationId).toBeTruthy();

      const executionPrompt = `Run protected workflow ${workflowName}`;
      const inject = await request.post(
        `${backendBaseUrl}/conversations/${conversationId}/messages`,
        {
          headers,
          data: {
            message: {
              role: 'user',
              message_type: 'user_text',
              plain_text: executionPrompt,
              content: {
                text: executionPrompt,
                execution_request: {
                  workflow_id: workflowId,
                },
              },
            },
            response_mode: 'sync',
          },
        }
      );

      expect(inject.ok()).toBeTruthy();

      const approvalSummary = `Run protected workflow '${workflowName}'.`;
      const pending = chat.getByTestId('pending-approvals-list');
      await expect(pending.getByText(approvalSummary, { exact: true })).toBeVisible({
        timeout: 20000,
      });
      await pending.getByRole('button', { name: 'Approve', exact: true }).click();

      for (const text of [
        `Approval granted: ${approvalSummary}`,
        `Queued workflow '${workflowName}'.`,
        `Workflow '${workflowName}' completed.`,
      ])
        await expect(chat.getByTestId('message-body').getByText(text, { exact: true })).toBeVisible(
          { timeout: 20000 }
        );
      await page.reload();
      if (!(await chat.isVisible()))
        await page.getByRole('button', { name: /^Expand .+ conversation$/ }).click();
      await expect(chat.getByText(initialMessage, { exact: true })).toBeVisible({ timeout: 20000 });
      await expect(
        chat
          .getByTestId('message-body')
          .getByText(`Workflow '${workflowName}' completed.`, { exact: true })
      ).toBeVisible();
    } finally {
      await request.delete(`${backendBaseUrl}/workflows/${workflowId}`, { headers });
    }
  });
});
