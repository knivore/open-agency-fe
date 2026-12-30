import ReactMarkdown from 'react-markdown';
import { Badge } from '@/components/library/shadcn/badge';
import { isRecord } from '@/lib/utils';
import {
  normalizeMarkdownLikeText,
  isUnavailableThought,
  textLikeField,
  formatPayloadKey,
} from './eventPayload';

export function MarkdownBlock({
  children,
  compact = false,
}: {
  children: string;
  compact?: boolean;
}) {
  const normalized = normalizeMarkdownLikeText(children);

  return (
    <div
      className={`min-w-0 max-w-full [overflow-wrap:anywhere] ${compact ? 'space-y-1 text-sm' : 'space-y-3 text-sm leading-6'}`}
    >
      <ReactMarkdown
        components={{
          a: ({ children: linkChildren, href }) => (
            <a
              href={href}
              className="font-medium text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
              target={href?.startsWith('http') ? '_blank' : undefined}
              rel={href?.startsWith('http') ? 'noreferrer' : undefined}
            >
              {linkChildren}
            </a>
          ),
          code: ({ children: codeChildren }) => (
            <code className="max-w-full whitespace-pre-wrap rounded bg-black/5 px-1 py-0.5 font-mono text-[0.9em] text-neutral-900 [overflow-wrap:anywhere] dark:bg-white/10 dark:text-neutral-100">
              {codeChildren}
            </code>
          ),
          h1: ({ children: headingChildren }) => (
            <h3 className="text-base font-semibold text-neutral-950 dark:text-neutral-50">
              {headingChildren}
            </h3>
          ),
          h2: ({ children: headingChildren }) => (
            <h3 className="text-base font-semibold text-neutral-950 dark:text-neutral-50">
              {headingChildren}
            </h3>
          ),
          h3: ({ children: headingChildren }) => (
            <h4 className="text-sm font-semibold text-neutral-950 dark:text-neutral-50">
              {headingChildren}
            </h4>
          ),
          li: ({ children: listChildren }) => (
            <li className="ml-4 list-disc pl-1">{listChildren}</li>
          ),
          ol: ({ children: listChildren }) => <ol className="space-y-1">{listChildren}</ol>,
          pre: ({ children: preChildren }) => (
            <pre className="max-w-full overflow-auto whitespace-pre-wrap rounded-md bg-black/5 p-3 font-mono text-xs [overflow-wrap:anywhere] dark:bg-white/10">
              {preChildren}
            </pre>
          ),
          p: ({ children: paragraphChildren }) => <p>{paragraphChildren}</p>,
          ul: ({ children: listChildren }) => <ul className="space-y-1">{listChildren}</ul>,
        }}
      >
        {normalized}
      </ReactMarkdown>
    </div>
  );
}

export function MissingThought() {
  return (
    <div className="rounded-md border border-dashed border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-500 dark:border-white/10 dark:bg-white/4 dark:text-neutral-400">
      Thought not available in a readable format. The runtime marked this as a parser miss, not
      model content.
    </div>
  );
}

export function PrimitivePayloadValue({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === '') {
    return <span className="text-neutral-400 dark:text-neutral-500">—</span>;
  }

  if (typeof value === 'boolean') {
    return <Badge variant="outline">{value ? 'true' : 'false'}</Badge>;
  }

  if (typeof value === 'number') {
    return <span className="font-mono text-xs">{value}</span>;
  }

  if (typeof value === 'string' && value.includes('\n')) {
    return <MarkdownBlock compact>{value}</MarkdownBlock>;
  }

  return <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{String(value)}</span>;
}

function MessagePayloadList({ messages }: { messages: unknown[] }) {
  return (
    <div className="min-w-0 space-y-2">
      {messages.map((message, index) => {
        const record = isRecord(message) ? message : {};
        const role = typeof record.role === 'string' ? record.role : `message ${index + 1}`;
        const content = record.content;

        return (
          <div
            key={`${role}-${index}`}
            className="min-w-0 rounded-md border border-black/10 bg-white/70 p-3 dark:border-white/10 dark:bg-white/5"
          >
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{role}</Badge>
              {typeof record.name === 'string' && record.name ? (
                <span className="text-xs text-neutral-500 dark:text-neutral-400">
                  {record.name}
                </span>
              ) : null}
            </div>
            <PayloadValue value={content} depth={1} fieldKey="content" />
          </div>
        );
      })}
    </div>
  );
}

export function PayloadValue({
  value,
  depth = 0,
  fieldKey,
}: {
  value: unknown;
  depth?: number;
  fieldKey?: string;
}) {
  if (fieldKey?.toLowerCase() === 'thought' && isUnavailableThought(value)) {
    return <MissingThought />;
  }

  if (typeof value === 'string' && (value.includes('\n') || textLikeField(fieldKey))) {
    return <MarkdownBlock compact>{value}</MarkdownBlock>;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-neutral-400 dark:text-neutral-500">Empty list</span>;
    }

    if (depth > 2) {
      return <span className="text-neutral-500 dark:text-neutral-400">{value.length} items</span>;
    }

    return (
      <div className="space-y-2">
        {value.map((item, index) => (
          <div
            key={index}
            className="rounded-md border border-black/10 bg-white/60 p-2 dark:border-white/10 dark:bg-white/4"
          >
            <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
              Item {index + 1}
            </div>
            <PayloadValue value={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }

  if (isRecord(value)) {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    if (entries.length === 0) {
      return <span className="text-neutral-400 dark:text-neutral-500">Empty object</span>;
    }

    if (Array.isArray(value.messages)) {
      const otherEntries = entries.filter(([key]) => key !== 'messages');
      return (
        <div className="space-y-3">
          <MessagePayloadList messages={value.messages} />
          {otherEntries.length > 0 ? <PayloadFields entries={otherEntries} depth={depth} /> : null}
        </div>
      );
    }

    return <PayloadFields entries={entries} depth={depth} />;
  }

  return <PrimitivePayloadValue value={value} />;
}

export function PayloadFields({
  entries,
  depth,
}: {
  entries: Array<[string, unknown]>;
  depth: number;
}) {
  return (
    <dl className="grid min-w-0 gap-2">
      {entries.map(([key, value]) => (
        <div
          key={key}
          className={
            depth === 0
              ? 'min-w-0 rounded-md border border-black/10 bg-white/60 p-2 dark:border-white/10 dark:bg-white/6'
              : 'min-w-0'
          }
        >
          <dt className="min-w-0 text-[11px] font-medium uppercase tracking-wide text-neutral-500 [overflow-wrap:anywhere] dark:text-neutral-400">
            {formatPayloadKey(key)}
          </dt>
          <dd className="mt-1 min-w-0 text-sm text-neutral-800 dark:text-neutral-100">
            <PayloadValue value={value} depth={depth + 1} fieldKey={key} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
