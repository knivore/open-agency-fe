import { type ReactNode, useState } from 'react';
import type { ExecutionArtifact } from '@/types/runtime';
import { isRecord } from '@/lib/utils';
import { Badge } from '@/components/library/shadcn/badge';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/library/shadcn/card';
import { Button } from '@/components/library/shadcn/button';
import {
  cleanPayloadText,
  parseDisplayJsonText,
  finalOutputFromPayload,
  outputTextFromValue,
  outputPayloadNodeOutputs,
} from './eventPayload';
import { MarkdownBlock, PayloadValue } from './PayloadFields';

export function ArtifactCard({ artifact }: { artifact: ExecutionArtifact }) {
  const contentText = cleanPayloadText(artifact.content_text);
  const contentJson = artifact.content_json;
  const hasJsonContent = isRecord(contentJson);

  return (
    <div className="rounded-lg border border-neutral-200 p-4 text-sm dark:border-white/10 dark:bg-[rgba(9,15,27,0.82)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium text-neutral-900 dark:text-neutral-100">
            {artifact.name || artifact.id}
          </p>
          {artifact.uri ? (
            <p className="mt-1 wrap-break-word font-mono text-xs text-neutral-500 dark:text-neutral-400">
              {artifact.uri}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">{artifact.artifact_type || 'artifact'}</Badge>
          {artifact.media_type ? <Badge variant="secondary">{artifact.media_type}</Badge> : null}
          {artifact.size_bytes != null ? (
            <Badge variant="outline">{artifact.size_bytes} bytes</Badge>
          ) : null}
        </div>
      </div>

      {contentText ? (
        <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-white/4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Content
          </p>
          <div className="max-h-72 overflow-auto pr-1">
            <MarkdownBlock>{contentText}</MarkdownBlock>
          </div>
        </div>
      ) : hasJsonContent ? (
        <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 p-3 dark:border-white/10 dark:bg-white/4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
            Content JSON
          </p>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap text-xs text-neutral-700 dark:text-neutral-300">
            {JSON.stringify(contentJson, null, 2)}
          </pre>
        </div>
      ) : (
        <p className="mt-3 text-sm text-neutral-500 dark:text-neutral-400">
          No inline content is attached to this artifact. Use the URI as the artifact reference.
        </p>
      )}
    </div>
  );
}

function OutputContent({ value }: { value: string }) {
  const structuredValue = parseDisplayJsonText(value);

  return (
    <div className="max-h-80 min-w-0 max-w-full overflow-auto pr-1">
      {structuredValue ? (
        <PayloadValue value={structuredValue} />
      ) : (
        <MarkdownBlock>{value}</MarkdownBlock>
      )}
    </div>
  );
}

function OutputPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 max-w-full rounded-lg border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/4">
      <p className="mb-2 min-w-0 text-xs font-semibold uppercase tracking-wide text-neutral-500 [overflow-wrap:anywhere] dark:text-neutral-400">
        {title}
      </p>
      {children}
    </section>
  );
}

export function RunOutputs({
  outputPayload,
  stateNodeOutputs,
  artifacts,
  isLoadingArtifacts,
}: {
  outputPayload?: Record<string, unknown> | null;
  stateNodeOutputs?: Record<string, unknown>;
  artifacts: ExecutionArtifact[];
  isLoadingArtifacts: boolean;
}) {
  const [showNodeOutputDiagnostics, setShowNodeOutputDiagnostics] = useState(false);
  const primaryOutput = outputPayload
    ? (finalOutputFromPayload(outputPayload) ?? outputTextFromValue(outputPayload))
    : null;
  const outputNodeOutputs = outputPayloadNodeOutputs(outputPayload);
  const nodeOutputs =
    Object.keys(outputNodeOutputs).length > 0 ? outputNodeOutputs : (stateNodeOutputs ?? {});
  const nodeOutputEntries = Object.entries(nodeOutputs);
  const contentArtifacts = artifacts.filter(
    (artifact) => artifact.content_text || artifact.content_json
  );
  const visibleArtifacts = contentArtifacts.filter((artifact) => {
    const artifactText = cleanPayloadText(artifact.content_text);
    return !primaryOutput || artifactText !== primaryOutput;
  });
  const hasOutput =
    Boolean(primaryOutput) || nodeOutputEntries.length > 0 || visibleArtifacts.length > 0;

  return (
    <Card className="min-w-0 max-w-full overflow-hidden">
      <CardHeader>
        <CardTitle>Run Outputs</CardTitle>
        <CardDescription>
          Canonical result first, with intermediate node diagnostics available when needed.
        </CardDescription>
      </CardHeader>
      <CardContent className="min-w-0 space-y-4">
        {!hasOutput && isLoadingArtifacts ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Loading output artifacts...
          </p>
        ) : !hasOutput ? (
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            No structured output or inline artifacts were reported for this run.
          </p>
        ) : null}

        {primaryOutput ? (
          <OutputPanel title="Primary output">
            <OutputContent value={primaryOutput} />
          </OutputPanel>
        ) : null}

        {nodeOutputEntries.length > 0 ? (
          <OutputPanel title="Node outputs">
            <div className="space-y-3">
              <p className="text-sm text-neutral-600 dark:text-neutral-300">
                {nodeOutputEntries.length} intermediate node output
                {nodeOutputEntries.length === 1 ? '' : 's'} hidden from the main result.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowNodeOutputDiagnostics((current) => !current)}
              >
                {showNodeOutputDiagnostics ? 'Hide diagnostics' : 'Show diagnostics'}
              </Button>
              {showNodeOutputDiagnostics ? (
                <div className="grid min-w-0 gap-3">
                  {nodeOutputEntries.map(([nodeId, value]) => (
                    <div
                      key={nodeId}
                      className="min-w-0 rounded-md border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[rgba(10,17,30,0.78)]"
                    >
                      <p className="mb-2 min-w-0 font-mono text-xs text-neutral-500 [overflow-wrap:anywhere] dark:text-neutral-400">
                        {nodeId}
                      </p>
                      <PayloadValue value={value} />
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </OutputPanel>
        ) : null}

        {visibleArtifacts.length > 0 ? (
          <OutputPanel title="Output artifacts">
            <div className="space-y-3">
              {visibleArtifacts.map((artifact) => (
                <ArtifactCard key={artifact.id} artifact={artifact} />
              ))}
            </div>
          </OutputPanel>
        ) : null}
      </CardContent>
    </Card>
  );
}
