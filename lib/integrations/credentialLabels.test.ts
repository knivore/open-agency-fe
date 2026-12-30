import { describe, expect, it } from 'vitest';
import { credentialInstanceLabel, credentialIdentitySummary } from './credentialLabels';

const credential = { id: 'bot', name: 'Team bot', secret_ref: 'onecli://example' };

describe('connector credential identity', () => {
  it('keeps the three-field picker and four-field catalog formats distinct', () => {
    const bot = {
      ...credential,
      metadata: {
        display_phone_number: ' 123 ',
        business_account_id: 'B',
        phone_number_id: 42,
        workspace_id: '  HQ ',
        owner: 'A',
        token: 'hidden',
      },
    };
    expect(credentialInstanceLabel(bot)).toBe(
      'Team bot (workspace_id: HQ | phone_number_id: 42 | display_phone_number: 123)'
    );
    expect(credentialIdentitySummary(bot)).toBe(
      'workspace_id: HQ | phone_number_id: 42 | business_account_id: B | display_phone_number: 123'
    );
  });
  it('falls back to the name for credentials without visible fields', () => {
    expect(credentialInstanceLabel(credential)).toBe('Team bot');
    const withoutIdentity = {
      ...credential,
      metadata: { workspace_name: '   ', owner: {}, token: 'hidden' },
    };
    expect(credentialInstanceLabel(withoutIdentity)).toBe('Team bot');
    expect(credentialIdentitySummary(withoutIdentity)).toBe('');
  });
});
