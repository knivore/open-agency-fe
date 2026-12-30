import { it, expect } from 'vitest';
import { deliveryThreadLabel, deliveryUserLabel } from './deliveryLabels';
it.each([
  ['telegram', 'Telegram chat ID', 'Telegram user ID'],
  ['discord', 'Discord channel ID', 'Discord user ID'],
  ['whatsapp', 'Thread ID', 'Recipient phone / wa_id'],
  ['other', 'Thread ID', 'Channel user ID'],
])('labels the delivery target for %s', (channel, thread, user) => {
  expect(deliveryThreadLabel(channel)).toBe(thread);
  expect(deliveryUserLabel(channel)).toBe(user);
});
