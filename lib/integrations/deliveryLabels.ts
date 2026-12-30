export function deliveryThreadLabel(provider: string) {
  if (provider === 'discord') {
    return 'Discord channel ID';
  }
  if (provider === 'telegram') {
    return 'Telegram chat ID';
  }
  return 'Thread ID';
}

export function deliveryUserLabel(provider: string) {
  if (provider === 'whatsapp') {
    return 'Recipient phone / wa_id';
  }
  if (provider === 'telegram') {
    return 'Telegram user ID';
  }
  if (provider === 'discord') {
    return 'Discord user ID';
  }
  return 'Channel user ID';
}
