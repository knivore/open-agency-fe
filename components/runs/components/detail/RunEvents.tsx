import { MessageSquare, Sparkles, FileText, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ExecutionEventRecord } from '@/types/runtime';
import { hashString } from '@/lib/hashString';
import { Badge } from '@/components/library/shadcn/badge';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/library/shadcn/table';
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from '@/components/library/shadcn/accordion';
import { actorLabel, orderEventsLatestFirst, formatDate } from './runValues';
import {
  cleanPayloadText,
  filterPayloadEntries,
  hasThoughtParseError,
  isUnavailableThought,
  payloadThought,
  finalOutputFromPayload,
  stripFinalOutputLabel,
  finalOutputForEvents,
  finalOutputArtifactForEvents,
  payloadText,
  sanitizeDisplayPayload,
  eventPrimaryOutput,
  summarizeEventPayload,
  showEventDetails,
} from './eventPayload';
import {
  MissingThought,
  PayloadValue,
  MarkdownBlock,
  PayloadFields,
  PrimitivePayloadValue,
} from './PayloadFields';

const STORY_EVENT_TYPES_WITH_FRIENDLY_LABEL = new Set([
  'artifact.created',
  'execution.completed',
  'execution.created',
  'execution.started',
  'llm.request.created',
  'llm.response.created',
]);

const EVENT_CHAT_PALETTE = [
  {
    bubble:
      'border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-500/30 dark:bg-sky-500/12 dark:text-sky-100',
    chip: 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200',
    align: 'items-start',
  },
  {
    bubble:
      'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-100',
    chip: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200',
    align: 'items-end',
  },
  {
    bubble:
      'border-violet-200 bg-violet-50 text-violet-950 dark:border-violet-500/30 dark:bg-violet-500/12 dark:text-violet-100',
    chip: 'bg-violet-100 text-violet-800 dark:bg-violet-500/15 dark:text-violet-200',
    align: 'items-start',
  },
  {
    bubble:
      'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-100',
    chip: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200',
    align: 'items-end',
  },
];

function eventChatPalette(event: ExecutionEventRecord) {
  if ((event.actor_type || '').toLowerCase() === 'system') {
    return {
      bubble:
        'border-neutral-200 bg-neutral-50 text-neutral-900 dark:border-white/10 dark:bg-white/5 dark:text-neutral-100',
      chip: 'bg-neutral-200 text-neutral-700 dark:bg-white/10 dark:text-neutral-300',
      align: 'items-center',
    };
  }

  return EVENT_CHAT_PALETTE[hashString(actorLabel(event)) % EVENT_CHAT_PALETTE.length];
}

function EventTitle({ event }: { event: ExecutionEventRecord }) {
  if (event.event_type === 'agent.message.created') {
    return <>Agent update</>;
  }

  if (event.event_type === 'llm.request.created') {
    return <>LLM request sent</>;
  }

  if (event.event_type === 'llm.response.created') {
    return <>LLM response received</>;
  }

  if (event.event_type === 'artifact.created') {
    return <>Artifact created</>;
  }

  if (event.event_type === 'execution.completed') {
    return <>Execution completed</>;
  }

  if (event.event_type === 'execution.started') {
    return <>Execution started</>;
  }

  if (event.event_type === 'execution.created') {
    return <>Execution created</>;
  }

  return <>{event.event_type}</>;
}

function EventIcon({ event }: { event: ExecutionEventRecord }) {
  if (event.event_type === 'agent.message.created') {
    return <MessageSquare className="h-4 w-4" />;
  }

  if (event.event_type === 'llm.response.created') {
    return <Sparkles className="h-4 w-4" />;
  }

  if (event.event_type === 'artifact.created') {
    return <FileText className="h-4 w-4" />;
  }

  if (event.event_type === 'execution.completed') {
    return <CheckCircle2 className="h-4 w-4" />;
  }

  return <MessageSquare className="h-4 w-4" />;
}

function PayloadSection({
  title,
  children,
  scrollable = false,
}: {
  title: string;
  children: ReactNode;
  scrollable?: boolean;
}) {
  return (
    <section className="rounded-md border border-black/10 bg-white/70 p-3 dark:border-white/10 dark:bg-white/[0.07]">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-300">
        {title}
      </p>
      <div className={scrollable ? 'max-h-72 overflow-auto pr-1' : ''}>{children}</div>
    </section>
  );
}

