import { useState, useCallback } from 'react';
import { toast } from 'sonner';
import { RefreshCw, Copy } from 'lucide-react';
import type { ModelProviderDefinition } from '@/types/integrations';
import { type ProviderAuthorizeResponse, modelProvidersApi } from '@/lib/api/backend/models';
import { AppDialog } from '@/components/app-shell/AppOverlay';
import { FormSection, FormField, FieldFeedback } from '@/components/app-shell/FormSection';
import {
  defaultOAuthProfileId,
  oauthProfilesForProvider,
  oauthStatusLabel,
  oauthAccountId,
  hasOAuthToken,
} from './providerSettings';
import { completeProviderAuthorization, useOAuthRedirect } from './providerAuthorization';
import { Button } from '../../library/shadcn/button';
import { DialogClose } from '../../library/shadcn/dialog';
import { Input } from '../../library/shadcn/input';
import {
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from '../../library/shadcn/tooltip';
import { OPENAI_CODEX_CLIENT_ID } from './providerPresets';

export function OAuthDialog({
  provider,
  onComplete,
}: {
  provider: ModelProviderDefinition;
  onComplete: () => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [step, setStep] = useState<'start' | 'waiting' | 'manual'>('start');
  const [authData, setAuthData] = useState<ProviderAuthorizeResponse | null>(null);
  const [completionInput, setCompletionInput] = useState('');
  const [authProfileId, setAuthProfileId] = useState(defaultOAuthProfileId(provider));
  const [error, setError] = useState<string | null>(null);
  // Keep forms locked through both the request and its refresh.
  const [isPending, setIsPending] = useState(false);
  const oauthProfiles = oauthProfilesForProvider(provider);
  const statusLabel = oauthStatusLabel(provider, authProfileId);
  const accountId = oauthAccountId(provider, authProfileId);
  const oauthIsDirty =
    step !== 'start' ||
    authProfileId !== defaultOAuthProfileId(provider) ||
    Boolean(completionInput);

  const resetOAuth = () => {
    setStep('start');
    setAuthData(null);
    setCompletionInput('');
    setAuthProfileId(defaultOAuthProfileId(provider));
    setError(null);
  };

  const handleStart = async () => {
    if (isPending) return;
    setError(null);
    setIsPending(true);
    try {
      const res = await modelProvidersApi.authorizeProvider(provider.id, {
        authProfileId,
      });
      setAuthData(res);
      setAuthProfileId(res.auth_profile_id || authProfileId);
      window.open(res.auth_url, '_blank');
      setStep('waiting');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to start OAuth flow');
    } finally {
      setIsPending(false);
    }
  };

  const completeOAuth = useCallback(
    async (input: string) => {
      if (isPending) return;
      if (!authData) return;
      const trimmedInput = input.trim();
      if (!trimmedInput) return;
      setError(null);
      setIsPending(true);
      try {
        await completeProviderAuthorization(provider.id, authData, trimmedInput, authProfileId);
        toast.success('OAuth authorization successful!');
        setIsOpen(false);
        await onComplete();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to complete OAuth flow');
      } finally {
        setIsPending(false);
      }
    },
    [authData, authProfileId, onComplete, provider.id, isPending]
  );

  useOAuthRedirect(isOpen && step === 'waiting', authData, setCompletionInput, completeOAuth);

  const handleManualComplete = () => {
    if (!authData) return;
    completeOAuth(completionInput);
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setIsOpen(true)} className="gap-2">
        <RefreshCw className="h-3 w-3" />
        {hasOAuthToken(provider, authProfileId) ? 'Re-authorize OAuth' : 'Authorize OAuth'}
      </Button>
      <AppDialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open && !isPending) resetOAuth();
        }}
        dirty={oauthIsDirty}
        busy={isPending}
        onDiscard={resetOAuth}
        size="sm"
        icon={<RefreshCw className="size-4" aria-hidden="true" />}
        title={`OAuth authorization: ${provider.name}`}
        description="Connect your account using OAuth 2.1 PKCE."
        bodyClassName="flex flex-col gap-4"
        footer={
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={isPending}>
              Close
            </Button>
          </DialogClose>
        }
      >
        {step === 'start' && (
          <FormSection
            title="Account profile"
            description="Choose the saved account alias that should own this authorization."
            icon={<RefreshCw className="size-4" aria-hidden="true" />}
            contentClassName="flex flex-col gap-4"
          >
            <FormField
              label="OAuth profile"
              htmlFor={`${provider.id}-oauth-profile-id`}
              description="Use default unless you intentionally keep multiple accounts for this provider."
              required
            >
              <Input
                id={`${provider.id}-oauth-profile-id`}
                required
                value={authProfileId}
                onChange={(event) => setAuthProfileId(event.target.value.trim() || 'default')}
                disabled={isPending}
                aria-describedby={`${provider.id}-oauth-profile-id-feedback`}
              />
            </FormField>
            {oauthProfiles.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium text-(--agency-shell-muted)">Saved profiles</p>
                <div className="flex flex-wrap gap-2">
                  {oauthProfiles.map((profile) => (
                    <Button
                      key={profile.id}
                      type="button"
                      variant={profile.id === authProfileId ? 'brand' : 'outline'}
                      size="sm"
                      onClick={() => setAuthProfileId(profile.id)}
                    >
                      {profile.id}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="rounded-lg border border-(--agency-shell-border) bg-(--agency-row-hover) px-3 py-2.5 text-xs text-(--agency-shell-muted)">
              <p>
                Status:{' '}
                <span className="font-medium text-(--agency-shell-text)">{statusLabel}</span>
              </p>
              {accountId ? (
                <p>
                  Account:{' '}
                  <span className="font-medium text-(--agency-shell-text)">{accountId}</span>
                </p>
              ) : null}
            </div>
            <Button onClick={handleStart} disabled={isPending} className="w-full">
              {isPending ? 'Starting...' : 'Browser authorization'}
            </Button>
          </FormSection>
        )}

        {step === 'waiting' && (
          <FormSection
            title="Complete authorization"
            description="Finish in the opened browser tab. Paste the redirect value only if automatic completion does not return."
            contentClassName="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-(--agency-shell-muted)">Authorization URL</p>
                <TooltipProvider delayDuration={150}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Copy authorization URL"
                        onClick={() => {
                          if (authData?.auth_url) {
                            navigator.clipboard.writeText(authData.auth_url);
                            toast.success('URL copied to clipboard');
                          }
                        }}
                      >
                        <Copy className="size-3" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Copy authorization URL</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <code className="break-all rounded-lg bg-muted p-3 text-xs">
                {authData?.auth_url}
              </code>
            </div>
            <div className="flex flex-col gap-1 rounded-lg border border-(--agency-shell-border) bg-(--agency-row-hover) p-3 text-xs text-(--agency-shell-muted)">
              <p>
                <strong>Configured Redirect URI:</strong> {authData?.redirect_uri}
              </p>
              <p>
                <strong>Configured Client ID:</strong>{' '}
                {authData?.client_id || `${OPENAI_CODEX_CLIENT_ID} (Default)`}
              </p>
              <p>
                <strong>OAuth Profile:</strong> {authData?.auth_profile_id || authProfileId}
              </p>
            </div>
            <FormField
              label="Redirect URL or authorization code"
              htmlFor={`${provider.id}-oauth-completion`}
              description="Paste the full redirect URL when available; a raw authorization code also works."
              required
            >
              <Input
                id={`${provider.id}-oauth-completion`}
                required
                value={completionInput}
                onChange={(e) => setCompletionInput(e.target.value)}
                placeholder="Paste the full redirect URL or raw code"
                aria-describedby={`${provider.id}-oauth-completion-feedback`}
              />
            </FormField>
            <FieldFeedback error={error} />
            <div className="flex gap-2">
              <Button
                onClick={handleManualComplete}
                disabled={isPending || !completionInput.trim()}
                className="flex-1"
              >
                {isPending ? 'Completing...' : 'Complete Manually'}
              </Button>
              <Button variant="ghost" onClick={() => setStep('start')}>
                Back
              </Button>
            </div>
          </FormSection>
        )}
      </AppDialog>
    </>
  );
}
