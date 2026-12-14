'use client';

import {useId, useState} from 'react';
import {Copy, Smartphone} from 'lucide-react';
import {toast} from 'sonner';

import {FormField} from '@/components/app-shell/FormSection';
import {Button} from '@/components/library/shadcn/button';
import {Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger} from '@/components/library/shadcn/dialog';
import {Input} from '@/components/library/shadcn/input';
import {conversationsApi} from '@/lib/api/backend/conversations';

type PairingConversation =
  | {conversationId: string; getConversationId?: never}
  | {conversationId?: never; getConversationId: () => Promise<string>};

export function PhonePairingDialog({conversationId, getConversationId, compact, disabled}: PairingConversation & {
  compact?: boolean;
  disabled?: boolean;
}) {
  const codeId = useId();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function generate() {
    setBusy(true);
    setCode('');
    setError('');
    try {
      // The voice home can pair before the first message, on explicit request.
      const id = conversationId ?? await getConversationId();
      const invitation = await conversationsApi.createVoicePairing(id);
      setCode(invitation.code);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create a pairing code.');
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Pairing code copied.');
    } catch {
      setError('Select and copy the pairing code from the field.');
    }
  }

  return (
    <Dialog onOpenChange={(open) => {
      if (!open) {
        setCode('');
        setError('');
      }
    }}>
      <DialogTrigger asChild>
        {/* The separate voice companion pairs from a desktop, including when the phone is in landscape. */}
        <Button type="button" variant={compact ? 'ghost' : 'outline'} size="sm" disabled={disabled}
          className={`max-md:hidden [@media(pointer:coarse)]:hidden ${compact ? 'min-h-11' : ''}`}>
          <Smartphone data-icon="inline-start" aria-hidden="true" />
          Pair phone
        </Button>
      </DialogTrigger>
      <DialogContent closeButtonDisabled={busy} onEscapeKeyDown={(event) => {
        if (busy) event.preventDefault();
      }} onInteractOutside={(event) => {
        if (busy) event.preventDefault();
      }}>
        <DialogHeader>
          <DialogTitle>Pair a phone</DialogTitle>
          <DialogDescription>
            On your phone, open <code>/voice-companion</code> on your Open Agency backend. Use its HTTPS address
            and enter the code within five minutes.
          </DialogDescription>
        </DialogHeader>
        {code ? (
          <FormField label="Pairing code" htmlFor={codeId}>
            <Input id={codeId} value={code} readOnly onFocus={(event) => event.currentTarget.select()} />
          </FormField>
        ) : null}
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          {code ? (
            <Button type="button" onClick={() => void copyCode()}>
              <Copy data-icon="inline-start" aria-hidden="true" />
              Copy code
            </Button>
          ) : (
            <Button type="button" disabled={busy} onClick={() => void generate()}>
              {busy ? 'Creating code…' : 'Create pairing code'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
