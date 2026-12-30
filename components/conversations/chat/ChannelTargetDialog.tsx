import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { Conversation } from '@/types/conversations';
import { isRecord } from '@/lib/utils';
import { deliveryThreadLabel, deliveryUserLabel } from '@/lib/integrations/deliveryLabels';
import { AppDialog } from '@/components/app-shell/AppOverlay';
import { DialogClose } from '@/components/library/shadcn/dialog';
import { Button } from '@/components/library/shadcn/button';
import { FormSection, FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import { Badge } from '@/components/library/shadcn/badge';
import { Input } from '@/components/library/shadcn/input';
import { type ChannelProvider, channelProviderOptions } from './channelTargets';

export function ChannelTargetDialog({
  conversation,
  isSaving,
  promptReason,
  requestedProvider,
  onDismiss,
  onSave,
}: {
  conversation: Conversation | null;
  isSaving: boolean;
  promptReason: string;
  requestedProvider?: ChannelProvider;
  onDismiss: () => void;
  onSave: (patch: Record<string, unknown>) => void;
}) {
  const metadata = isRecord(conversation?.metadata) ? conversation.metadata : {};
  const savedGuildId = typeof metadata.guild_id === 'string' ? metadata.guild_id : '';
  const initialProvider =
    requestedProvider && requestedProvider !== 'web' && requestedProvider !== 'api'
      ? requestedProvider
      : conversation?.channel_type && conversation.channel_type !== 'web'
        ? conversation.channel_type
        : 'discord';
  const [provider, setProvider] = useState<ChannelProvider>(initialProvider);
  const [threadId, setThreadId] = useState(conversation?.channel_thread_id ?? '');
  const [userId, setUserId] = useState(conversation?.channel_user_id ?? '');
  const [displayName, setDisplayName] = useState(conversation?.channel_display_name ?? '');
  const [guildId, setGuildId] = useState(savedGuildId);
  const [touched, setTouched] = useState<Set<'thread' | 'user'>>(new Set());

  if (!conversation) {
    return null;
  }

  const availableProviders = requestedProvider
    ? channelProviderOptions.filter((option) => option.value === requestedProvider)
    : channelProviderOptions.filter((option) =>
        ['telegram', 'discord', 'whatsapp'].includes(option.value)
      );
  const threadRequired = provider === 'telegram' || provider === 'discord';
  const userRequired = provider === 'whatsapp';
  const selectedProvider =
    channelProviderOptions.find((option) => option.value === provider) ?? channelProviderOptions[0];
  const SelectedProviderIcon = selectedProvider.Icon;
  const targetChanged =
    provider !== conversation.channel_type ||
    threadId !== (conversation.channel_thread_id ?? '') ||
    userId !== (conversation.channel_user_id ?? '') ||
    displayName !== (conversation.channel_display_name ?? '') ||
    (provider === 'discord' && guildId !== savedGuildId);
  const targetSaveDisabled =
    isSaving || (threadRequired && !threadId.trim()) || (userRequired && !userId.trim());
  const threadError =
    threadRequired && touched.has('thread') && !threadId.trim()
      ? `Enter the ${deliveryThreadLabel(provider).toLowerCase()}.`
      : null;
  const userError =
    userRequired && touched.has('user') && !userId.trim()
      ? `Enter the ${deliveryUserLabel(provider).toLowerCase()}.`
      : null;

  function handleSave() {
    const nextMetadata = { ...metadata };
    // Discord guild routing is provider-specific metadata; clear it when it no longer applies.
    if (provider === 'discord' && guildId.trim()) {
      nextMetadata.guild_id = guildId.trim();
    } else {
      delete nextMetadata.guild_id;
    }

    onSave({
      channel_type: provider,
      channel_thread_id: provider === 'whatsapp' ? null : threadId.trim() || null,
      channel_user_id: userId.trim() || null,
      channel_display_name: displayName.trim() || null,
      metadata: nextMetadata,
    });
  }

  return (
    <AppDialog
      open
      onOpenChange={(open) => (open ? undefined : onDismiss())}
      dirty={targetChanged}
      busy={isSaving}
      size="md"
      icon={<SelectedProviderIcon className="size-4" aria-hidden="true" />}
      title="Channel Target"
      description={promptReason}
      bodyClassName="flex flex-col gap-4"
      footer={
        <>
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isSaving}>
              Not now
            </Button>
          </DialogClose>
          <Button type="button" disabled={targetSaveDisabled} onClick={handleSave}>
            {isSaving ? (
              <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden="true" />
            ) : null}
            Save target
          </Button>
        </>
      }
    >
      <FormSection
        title="Delivery provider"
        description="Choose the channel that owns this conversation target."
        icon={<SelectedProviderIcon className="size-4" aria-hidden="true" />}
        contentClassName="flex flex-wrap items-center gap-2"
      >
        {availableProviders.map(({ value, label, Icon }) => {
          const isSelected = value === provider;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setProvider(value)}
              disabled={Boolean(requestedProvider)}
              className={[
                'flex h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 disabled:cursor-default',
                isSelected
                  ? 'border-border bg-accent text-accent-foreground shadow-sm shadow-primary/10'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-primary-200 hover:bg-slate-50 hover:text-slate-950',
              ].join(' ')}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
        <Badge variant={targetChanged ? 'default' : 'outline'}>
          {targetChanged ? 'Unsaved edits' : conversation.channel_type}
        </Badge>
      </FormSection>

      <FormSection
        title="Destination"
        description="Provide the provider-specific routing identifiers used to deliver replies."
      >
        <FormFieldGroup columns={2}>
          {provider !== 'whatsapp' ? (
            <FormField
              label={deliveryThreadLabel(provider)}
              htmlFor="conversation-channel-thread"
              error={threadError}
              required={threadRequired}
              optional={!threadRequired}
            >
              <Input
                id="conversation-channel-thread"
                required={threadRequired}
                value={threadId}
                onChange={(event) => setThreadId(event.target.value)}
                onBlur={() => setTouched((current) => new Set(current).add('thread'))}
                placeholder={threadRequired ? 'required' : 'optional'}
                aria-invalid={Boolean(threadError)}
                aria-describedby="conversation-channel-thread-feedback"
              />
            </FormField>
          ) : null}
          <FormField
            label={deliveryUserLabel(provider)}
            htmlFor="conversation-channel-user"
            error={userError}
            required={userRequired}
            optional={!userRequired}
          >
            <Input
              id="conversation-channel-user"
              required={userRequired}
              value={userId}
              onChange={(event) => setUserId(event.target.value)}
              onBlur={() => setTouched((current) => new Set(current).add('user'))}
              placeholder={userRequired ? 'required' : 'optional'}
              aria-invalid={Boolean(userError)}
              aria-describedby="conversation-channel-user-feedback"
            />
          </FormField>
          {provider === 'discord' ? (
            <FormField label="Guild ID" htmlFor="conversation-channel-guild" optional>
              <Input
                id="conversation-channel-guild"
                value={guildId}
                onChange={(event) => setGuildId(event.target.value)}
                placeholder="optional"
              />
            </FormField>
          ) : null}
          <FormField
            label="Display name"
            htmlFor="conversation-channel-display"
            description="Friendly label shown in Open Agency; it does not change provider routing."
            optional
          >
            <Input
              id="conversation-channel-display"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="optional"
              aria-describedby="conversation-channel-display-feedback"
            />
          </FormField>
        </FormFieldGroup>
      </FormSection>
    </AppDialog>
  );
}
