'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, ChevronDown, Package, RefreshCw, ShieldCheck } from 'lucide-react';
import AppState from '@/components/app-shell/AppState';
import PageHeader from '@/components/app-shell/PageHeader';
import { FormField, FormFieldGroup, FormSection } from '@/components/app-shell/FormSection';
import { Button } from '@/components/library/shadcn/button';
import { Input } from '@/components/library/shadcn/input';
import { Checkbox } from '@/components/library/shadcn/checkbox';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/library/shadcn/alert-dialog';
import {
  modulesApi,
  type InstalledModule,
  type ModuleCatalog,
  type ModuleReview,
} from '@/lib/api/backend/modules';
import { isApiError } from '@/lib/api/errors';

type Action = (task: () => Promise<unknown>, success: string) => Promise<void>;
type Selection =
  | { installed: InstalledModule; review?: never }
  | { review: ModuleReview; installed?: never };

function ModuleRow({
  selection,
  catalog,
  busy,
  change,
  choose,
  cancel,
}: {
  selection: Selection;
  catalog: ModuleCatalog;
  busy: boolean;
  change: Action;
  choose: (repository: string) => void;
  cancel: () => void;
}) {
  const { installed, review } = selection;
  const item = selection.installed ?? selection.review;
  const { manifest, repository, commit } = item;
  const [grants, setGrants] = useState<string[]>(installed?.grants ?? []);
  const unavailable =
    installed && manifest.local_pack && !catalog.local.some((pack) => pack.digest === item.digest);
  const label = review
    ? 'Review'
    : unavailable
      ? 'Unavailable'
      : installed?.enabled
        ? 'Enabled'
        : 'Disabled';
  const dependencies = Object.entries(manifest.requires);
  const changed =
    installed &&
    (grants.length !== installed.grants.length ||
      grants.some((g) => !installed.grants.includes(g)));
  return (
    <details
      className="group rounded-2xl border bg-card text-card-foreground"
      open={review ? true : undefined}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-4 hover:bg-muted sm:px-5">
        <Package className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <strong className="block break-words font-semibold">{manifest.name}</strong>
          <span className="block break-all text-xs text-muted-foreground">
            {manifest.local_pack ? 'Local pack' : repository} · v{manifest.version}
          </span>
        </span>
        <span className="text-xs font-medium text-primary">{label}</span>
        <ChevronDown className="size-4 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t p-4 text-sm sm:p-5">
        {review && (
          <p className="rounded-xl bg-muted p-3">
            {review.revision
              ? 'Updating replaces the installed version and resets its permissions. '
              : ''}
            Only install modules you trust. Select which tools can share results with your
            conversations and model.
          </p>
        )}
        {unavailable && (
          <p role="alert">
            This local pack has changed or is no longer available. Review the current version before
            using it.
          </p>
        )}
        <fieldset disabled={busy}>
          <legend className="mb-1 font-semibold">Tool permissions</legend>
          {manifest.tools.map((tool) => {
            const missing = tool.source && !catalog.sources.includes(tool.source);
            const granted = grants.includes(tool.name);
            return (
              <label key={tool.name} className="flex items-start gap-3 py-2.5">
                <Checkbox
                  className="mt-1"
                  checked={granted}
                  disabled={busy || (!!missing && !granted)}
                  onCheckedChange={(checked) =>
                    setGrants((list) =>
                      checked === true
                        ? [...list, tool.name]
                        : list.filter((name) => name !== tool.name)
                    )
                  }
                />
                <span className="min-w-0 break-words">
                  {tool.description}
                  <span className="block text-xs text-muted-foreground">
                    {tool.name}
                    {tool.source && ' · Reads ' + tool.source}
                    {missing ? ' · Source unavailable' : ''}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>
        {dependencies.length > 0 && (
          <div>
            <h3 className="font-semibold">Dependencies</h3>
            {dependencies.map(([repo, range]) => {
              const dependency = catalog.modules.find((m) => m.repository === repo);
              return (
                <div key={repo} className="flex flex-wrap items-center justify-between gap-2 py-1">
                  <span className="break-all">
                    {repo} {range} ·{' '}
                    {dependency
                      ? 'v' +
                        dependency.manifest.version +
                        (dependency.enabled ? ' enabled' : ' disabled')
                      : 'Not installed'}
                  </span>
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => choose(repo)}>
                    Select repository
                  </Button>
                </div>
              );
            })}
          </div>
        )}
        {review?.missing?.length ? (
          <p role="alert">
            Install or enable these dependencies first — {review.missing.join(', ')}
          </p>
        ) : null}
        {commit && (
          <p className="break-all text-muted-foreground">
            {manifest.wasm_sha256 ? 'WebAssembly' : 'JSON feed'} ·{' '}
            <a
              href={'https://github.com/' + repository + '/tree/' + commit}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Commit {commit.slice(0, 10)}
            </a>
          </p>
        )}
        {review && (
          <p className="break-all text-xs text-muted-foreground">
            Manifest SHA-256 · {item.digest}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {review && (
            <>
              <Button
                disabled={busy || !!review.missing?.length}
                onClick={() =>
                  void change(
                    () => modulesApi.install(review, grants),
                    manifest.name + ' installed.'
                  )
                }
              >
                {review.revision ? 'Update and enable' : 'Install module'}
              </Button>
              <Button disabled={busy} variant="outline" onClick={cancel}>
                Cancel
              </Button>
            </>
          )}
          {installed && (
            <>
              <Button
                disabled={busy || !changed}
                onClick={() =>
                  void change(
                    () => modulesApi.configure(installed, installed.enabled, grants),
                    'Permissions saved.'
                  )
                }
              >
                Save permissions
              </Button>
              <Button
                variant="outline"
                disabled={busy || !!changed || (!!unavailable && !installed.enabled)}
                onClick={() =>
                  void change(
                    () => modulesApi.configure(installed, !installed.enabled, installed.grants),
                    manifest.name + (installed.enabled ? ' disabled.' : ' enabled.')
                  )
                }
              >
                {installed.enabled ? 'Disable' : 'Enable'}
              </Button>
              {!manifest.local_pack && (
                <Button variant="outline" disabled={busy} onClick={() => choose(repository)}>
                  Choose version
                </Button>
              )}
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" className="text-destructive" disabled={busy}>
                    Remove
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remove {manifest.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This removes the module and all its tool permissions from your account.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() =>
                        void change(() => modulesApi.remove(installed), manifest.name + ' removed.')
                      }
                    >
                      Remove module
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          )}
        </div>
      </div>
    </details>
  );
}

function Catalog({ owner }: { owner: string }) {
  const id = useId();
  const source = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [ref, setRef] = useState('');
  const [review, setReview] = useState<ModuleReview>();
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const reviewPanel = useRef<HTMLDivElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  // A local pack and its permission review can be several screens apart on phones.
  useEffect(() => {
    if (feedback) notice.current?.scrollIntoView?.({ block: 'nearest' });
    else if (review) reviewPanel.current?.scrollIntoView?.({ block: 'start' });
  }, [review, feedback]);
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ['module-catalog', owner],
    queryFn: modulesApi.catalog,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 0,
    gcTime: 0,
  });
  const catalog = query.data;
  const locked = busy || query.isFetching;
  const denied = isApiError(query.error) && [401, 403].includes(query.error.status);
  const choose = (repo: string) => {
    setReview(undefined);
    setFeedback(undefined);
    setUrl('https://github.com/' + repo);
    setRef('');
    source.current?.focus();
    source.current?.scrollIntoView({ block: 'center' });
  };
  const run = async (task: () => Promise<void>) => {
    if (locked) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await task();
    } catch (error) {
      setFeedback({
        text: error instanceof Error ? error.message : 'The module request failed.',
        error: true,
      });
      if (isApiError(error) && [401, 403].includes(error.status)) await query.refetch();
    } finally {
      setBusy(false);
    }
  };
  const change: Action = (task, success) =>
    run(async () => {
      await task();
      setReview(undefined);
      setFeedback({ text: success });
      await query.refetch();
    });
  const local =
    catalog?.local.filter((pack) => !catalog.modules.some((item) => item.digest === pack.digest)) ??
    [];
  const controls = { busy: locked, change, choose, cancel: () => setReview(undefined) };
  return (
    <div className="mx-auto grid max-w-6xl gap-6 pb-6">
      <PageHeader
        title="Module Manager"
        tone="integration"
        description="Choose which tools your main agent can use in your conversations."
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/docs/modules">
                <BookOpen />
                Guide
              </Link>
            </Button>
            <Button
              variant="outline"
              disabled={locked}
              onClick={() => {
                setReview(undefined);
                setFeedback(undefined);
                void query.refetch();
              }}
            >
              <RefreshCw />
              Refresh
            </Button>
          </>
        }
      />
      {query.isPending ? (
        <AppState
          variant="loading"
          title="Loading modules"
          description="Checking installed modules and local packs."
        />
      ) : query.isError || !catalog ? (
        <AppState
          variant={denied ? 'permission' : 'error'}
          title={denied ? 'Administrator access required' : 'Could not load modules'}
          description={
            denied
              ? 'Use an active Open Agency administrator account with permission to manage integrations.'
              : (query.error?.message ?? 'Refresh the catalog to try again.')
          }
        />
      ) : (
        <>
          {feedback && (
            <p
              ref={notice}
              role={feedback.error ? 'alert' : 'status'}
              className={
                'rounded-xl border bg-card px-4 py-3 text-sm ' +
                (feedback.error ? 'text-destructive' : 'text-foreground')
              }
            >
              {feedback.text}
            </p>
          )}
          <section className="grid gap-3" aria-label="Installed modules">
            <h2 className="agency-display text-xl">Installed modules</h2>
            {catalog.modules.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No modules installed yet. Review a local pack or a GitHub repository below.
              </p>
            )}
            {catalog.modules.map((item) => (
              <ModuleRow
                key={item.manifest.id + ':' + item.revision}
                catalog={catalog}
                selection={{ installed: item }}
                {...controls}
              />
            ))}
          </section>
          {(local.length > 0 || catalog.setup.length > 0) && (
            <section className="grid gap-3" aria-label="Local packs">
              <h2 className="agency-display text-xl">Available locally</h2>
              {local.map((pack) => (
                <div
                  key={pack.digest}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4"
                >
                  <span>
                    {pack.manifest.name} · v{pack.manifest.version}
                  </span>
                  <Button
                    variant="outline"
                    disabled={locked}
                    onClick={() => {
                      setFeedback(undefined);
                      setReview({
                        ...pack,
                        revision:
                          catalog.modules.find((m) => m.manifest.id === pack.manifest.id)
                            ?.revision ?? null,
                      });
                    }}
                  >
                    Review pack
                  </Button>
                </div>
              ))}
              {catalog.setup.map((item) => (
                <details key={item.name} className="rounded-2xl border bg-card p-4 text-sm">
                  <summary className="cursor-pointer">{item.name} · Setup required</summary>
                  <p className="pt-3">{item.hint}</p>
                </details>
              ))}
            </section>
          )}
          <FormSection
            title="Add from GitHub"
            description="Review a public repository and its requested permissions before installation."
            icon={<ShieldCheck />}
          >
            <form
              className="grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  setReview(undefined);
                  setReview(await modulesApi.preview(url.trim(), ref.trim()));
                });
              }}
            >
              <FormFieldGroup columns={2}>
                <FormField label="Repository URL" htmlFor={id + '-url'} required>
                  <Input
                    id={id + '-url'}
                    ref={source}
                    disabled={locked}
                    type="url"
                    required
                    maxLength={200}
                    placeholder="https://github.com/owner/repository"
                    value={url}
                    onChange={(e) => {
                      setReview(undefined);
                      setUrl(e.target.value);
                    }}
                  />
                </FormField>
                <FormField label="Branch, tag or commit" htmlFor={id + '-ref'} optional>
                  <Input
                    id={id + '-ref'}
                    disabled={locked}
                    maxLength={128}
                    placeholder="Default branch"
                    value={ref}
                    onChange={(e) => {
                      setReview(undefined);
                      setRef(e.target.value);
                    }}
                  />
                </FormField>
              </FormFieldGroup>
              <Button className="justify-self-start" type="submit" disabled={locked || !url.trim()}>
                Review module
              </Button>
            </form>
          </FormSection>
          {review && (
            <div ref={reviewPanel} className="scroll-mt-4">
              <ModuleRow
                key={review.digest}
                catalog={catalog}
                selection={{ review }}
                {...controls}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function ModuleManagerWorkspace() {
  const { data: session } = useSession();
  const owner = session?.user?.id;
  return owner ? (
    <Catalog owner={owner} key={owner} />
  ) : (
    <AppState
      variant="loading"
      title="Loading modules"
      description="Checking your Open Agency session."
    />
  );
}
