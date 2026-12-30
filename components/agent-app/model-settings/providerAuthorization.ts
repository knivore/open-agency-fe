import { useRef, useEffect } from 'react';
import { type ProviderAuthorizeResponse, modelProvidersApi } from '@/lib/api/backend/models';
import { isRecord } from '@/lib/utils';

const AGENCY_OAUTH_CALLBACK_MESSAGE_TYPE = 'agency-oauth-callback';

type AgencyOAuthCallbackMessage = {
  type: typeof AGENCY_OAUTH_CALLBACK_MESSAGE_TYPE;
  redirectUrl: string;
};

function isLoopbackCallbackOrigin(origin: string, redirectUri?: string) {
  try {
    const originUrl = new URL(origin);
    if (redirectUri) {
      const redirectOrigin = new URL(redirectUri).origin;
      if (originUrl.origin === redirectOrigin) {
        return true;
      }
    }
    return (
      (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1') &&
      originUrl.port === '1455'
    );
  } catch {
    return false;
  }
}

function oauthCallbackRedirectUrlFromMessage(
  event: MessageEvent,
  authData: ProviderAuthorizeResponse
) {
  if (!isLoopbackCallbackOrigin(event.origin, authData.redirect_uri)) {
    return null;
  }
  if (!isRecord(event.data)) {
    return null;
  }
  const message = event.data as Partial<AgencyOAuthCallbackMessage>;
  if (
    message.type !== AGENCY_OAUTH_CALLBACK_MESSAGE_TYPE ||
    typeof message.redirectUrl !== 'string'
  ) {
    return null;
  }
  try {
    const redirectUrl = new URL(message.redirectUrl);
    if (redirectUrl.searchParams.get('state') !== authData.state) {
      return null;
    }
    return message.redirectUrl;
  } catch {
    return null;
  }
}

export function completeProviderAuthorization(
  providerId: string,
  auth: ProviderAuthorizeResponse,
  input: string,
  profileId: string
) {
  const isRedirectUrl = /^https?:\/\//i.test(input);
  return modelProvidersApi.completeAuthorizeProvider(providerId, {
    code: isRedirectUrl ? undefined : input,
    redirect_url: isRedirectUrl ? input : undefined,
    pkce_verifier: auth.pkce_verifier,
    client_id: auth.client_id,
    state: auth.state,
    auth_profile_id: auth.auth_profile_id || profileId,
  });
}

export function useOAuthRedirect(
  waiting: boolean,
  authData: ProviderAuthorizeResponse | null,
  setCompletionInput: (input: string) => void,
  completeOAuth: (input: string) => Promise<void>
) {
  // A callback may arrive twice while the account refresh is still in progress.
  // Scope deduplication to this authorization so a new attempt can use the same URL.
  const handled = useRef<{ auth: ProviderAuthorizeResponse; url: string } | null>(null);
  useEffect(() => {
    if (!waiting || !authData) {
      return;
    }

    const handleMessage = (event: MessageEvent) => {
      const redirectUrl = oauthCallbackRedirectUrlFromMessage(event, authData);
      if (
        !redirectUrl ||
        (handled.current?.auth === authData && handled.current.url === redirectUrl)
      ) {
        return;
      }
      handled.current = { auth: authData, url: redirectUrl };
      setCompletionInput(redirectUrl);
      void completeOAuth(redirectUrl);
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [waiting, authData, setCompletionInput, completeOAuth]);
}
