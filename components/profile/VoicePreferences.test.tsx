import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import VoicePreferences from './VoicePreferences';

vi.mock('@/lib/api/backend/conversations', () => ({
  conversationsApi: { getMainAgent: async () => ({ name: 'Nova' }) },
}));

it('uses the profile name and keeps open listening opt-in per browser account', async () => {
  const client = new QueryClient();
  const page = (id: string) => (
    <QueryClientProvider client={client}>
      <VoicePreferences userId={id} />
    </QueryClientProvider>
  );
  const { rerender } = render(page('owner'));
  await screen.findByText(/Hey Nova/);
  const always = () => screen.getByRole('checkbox', { name: 'Always listen without a wake word' });
  const timeout = () => screen.getByLabelText('Return to wake word after');
  expect(always()).not.toBeChecked();
  expect(timeout()).toHaveValue('30');
  fireEvent.change(timeout(), { target: { value: '10' } });
  fireEvent.click(always());
  expect(timeout()).toBeDisabled();
  rerender(page('other'));
  expect(always()).not.toBeChecked();
  expect(timeout()).toHaveValue('30');
  rerender(page('owner'));
  expect(always()).toBeChecked();
  fireEvent.click(always());
  expect(timeout()).toHaveValue('10');
});
