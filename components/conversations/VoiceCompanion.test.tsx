import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { VoiceCompanion } from './VoiceCompanion';
vi.mock('./VoiceRing', () => ({ VoiceRing: () => null }));

it('keeps stop accessible during capture and restores the hidden launcher when stopped', () => {
  const toggle = vi.fn();
  const companion = (active: boolean) => (
    <VoiceCompanion
      controls={{
        workspace: true,
        placement: 'hidden',
        expanded: false,
        setExpanded: vi.fn(),
        dismiss: vi.fn(),
      }}
      agent="Main"
      phase={active ? 'listening' : 'idle'}
      active={active}
      disabled={false}
      meters={{ current: {} }}
      onToggle={toggle}
      onListenNow={vi.fn()}
      historyOpen={false}
      onToggleHistory={vi.fn()}
    >
      {null}
    </VoiceCompanion>
  );
  const { rerender } = render(companion(true));
  fireEvent.click(screen.getByRole('button', { name: 'Stop microphone' }));
  expect(toggle).toHaveBeenCalledOnce();
  rerender(companion(false));
  expect(screen.queryByRole('button')).toBeNull();
});
