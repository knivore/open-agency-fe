import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { IntegrationCategory } from '@/types/integrations';
import {
  integrationsApi,
  renderWorkspace,
  setupIntegrationsWorkspaceTest,
} from './IntegrationsWorkspace.test-utils';

describe('IntegrationsWorkspace LLM models', () => {
  setupIntegrationsWorkspaceTest();

  it.each([
    ['nomic-embed-mxbai', {}, false],
    ['renamed', { supports_embeddings: true }, true],
    ['renamed', { embedding_dimensions: 768 }, true],
    ['renamed', { embedding_dimensions: 0 }, false],
    ['renamed', { supports_embeddings: false, embedding_dimensions: 768 }, false],
  ] as const)('uses explicit embedding settings for %s with %j', async (model, parameters, expected) => {
    const { categories }: { categories: IntegrationCategory[] } = await integrationsApi.listCategories();
    const preset = categories[0].providers.find((item) => item.kind === 'model_profile')!;
    preset.raw = { ...preset.raw, model, parameters, description: 'Embedded in a chat window' };
    renderWorkspace();

    await screen.findByText(model);
    expect(Boolean(screen.queryByText('Memory embedding candidate'))).toBe(expected);
  });

  it('groups LLM model presets under their provider connection', async () => {
    renderWorkspace();

    await waitFor(() => {
      expect(screen.getByText('OpenAI')).toBeInTheDocument();
    });

    expect(screen.getByText('Primary Profile')).toBeInTheDocument();
    expect(screen.getByText('gpt-4.1')).toBeInTheDocument();
    expect(screen.getByText('https://api.openai.com/v1')).toBeInTheDocument();
    expect(screen.getByText('1 preset')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Manage models/i })).toHaveAttribute('href', '/models');
    expect(screen.queryByRole('button', { name: /Save Config/i })).not.toBeInTheDocument();
  });
});
