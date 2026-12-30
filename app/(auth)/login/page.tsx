'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useHydrated } from '@/hooks/useHydrated';
import { signIn, useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  Mail,
} from 'lucide-react';

import { PublicAccessPage } from '@/components/app-shell/PublicAccessPage';
import { FormField } from '@/components/app-shell/FormSection';
import { Alert, AlertDescription, AlertTitle } from '@/components/library/shadcn/alert';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { isAgencyDevAuthEnabled } from '@/lib/api/config';
import styles from './login.module.css';

function getSafeCallbackUrl(value: string | null) {
  if (!value) {
    // Let the configured home route resolve the last view after a fresh sign-in.
    return '/';
  }

  if (value.startsWith('/') && !value.startsWith('//')) {
    return value;
  }

  try {
    const url = new URL(value);
    return `${url.pathname}${url.search}${url.hash}` || '/assistant';
  } catch {
    return '/assistant';
  }
}

export default function Login() {
  const ready = useHydrated();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status } = useSession();
  const [email, setEmail] = useState(() => searchParams.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const callbackUrl = useMemo(
    () => getSafeCallbackUrl(searchParams.get('callbackUrl')),
    [searchParams]
  );
  const isDevAuthEnabled = isAgencyDevAuthEnabled();

  useEffect(() => {
    if (status === 'authenticated') {
      router.replace(callbackUrl);
    }
  }, [callbackUrl, router, status]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const result = await signIn('credentials', { email, password, callbackUrl, redirect: false });
      if (result?.error === 'CredentialsSignin') {
        setErrorMessage('Incorrect email or password. Check your details and try again.');
        return;
      }
      if (!result?.ok || result.error) {
        setErrorMessage('Sign-in is unavailable. Please try again in a moment.');
        return;
      }
      router.replace(callbackUrl);
      router.refresh();
    } catch {
      setErrorMessage('Could not reach Open Agency. Check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <PublicAccessPage>
      <h1 id="login-title" className="agency-display text-center text-4xl sm:text-[2.625rem]">
        Sign in
      </h1>
      {isDevAuthEnabled && (
        <p className="mt-2 text-balance text-center text-[15px] leading-6 text-muted-foreground">
          Use your local Open Agency account.
        </p>
      )}

      {status !== 'unauthenticated' ? (
        <p role="status" className="mt-8 flex items-center justify-center gap-2 text-sm">
          <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />
          {status === 'loading' ? 'Checking your session…' : 'Opening your workspace…'}
        </p>
      ) : isDevAuthEnabled ? (
        // Before hydration a native GET submission would put credentials in the URL.
        <form
          method="post"
          className="mt-5 flex flex-col gap-4 sm:mt-8 sm:gap-5"
          onSubmit={handleSubmit}
          onChange={() => setErrorMessage(null)}
        >
          <FormField label="Email" htmlFor="email">
            <div className="relative">
              <Mail className={styles.fieldIcon} aria-hidden="true" />
              <Input
                id="email"
                disabled={!ready}
                name="email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-12 pl-11 text-base"
                placeholder="you@example.com"
                required
              />
            </div>
          </FormField>

          <FormField label="Password" htmlFor="password">
            <div className="relative">
              <LockKeyhole className={styles.fieldIcon} aria-hidden="true" />
              <Input
                id="password"
                disabled={!ready}
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-12 pl-11 pr-12 text-base"
                placeholder="Your password"
                required
              />
              <Button
                variant="ghost"
                size="icon"
                type="button"
                className="absolute right-0.5 top-0.5 size-11 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                disabled={!ready}
                aria-controls="password"
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                <span className="sr-only">{showPassword ? 'Hide password' : 'Show password'}</span>
              </Button>
            </div>
          </FormField>

          {errorMessage ? (
            <Alert variant="destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          <Button
            className="mt-1 h-12 w-full text-base font-semibold"
            size="lg"
            type="submit"
            disabled={!ready || isSubmitting}
          >
            {isSubmitting ? (
              <>
                <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />
                Signing in…
              </>
            ) : (
              <>
                Sign in <ArrowRight aria-hidden="true" />
              </>
            )}
          </Button>
        </form>
      ) : (
        <Alert className="mt-7">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertTitle>Local sign-in is disabled</AlertTitle>
          <AlertDescription>Ask your workspace administrator how to sign in.</AlertDescription>
        </Alert>
      )}

      <p className="mt-5 border-t border-foreground/10 pt-4 text-center text-sm leading-6 text-muted-foreground sm:mt-7 sm:pt-6">
        New here?{' '}
        <Link
          className="-my-2.5 inline-block py-2.5 font-semibold text-primary underline-offset-4 hover:underline"
          href="/setup"
        >
          Set up your workspace
        </Link>
      </p>
    </PublicAccessPage>
  );
}
