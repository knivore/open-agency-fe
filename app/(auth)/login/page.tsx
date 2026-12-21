'use client';
import { FormField } from '@/components/app-shell/FormSection';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { signIn, useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, LoaderCircle, Moon, Sun } from 'lucide-react';

import { useAgencyTheme } from '@/app/providers';
import workspaceTerraces from '@/public/images/workspace-terraces.webp';
import { Alert, AlertDescription, AlertTitle } from '@/components/library/shadcn/alert';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { isAgencyDevAuthEnabled } from '@/lib/api/config';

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

function ThemeToggle() {
  const { theme, toggleTheme } = useAgencyTheme();
  const isDark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="inline-flex size-10 items-center justify-center rounded-full border border-(--agency-control-border) bg-(--agency-control-bg) text-(--agency-shell-muted) shadow-(--agency-outline-shadow) outline-none transition-colors hover:text-(--agency-shell-text) focus-visible:ring-2 focus-visible:ring-ring"
    >
      {isDark ? <Sun className="size-[1.1rem]" /> : <Moon className="size-[1.1rem]" />}
    </button>
  );
}

function BrandPanel() {
  return (
    <section className="relative hidden overflow-hidden border-r bg-card lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
      <p className="agency-display text-3xl">Open Agency</p>
      <div className="max-w-lg pb-[24vh]">
        <h1 className="agency-display text-5xl xl:text-6xl">Your workspace</h1>
        <p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">
          Check recent runs, review requests, and work with your agents.
        </p>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[36%]">
        <Image
          src={workspaceTerraces}
          fill
          priority
          alt=""
          sizes="55vw"
          className="object-cover object-right"
        />
      </div>
    </section>
  );
}

export default function Login() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status } = useSession();
  const [email, setEmail] = useState(() => searchParams.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const callbackUrl = useMemo(() => getSafeCallbackUrl(searchParams.get('callbackUrl')), [searchParams]);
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

    const result = await signIn('credentials', {
      email,
      password,
      callbackUrl,
      redirect: false,
    });

    setIsSubmitting(false);

    if (!result || result.error) {
      setErrorMessage('Invalid email or password. Check your local development credentials.');
      return;
    }

    router.replace(callbackUrl);
    router.refresh();
  };

  if (status === 'loading') {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-(--agency-shell-bg) px-6 text-(--agency-shell-text)">
        <div className="flex items-center gap-3 text-sm text-(--agency-shell-muted)">
          <LoaderCircle className="size-4 animate-spin" />
          Checking authentication status…
        </div>
      </main>
    );
  }

  return (
    <main className="grid min-h-dvh bg-(--agency-shell-bg) text-(--agency-shell-text) lg:grid-cols-[minmax(0,1.05fr)_minmax(460px,0.95fr)]">
      <BrandPanel />
      <section className="relative flex min-h-dvh items-center justify-center overflow-y-auto px-5 py-20 sm:px-10 lg:px-12">
        <div className="absolute right-5 top-5 sm:right-8 sm:top-8">
          <div className="flex items-center gap-4">
            <Link href="/docs" className="text-sm font-medium hover:underline">Documentation</Link>
            <ThemeToggle />
          </div>
        </div>

        <div className="w-full max-w-[430px]">
          <div className="mb-9 flex items-center gap-3 lg:hidden">
            <span className="agency-display text-2xl">Open Agency</span>
          </div>

          <div className="mb-8">
            <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-(--agency-header-eyebrow)">
              Development access
            </p>
            <h2 className="agency-display mt-3 text-4xl sm:text-5xl">Sign in</h2>
            <p className="mt-3 text-sm leading-6 text-(--agency-shell-muted)">
              Use the local admin credentials created during setup. First time here?{' '}
              <Link
                className="font-medium text-primary underline-offset-4 hover:underline"
                href="/setup"
              >
                Create the initial admin
              </Link>
              .
            </p>
          </div>

          {isDevAuthEnabled ? (
            <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
              <FormField label="Email" htmlFor="email" className="flex flex-col gap-2">
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="dev@example.com"
                  required
                />
              </FormField>

              <FormField label="Password" htmlFor="password" className="flex flex-col gap-2">
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  required
                />
              </FormField>

              {errorMessage ? (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertTitle>Sign-in failed</AlertTitle>
                  <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
              ) : null}

              <Button className="mt-1 w-full" size="lg" type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <LoaderCircle data-icon="inline-start" className="animate-spin" />
                    Signing in…
                  </>
                ) : (
                  'Sign in'
                )}
              </Button>
            </form>
          ) : (
            <Alert>
              <AlertCircle className="size-4" />
              <AlertTitle>Development login disabled</AlertTitle>
              <AlertDescription>
                Enable local development authentication to sign in. Azure AD remains the production
                authentication path.
              </AlertDescription>
            </Alert>
          )}

          <p className="mt-7 text-center text-xs text-(--agency-shell-muted)">
            Credentials stay within your local Open Agency environment.
          </p>
        </div>
      </section>
    </main>
  );
}
