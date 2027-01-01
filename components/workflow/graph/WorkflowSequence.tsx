import { useState } from 'react';
import { NativeSelect } from '@/components/library/shadcn/select';
import { workflowGraphEdgeTypes as types } from '@/lib/workflows/workflowGraphAdapter';
import type { GraphDocument } from '@/modules/react-flow-graph/types';
import { workflowEdgeLabel } from './edgeLabels';
import { SequenceDiagram } from './RunSequence';
import { plannedExchange, sequenceWindow } from './sequenceData';
import { Button } from '@/components/library/shadcn/button';
import styles from './runExplorer.module.css';

export function WorkflowSequence({
  document,
  initial,
  peer,
  zoomed,
  onJump,
}: {
  document: GraphDocument;
  initial?: string;
  peer?: string;
  zoomed?: boolean;
  onJump: (id: string) => void;
}) {
  const [focus, setFocus] = useState(initial);
  const [expanded, setExpanded] = useState(false);
  const byId = new Map(document.nodes.map((n) => [n.id, n]));
  const selected = byId.get(focus ?? '') ?? document.nodes[0];
  if (!selected) return null;
  const scope =
    zoomed && !expanded
      ? sequenceWindow(selected.id, focus === initial ? peer : undefined, document.edges)
      : undefined;
  const incoming = document.edges.filter((e) => e.target === selected.id);
  const outgoing = document.edges.filter(
    (e) => e.source === selected.id && e.target !== selected.id
  );
  const ids =
    scope?.ids ??
    new Set([...incoming.map((e) => e.source), selected.id, ...outgoing.map((e) => e.target)]);
  const actors = [...ids].flatMap((id) => byId.get(id) ?? []);
  const order = new Map(actors.map((node, i) => [node.id, i]));
  // Order the configured connections spatially. The replay uses event order.
  const links = scope
    ? document.edges
        .filter((e) => ids.has(e.source) && ids.has(e.target))
        .sort(
          (a, b) =>
            (order.get(a.source) ?? 0) - (order.get(b.source) ?? 0) ||
            (order.get(a.target) ?? 0) - (order.get(b.target) ?? 0)
        )
    : [...incoming, ...outgoing];
  const messages = links.flatMap((edge) => {
    const a = byId.get(edge.source),
      b = byId.get(edge.target);
    if (!a || !b) return [];
    const name = a.label + ' → ' + b.label;
    const label = workflowEdgeLabel(edge);
    const detail = edge.label && label !== edge.label ? label + ' · ' + edge.label : label;
    const input = edge.target === selected.id;
    return [
      {
        id: edge.id,
        source: a.id,
        target: b.id,
        name,
        label: detail,
        summary: plannedExchange(edge, a, b),
        title: name + ' · ' + detail,
        gate: edge.type === types.approval,
        marker: input ? 'In' : edge.source === selected.id ? 'Out' : 'Link',
        activate: () => setFocus(input || scope?.context.has(a.id) ? a.id : b.id),
      },
    ];
  });
  return (
    <section className={styles.explorer} aria-label="Step relationships">
      <div className={styles.stepNav}>
        <NativeSelect
          aria-label="Explore workflow step"
          className="max-w-full sm:max-w-xs"
          value={selected.id}
          onChange={(e) => setFocus(e.target.value)}
        >
          {document.nodes.map((n) => (
            <option key={n.id} value={n.id}>
              {n.label}
            </option>
          ))}
        </NativeSelect>
        {zoomed && (
          <Button type="button" size="sm" variant="outline" onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Nearby steps' : 'All connections'}
          </Button>
        )}
        <span>Follow an arrow to explore a step. Select a card to return to it.</span>
      </div>
      {messages.length ? (
        <SequenceDiagram
          actors={actors}
          context={scope?.context}
          messages={messages}
          selected={selected}
          inspect={(n) => onJump(n.id)}
        />
      ) : (
        <p className="py-4">No visible connections for this step.</p>
      )}
    </section>
  );
}