function ThoughtSection({ payload }: { payload: Record<string, unknown> }) {
  const failed = hasThoughtParseError(payload);
  if (!failed && !('thought' in payload || 'Thought' in payload)) return null;
  const thought = payloadThought(payload);
  return (
    <PayloadSection title="Thought">
      {failed || isUnavailableThought(thought) ? (
        <MissingThought />
      ) : (
        <PayloadValue value={thought} fieldKey="thought" />
      )}
    </PayloadSection>
  );
}
function LlmResponseDetails({ payload }: { payload: Record<string, unknown> }) {
  const output = cleanPayloadText(payload.output) ?? cleanPayloadText(payload.Output);
  const text = cleanPayloadText(payload.text) ?? cleanPayloadText(payload.Text);
  const primary = output ?? text;
  const hasDistinctText = Boolean(output && text && output.trim() !== text.trim());
  const otherEntries = filterPayloadEntries(payload, ['output', 'text', 'thought', 'content']);

  return (
    <div className="space-y-3">
      <ThoughtSection payload={payload} />
      {primary ? (
        <PayloadSection title="Response" scrollable>
          <MarkdownBlock>{primary}</MarkdownBlock>
        </PayloadSection>
      ) : null}
      {hasDistinctText && text ? (
        <PayloadSection title="Text" scrollable>
          <MarkdownBlock>{text}</MarkdownBlock>
        </PayloadSection>
      ) : null}
      {otherEntries.length > 0 ? <PayloadFields entries={otherEntries} depth={0} /> : null}
    </div>
  );
}

function LlmRequestDetails({ payload }: { payload: Record<string, unknown> }) {
  const entries = filterPayloadEntries(payload, ['thought']);

  return (
    <div className="space-y-3">
      <ThoughtSection payload={payload} />
      {entries.length > 0 ? <PayloadFields entries={entries} depth={0} /> : null}
    </div>
  );
}

function CompletionDetails({ payload }: { payload: Record<string, unknown> }) {
  const output = finalOutputFromPayload(payload);
  const error = cleanPayloadText(payload.error);
  const otherEntries = filterPayloadEntries(payload, [
    'output',
    'final_output',
    'finaloutput',
    'error',
    'content',
  ]);

  return (
    <div className="space-y-3">
      {error ? (
        <PayloadSection title="Error">
          <PrimitivePayloadValue value={error} />
        </PayloadSection>
      ) : null}
      {output ? (
        <PayloadSection title="Final output" scrollable>
          <MarkdownBlock>{stripFinalOutputLabel(output)}</MarkdownBlock>
        </PayloadSection>
      ) : null}
      {otherEntries.length > 0 ? <PayloadFields entries={otherEntries} depth={0} /> : null}
    </div>
  );
}

function AgentMessageDetails({ payload }: { payload: Record<string, unknown> }) {
  const entries = filterPayloadEntries(payload, [
    'content',
    'message',
    'summary',
    'output',
    'text',
    'final_output',
  ]);

  if (entries.length === 0) {
    return (
      <p className="text-sm text-neutral-500 dark:text-neutral-400">
        No additional payload fields.
      </p>
    );
  }

  return <PayloadFields entries={entries} depth={0} />;
}

function EventPayloadDetails({ event }: { event: ExecutionEventRecord }) {
  const payload = event.payload ?? {};

  if (event.event_type === 'agent.message.created') {
    return <AgentMessageDetails payload={payload} />;
  }

  if (event.event_type === 'llm.response.created') {
    return <LlmResponseDetails payload={payload} />;
  }

  if (event.event_type === 'llm.request.created') {
    return <LlmRequestDetails payload={payload} />;
  }

  if (event.event_type === 'execution.completed') {
    return <CompletionDetails payload={payload} />;
  }

  return <PayloadValue value={payload} />;
}

