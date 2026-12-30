import { BookOpen, Clock3, CheckCircle2, CircleAlert, ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FormSection, FormFieldGroup, FormField } from '@/components/app-shell/FormSection';
import type { ConnectorSetup } from './useConnectorSetup';
import WhatsAppNotificationSetup from '../WhatsAppNotificationSetup';
import TelegramNotificationSetup from '../TelegramNotificationSetup';
import { Input } from '../../library/shadcn/input';
import { Badge } from '../../library/shadcn/badge';

export function ConnectorSetupGuide({ model }: { model: ConnectorSetup }) {
  const {
    backendKey,
    latestInstallation,
    setupStage,
    setupSession,
    provider,
    nameTouched,
    name,
    setName,
    setNameTouched,
    saveMutation,
    effectiveCapability,
    onecliSetupGuide,
  } = model;
  return (
    <>
      {' '}
      {backendKey === 'whatsapp-cloud-api' && latestInstallation?.status === 'active' ? (
        <WhatsAppNotificationSetup installation={latestInstallation} mode="business" />
      ) : null}
      {backendKey === 'telegram-bot' && latestInstallation?.status === 'active' ? (
        <TelegramNotificationSetup installation={latestInstallation} />
      ) : null}
      <ol
        aria-label="Connector setup progress"
        className="grid grid-cols-3 gap-2 rounded-xl border border-neutral-200 bg-neutral-50 p-2 dark:border-white/10 dark:bg-slate-950/70"
      >
        {['Prepare', 'Connect in OneCLI', 'Verify'].map((label, index) => {
          const step = index + 1;
          const active = step === setupStage;
          const complete = step < setupStage;
          return (
            <li
              key={label}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'rounded-lg px-2 py-2 text-center text-xs font-medium',
                active
                  ? 'bg-sky-600 text-white shadow-sm'
                  : complete
                    ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200'
                    : 'text-neutral-500 dark:text-slate-400'
              )}
            >
              <span className="block text-[10px] uppercase tracking-[0.12em]">Step {step}</span>
              <span className="mt-0.5 block">{label}</span>
            </li>
          );
        })}
      </ol>
      {!setupSession ? (
        <FormSection
          title="Connection details"
          description="Use a name people and agents can recognize. Authentication remains managed by the connector."
        >
          <FormFieldGroup columns={2}>
            <FormField
              label="Display name"
              htmlFor={`${provider.id}-setup-display-name`}
              description="For example, Support Discord or Personal Telegram."
              error={nameTouched && !name.trim() ? 'Enter a connection name.' : undefined}
              required
            >
              <Input
                id={`${provider.id}-setup-display-name`}
                required
                aria-label="Display Name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                onBlur={() => setNameTouched(true)}
                aria-invalid={nameTouched && !name.trim()}
                aria-describedby={`${provider.id}-setup-display-name-feedback`}
                disabled={saveMutation.isPending}
              />
            </FormField>
            <FormField
              label="Auth model"
              htmlFor={`${provider.id}-setup-auth-model`}
              description="Defined by this connector and cannot be changed here."
              disabled
            >
              <Input
                id={`${provider.id}-setup-auth-model`}
                aria-label="Auth Model"
                value={effectiveCapability.authModel}
                readOnly
                aria-describedby={`${provider.id}-setup-auth-model-feedback`}
              />
            </FormField>
          </FormFieldGroup>
        </FormSection>
      ) : null}
      {!setupSession && onecliSetupGuide.steps?.length ? (
        <details
          data-testid={`provider-setup-guide-${backendKey}`}
          className="overflow-hidden rounded-xl border border-sky-200 bg-white shadow-sm dark:border-sky-400/20 dark:bg-slate-950/80"
        >
          <summary className="cursor-pointer list-none border-b border-sky-100 bg-linear-to-br from-sky-50 via-white to-cyan-50 px-4 py-4 dark:border-sky-400/15 dark:from-sky-500/12 dark:via-slate-950 dark:to-cyan-500/8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white shadow-sm shadow-sky-600/20 dark:bg-sky-500">
                  <BookOpen className="size-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-neutral-950 dark:text-slate-50">
                    Provider setup guide
                  </p>
                  <p className="mt-1 max-w-2xl text-xs leading-5 text-neutral-600 dark:text-slate-300">
                    Complete the provider-side work first, then use the secure OneCLI handoff below.
                    Secret values should never be pasted into Open Agency metadata.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onecliSetupGuide.estimatedMinutes ? (
                  <Badge variant="outline" className="gap-1.5 bg-white/75 dark:bg-slate-950/70">
                    <Clock3 className="size-3" aria-hidden="true" />
                    About {onecliSetupGuide.estimatedMinutes} min
                  </Badge>
                ) : null}
                {onecliSetupGuide.reviewedAt ? (
                  <Badge variant="outline" className="bg-white/75 dark:bg-slate-950/70">
                    Reviewed {onecliSetupGuide.reviewedAt}
                  </Badge>
                ) : null}
              </div>
            </div>
          </summary>

          <div className="space-y-5 p-4">
            {onecliSetupGuide.prerequisites?.length ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                  Before you start
                </p>
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  {onecliSetupGuide.prerequisites.map((prerequisite) => (
                    <div
                      key={prerequisite}
                      className="flex gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2.5 text-xs leading-5 text-neutral-700 dark:border-white/10 dark:bg-white/4 dark:text-slate-200"
                    >
                      <CheckCircle2
                        className="mt-0.5 size-3.5 shrink-0 text-sky-600 dark:text-sky-400"
                        aria-hidden="true"
                      />
                      <span>{prerequisite}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500 dark:text-slate-400">
                Setup steps
              </p>
              <ol className="mt-3 space-y-3">
                {onecliSetupGuide.steps.map((step, index) => (
                  <li key={`${step.title}-${index}`} className="relative flex gap-3">
                    {index < onecliSetupGuide.steps!.length - 1 ? (
                      <span
                        className="absolute left-[15px] top-8 h-[calc(100%+0.25rem)] w-px bg-sky-200 dark:bg-sky-400/25"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-2 border-sky-200 bg-sky-50 text-xs font-semibold text-sky-700 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1 rounded-lg border border-neutral-200 px-3 py-3 dark:border-white/10">
                      <p className="text-sm font-medium text-neutral-900 dark:text-slate-100">
                        {step.title}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-slate-300">
                        {step.description}
                      </p>
                      {step.details?.length ? (
                        <ul className="mt-2 space-y-1.5 border-l-2 border-sky-100 pl-3 text-xs leading-5 text-neutral-500 dark:border-sky-400/20 dark:text-slate-400">
                          {step.details.map((detail) => (
                            <li key={detail}>{detail}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              {onecliSetupGuide.verification?.length ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-400/20 dark:bg-emerald-500/8">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-950 dark:text-emerald-100">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Verify it works
                  </div>
                  <ul className="mt-2 space-y-2 text-xs leading-5 text-emerald-900 dark:text-emerald-200">
                    {onecliSetupGuide.verification.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span className="mt-2 size-1 shrink-0 rounded-full bg-emerald-500" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {onecliSetupGuide.troubleshooting?.length ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-400/20 dark:bg-amber-500/8">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-950 dark:text-amber-100">
                    <CircleAlert className="size-3.5" aria-hidden="true" />
                    Common blockers
                  </div>
                  <dl className="mt-2 space-y-2 text-xs leading-5">
                    {onecliSetupGuide.troubleshooting.map((item) => (
                      <div key={item.issue}>
                        <dt className="font-medium text-amber-950 dark:text-amber-100">
                          {item.issue}
                        </dt>
                        <dd className="text-amber-900 dark:text-amber-200">{item.resolution}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}
            </div>

            {onecliSetupGuide.resources?.length ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-4 dark:border-white/8">
                <span className="mr-1 text-xs font-medium text-neutral-500 dark:text-slate-400">
                  Official documentation
                </span>
                {onecliSetupGuide.resources.map((resource) => (
                  <a
                    key={resource.url}
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-700 transition-colors hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:border-white/10 dark:bg-white/4 dark:text-slate-200 dark:hover:border-sky-400/30 dark:hover:bg-sky-500/10"
                  >
                    {resource.label}
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                ))}
              </div>
            ) : null}
          </div>
        </details>
      ) : null}
    </>
  );
}
