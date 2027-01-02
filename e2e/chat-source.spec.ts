import { expect, test, type Page } from '@playwright/test';
import { signInTo } from './support/session';

// Keep these records local to the browser. Opening a source must never start a run.
async function recordedRun(page: Page) {
  const now = new Date().toISOString();
  const workflow = {
    id: 'lesson',
    name: 'Daily lesson',
    entrypoint: 'write',
    task_definitions: [{ id: 'draft', name: 'Draft lesson', agent_id: 'writer' }],
    agent_definitions: [{ id: 'writer', name: 'Lesson editor', role: 'Editor' }],
    nodes: [{ id: 'write', task_id: 'draft', node_type: 'task', agent_id: 'writer' }],
    edges: [],
    versioning: { revision: 1 },
  };
  const execution = {
    id: 'lesson-run',
    workflow_id: 'lesson',
    status: 'waiting_for_approval',
    created_at: now,
    started_at: now,
    updated_at: now,
    runtime_adapter_id: 'native',
    metadata: { workflow_snapshot: workflow },
  };
  const events = ['task.started', 'approval.requested'].map((event_type, i) => ({
    id: 'step-' + i,
    execution_id: execution.id,
    sequence: i + 1,
    event_type,
    task_id: 'draft',
    agent_id: 'writer',
    workflow_id: 'lesson',
    timestamp: now,
    payload: {},
  }));
  const writes: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (
      r.method() === 'POST' &&
      /\/(executions|approvals|conversations\/[^/]+\/messages)(\/|$)/.test(
        new URL(r.url()).pathname
      )
    )
      writes.push(r.url());
  });
  const responses: Record<string, unknown> = {
    '/executions': { items: [execution] },
    '/executions/active': { items: [execution] },
    '/executions/lesson-run/events': { items: events },
    '/observability/executions/lesson-run/timeline': { execution, events },
    '/workflows': { items: [workflow] },
  };
  for (const [suffix, json] of Object.entries(responses)) {
    await page.route(
      (url) => url.pathname.endsWith(suffix) && url.pathname.includes('/api/'),
      (route) => (route.request().method() === 'GET' ? route.fulfill({ json }) : route.fallback())
    );
  }
  return { writes, errors };
}

for (const home of ['Workspace', 'Voice']) {
  test(home + ' keeps the pinned event and draft when removing a Chat source', async ({ page }) => {
    const voice = home === 'Voice';
    await page.setViewportSize(voice ? { width: 390, height: 844 } : { width: 1440, height: 960 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(
      (home) => localStorage.setItem('agency:user-preferences:v2', JSON.stringify({ home })),
      home.toLowerCase()
    );
    const { writes, errors } = await recordedRun(page);
    await signInTo(page, voice ? '/assistant' : '/memory-graph');
    if (voice) {
      await expect(page.getByRole('button', { name: /^(Solo|Teams)$/ })).toHaveCount(0);
      await page.locator('summary[aria-label="Voice options"]').click();
      await page.getByRole('button', { name: 'Activity and teams' }).click();
      const member = page.getByRole('button', { name: /Lesson editor.*Awaiting approval/ });
      await member.click();
      await expect(member).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: 'View agent' }).click();
      const detail = page.getByRole('dialog', { name: 'Agent activity' });
      await expect(detail).toContainText('Awaiting approval');
      await expect(detail.getByRole('link', { name: 'Open run' })).toHaveAttribute('href', '/runs/lesson-run');
      await page.keyboard.press('Escape');
      await expect(detail).toHaveCount(0);
      await expect(member).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('link', { name: /Lesson editor/ })).toHaveAttribute(
        'href',
        '/runs/lesson-run'
      );
      await page.getByRole('button', { name: 'Close preview' }).click();
      await expect(member).toHaveCount(0);
      await page.locator('summary[aria-label="Voice options"]').click();
      await page.getByRole('button', { name: 'Open a page' }).click();
      await page
        .getByRole('dialog', { name: 'Open a page' })
        .getByRole('button', { name: 'Agency Graph', exact: true })
        .click();
    }
    const graph = voice ? page.frameLocator('iframe[title="Agency Graph"]') : page;
    const button = (name: string) => graph.getByRole('button', { name, exact: true });
    await graph.getByRole('button', { name: /runs? · 2 events/ }).press('Enter');
    await button('Pin step-1 in lesson-run').press('Enter');
    await button('Replay from here').press('Enter');
    const slider = graph.getByRole('slider', { name: 'Seek recorded event' });
    await expect(slider).toHaveValue('2');
    await button('Continue in Chat').press('Enter');
    const input = page.getByRole('textbox', { name: /^Message / });
    await input.fill('Why did this pause?');
    const source = page.getByRole('link', { name: 'Event step-1 · Run lesson-run' });
    await expect(source).toHaveAttribute('href', '/runs/lesson-run?evidence=timeline&event=step-1');
    await page.getByRole('button', { name: 'Remove reference' }).click();
    await expect(source).toHaveCount(0);
    await expect(input).toHaveValue('Why did this pause?');
    if (voice) {
      await page.getByLabel('Close transcript', { exact: true }).click();
      await page
        .getByRole('group', { name: 'Page windows' })
        .getByRole('button', { name: 'Agency Graph', exact: true })
        .click();
    }
    await expect(slider).toHaveValue('2');
    await button('Back to map').press('Enter');
    await expect(button('Pin step-1 in lesson-run')).toHaveAttribute('aria-pressed', 'true');
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
  });
}