function RunStoryOverview({ events }: { events: ExecutionEventRecord[] }) {
  const finalOutput = finalOutputForEvents(events);
  const finalOutputArtifact = finalOutputArtifactForEvents(events);
  const llmResponseCount = events.filter(
    (event) => event.event_type === 'llm.response.created'
  ).length;
  const artifactCount = events.filter((event) => event.event_type === 'artifact.created').length;

  return (
    <section className="rounded-lg border border-neutral-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[rgba(10,17,30,0.84)]">
      <div className="flex flex-wrap gap-2">
        <Badge variant="outline">{events.length} events</Badge>
        <Badge variant="outline">{llmResponseCount} LLM responses</Badge>
        <Badge variant="outline">{artifactCount} artifacts</Badge>
      </div>
      {finalOutput ? (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-100">
          <div className="mb-2 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <h3 className="text-sm font-semibold">Final output</h3>
          </div>
          <MarkdownBlock>{finalOutput}</MarkdownBlock>
        </div>
      ) : finalOutputArtifact ? (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-emerald-950 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-100">
          <div className="mb-2 flex items-center gap-2">
            <FileText className="h-4 w-4" />
            <h3 className="text-sm font-semibold">Final output artifact</h3>
          </div>
          <p className="text-sm">
            The run completed and saved its final answer as{' '}
            <span className="font-medium">
              {payloadText(finalOutputArtifact.payload ?? {}, ['name', 'Name']) ?? 'an artifact'}
            </span>
            .
          </p>
          {payloadText(finalOutputArtifact.payload ?? {}, ['uri', 'Uri']) ? (
            <p className="mt-2 wrap-break-word font-mono text-xs text-emerald-800 dark:text-emerald-200">
              {payloadText(finalOutputArtifact.payload ?? {}, ['uri', 'Uri'])}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">
          No final output has been reported for this run yet.
        </p>
      )}
    </section>
  );
}

export function EventRowsView({ events }: { events: ExecutionEventRecord[] }) {
  const orderedEvents = orderEventsLatestFirst(events);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Seq</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Actor</TableHead>
          <TableHead>Timestamp</TableHead>
          <TableHead>Payload</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {orderedEvents.map((event) => (
          <TableRow key={event.id}>
            <TableCell>{event.sequence}</TableCell>
            <TableCell>{event.event_type}</TableCell>
            <TableCell>{actorLabel(event)}</TableCell>
            <TableCell>{formatDate(event.timestamp)}</TableCell>
            <TableCell className="max-w-80">
              <pre className="max-h-24 overflow-auto whitespace-pre-wrap text-xs text-neutral-600 dark:text-neutral-300">
                {JSON.stringify(sanitizeDisplayPayload(event.payload || {}), null, 2)}
              </pre>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function EventStoryView({ events }: { events: ExecutionEventRecord[] }) {
  const orderedEvents = orderEventsLatestFirst(events);

  return (
    <div className="space-y-4">
      <RunStoryOverview events={events} />
      {orderedEvents.map((event) => {
        const palette = eventChatPalette(event);
        const isSystem = (event.actor_type || '').toLowerCase() === 'system';
        const primaryOutput = eventPrimaryOutput(event);
        const summary = primaryOutput ?? summarizeEventPayload(event);
        const summaryIsLong = summary.length > 220 || summary.includes('\n');
        const showRawEventType = STORY_EVENT_TYPES_WITH_FRIENDLY_LABEL.has(event.event_type);
        const detailsVisible = showEventDetails(event);

        return (
          <article key={event.id} className={`flex flex-col ${palette.align}`}>
            <div
              className={`w-full max-w-215 rounded-lg border px-4 py-3 shadow-sm ${palette.bubble}`}
            >
              <div className="flex items-start gap-3">
                <div className={`mt-0.5 rounded-full p-2 ${palette.chip}`}>
                  <EventIcon event={event} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`rounded-full px-2 py-0.5 font-medium ${palette.chip}`}>
                      {actorLabel(event)}
                    </span>
                    <span className="font-semibold">
                      <EventTitle event={event} />
                    </span>
                    {showRawEventType ? (
                      <span className="text-current/65">{event.event_type}</span>
                    ) : null}
                    <span className="text-current/65">#{event.sequence}</span>
                    <span className="text-current/65">{formatDate(event.timestamp)}</span>
                    {event.task_id ? (
                      <span className="text-current/65">Task: {event.task_id}</span>
                    ) : null}
                  </div>
                  <div className={`mt-2 wrap-break-word text-sm ${isSystem ? 'text-center' : ''}`}>
                    {summaryIsLong ? (
                      <MarkdownBlock compact>{summary}</MarkdownBlock>
                    ) : (
                      <p>{summary}</p>
                    )}
                  </div>
                </div>
              </div>
              {detailsVisible ? (
                <div className="mt-3">
                  <Accordion type="single" collapsible>
                    <AccordionItem
                      value={`details-${event.id}`}
                      className="rounded-md border border-black/10 bg-white/70 px-3 dark:border-white/10 dark:bg-white/8"
                    >
                      <AccordionTrigger className="py-3 text-xs font-semibold uppercase tracking-wide text-current/60 hover:no-underline">
                        Details
                      </AccordionTrigger>
                      <AccordionContent className="pt-1">
                        <div className="text-xs text-neutral-800 dark:text-neutral-100">
                          <EventPayloadDetails event={event} />
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </div>
              ) : null}
            </div>
          </article>
        );
      })}
    </div>
  );
}
