// @vitest-environment jsdom

import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {expect, it, vi} from 'vitest';

import {PhonePairingDialog} from './PhonePairingDialog';

const {createVoicePairing} = vi.hoisted(() => ({createVoicePairing: vi.fn()}));
vi.mock('@/lib/api/backend/conversations', () => ({conversationsApi: {createVoicePairing}}));

it('issues an invitation only after the owner asks and clears it when the dialog closes', async () => {
  createVoicePairing.mockResolvedValue({code: 'disposable-pairing-code'});
  render(<PhonePairingDialog conversationId="my-conversation" />);
  fireEvent.click(screen.getByRole('button', {name: 'Pair phone'}));
  expect(createVoicePairing).not.toHaveBeenCalled();
  await screen.findByRole('dialog', {name: 'Pair a phone'});
  fireEvent.click(screen.getByRole('button', {name: 'Create pairing code'}));
  expect(createVoicePairing).toHaveBeenCalledExactlyOnceWith('my-conversation');
  expect((await screen.findByLabelText<HTMLInputElement>('Pairing code')).value).toBe('disposable-pairing-code');
  fireEvent.click(screen.getByRole('button', {name: 'Close'}));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByRole('button', {name: 'Pair phone'}));
  expect(screen.queryByLabelText('Pairing code')).toBeNull();
});
