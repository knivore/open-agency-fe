'use client';

import { useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, KeyRound } from 'lucide-react';
import ConfirmActionDialog from '@/components/app-shell/ConfirmActionDialog';
import { FormField } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import type { ImprovementState } from '@/types/workflows';

type Action = 'connect' | 'test' | 'disconnect';
const errors: Record<number, string> = {
  400: 'NVIDIA rejected the key. Check the key and your access to Nemotron.',
  401: 'Sign in again to manage this connection.',
  403: 'Use an administrator account over HTTPS or localhost.',
  409: 'The saved settings changed. Check Model access and try again.',
  422: 'Paste the full NVIDIA API key beginning with nvapi-.',
  429: 'NVIDIA has reached the request limit. Wait and try again.',
  503: 'The server could not update the saved key. Check its storage permissions.',
  504: 'NVIDIA took too long to respond. Try again later.',
};
const messages = {
  connect:
    'Connection tested and saved. To compare reviewers, allow hosted reviews below and save the policy.',
  test: 'Nemotron responded to the test.',
  disconnect: 'The saved key was removed.',
};

export function NvidiaConnection({
  state,
  local,
  busy,
}: {
  state: ImprovementState;
  local: boolean;
  busy: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const source = state.access?.nvidia_source;
  const removable = source === 'saved' || source === 'unreadable';
  if (local && !removable) return null;
  const needsSave = !local && (state.policy.connectivity ?? 'local') === 'local';
  const canTest = !local && !needsSave && source !== 'unreadable';

  async function submit(action: Action) {
    if (pending || busy) return;
    setMessage('');
    setError('');
    // Keep credentials out of graph drafts, React Query variables and diagnostics.
    const key = action === 'connect' ? input.current?.value.trim() : undefined;
    if (input.current) input.current.value = '';
    if (action === 'connect' && !key?.startsWith('nvapi-')) {
      setError(errors[422]);
      input.current?.focus();
      return;
    }
    if (action === 'connect' && !window.isSecureContext) {
      setError('Open this page using HTTPS or localhost before entering a key.');
      return;
    }
    setPending(action);
    try {
      const response = await fetch('/api/main-agent/monitor/nvidia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        redirect: 'error',
        credentials: 'same-origin',
        body: JSON.stringify({
          action,
          profile_id: state.profile_id,
          version: state.version,
          api_key: key,
        }),
      });
      if (response.ok) setMessage(messages[action]);
      else
        setError(
          errors[response.status] ??
            'Could not reach Nemotron. Check your connection and try again.'
        );
    } catch {
      setError('Could not confirm the connection. Check the saved status before retrying.');
    } finally {
      setPending(null);
      await client.invalidateQueries({ queryKey: ['main-agent-health'] });
    }
  }

  const disabled = busy || !!pending;
  return (
    <section aria-label="NVIDIA connection" className="space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className="flex items-center gap-2 font-medium">
          <KeyRound className="size-4" aria-hidden="true" /> NVIDIA Nemotron
        </h5>
        <span className="text-xs text-muted-foreground">
          {source === 'environment'
            ? 'Managed by server'
            : source === 'saved'
              ? 'Key saved'
              : source === 'unreadable'
                ? 'Key unavailable'
                : 'Optional'}
        </span>
      </div>
      {!source ? (
        <p className="text-xs">Update the server to manage the connection here.</p>
      ) : needsSave ? (
        <p className="text-xs">
          Choose Save policy below to apply model connectivity, then return here to connect NVIDIA.
        </p>
      ) : canTest ? (
        <>
          {source === 'missing' && (
            <>
              <p className="text-xs leading-5">
                <a
                  className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
                  href="https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Get an NVIDIA key <ExternalLink aria-hidden="true" className="size-3" />
                </a>{' '}
                and choose <strong>Generate API Key</strong> on NVIDIA’s site.
              </p>
              <FormField
                label="NVIDIA API key"
                htmlFor={id}
                description="A successful test saves the key for this installation. You won’t see the key again."
              >
                <Input
                  ref={input}
                  id={id}
                  type="password"
                  autoComplete="off"
                  maxLength={1024}
                  placeholder="Paste your nvapi- key"
                  disabled={disabled}
                  spellCheck={false}
                />
              </FormField>
            </>
          )}
          <p className="text-xs leading-5 text-muted-foreground">
            Each test sends one built-in weather example to NVIDIA and may use account credits. Your
            chats and files stay out of the test.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => submit(source === 'missing' ? 'connect' : 'test')}
          >
            {pending === 'connect' || pending === 'test'
              ? 'Testing…'
              : source === 'missing'
                ? 'Test and connect'
                : 'Test connection'}
          </Button>
        </>
      ) : source === 'unreadable' ? (
        <p className="text-xs">
          The saved key cannot be read. Disconnect it before adding a new one.
        </p>
      ) : (
        <p className="text-xs">
          Local only blocks NVIDIA requests. You can still remove the saved key.
        </p>
      )}
      {removable &&
        (state.policy.nvidia ? (
          <p className="text-xs">
            To disconnect, turn off hosted reviews and save the policy first.
          </p>
        ) : (
          <ConfirmActionDialog
            trigger={
              <Button type="button" size="sm" variant="ghost" disabled={disabled}>
                Disconnect
              </Button>
            }
            title="Remove the NVIDIA key?"
            description="This removes the saved key for everyone on this installation. The key remains valid at NVIDIA."
            confirmLabel="Remove key"
            cancelLabel="Cancel"
            destructive
            onConfirm={() => submit('disconnect')}
          />
        ))}
      {message && (
        <p role="status" className="text-xs leading-5">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs leading-5 text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
