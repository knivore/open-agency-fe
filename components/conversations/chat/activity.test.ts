import { describe, expect, it } from 'vitest';
import { attachFinalMessageToLatestTurn, mergeActivityEvent } from './activity';

describe('assistant turn outcome', () => {
  const event = {
    id: 'start',
    conversation_id: 'chat',
    turn_id: 'turn:origin',
    event_type: 'turn.started',
    occurred_at: '2027-01-01T12:00:00Z',
  } as const;

  it('keeps a failed model reply failed even if a legacy completion event arrives later', () => {
    const activity = attachFinalMessageToLatestTurn(mergeActivityEvent({}, event), {
      id: 'reply',
      conversation_id: 'chat',
      role: 'assistant',
      message_type: 'assistant_text',
      metadata: { turn_id: event.turn_id, error: 'model_timeout' },
      created_at: '2027-01-01T12:03:00Z',
    });
    expect(activity[event.turn_id].status).toBe('failed');
    const completed = mergeActivityEvent(activity, {
      ...event,
      id: 'end',
      event_type: 'turn.completed',
      occurred_at: '2027-01-01T12:03:01Z',
    });
    expect(completed[event.turn_id].status).toBe('failed');
  });
});
