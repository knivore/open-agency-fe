import { describe, expect, it } from 'vitest';
import { keys, operatingGraph, recordedSignals } from './AgentFlow';
import type { AgentDecision } from '@/types/workflows';

describe('Main Agent operating graph', () => {
  it('keeps the same reachable branches on desktop and phone', () => {
    const desktop = operatingGraph(false);
    const mobile = operatingGraph(true);
    expect(desktop.edges.map((edge) => edge.id)).toEqual(mobile.edges.map((edge) => edge.id));
    for (const doc of [desktop, mobile]) {
      const connected = new Set(['main']);
      for (let i = 0; i < keys.length; i++) {
        for (const edge of doc.edges) {
          if (connected.has(edge.source)) connected.add(edge.target);
          if (connected.has(edge.target)) connected.add(edge.source);
        }
      }
      expect(connected).toEqual(new Set(keys));
      expect(new Set(doc.nodes.map((node) => JSON.stringify(node.position))).size).toBe(
        keys.length
      );
    }
  });
  it('never treats a shadow prediction as a call, handoff or approval', () => {
    const trace = {
      route: { mode: 'specialist_agent', shadow: true },
      events: [],
    } as unknown as AgentDecision;
    expect(recordedSignals(trace)).toEqual({ main: 'Prediction · specialist agent' });
    trace.events = [{ at: '2027-01-01', kind: 'tool_failed', tool_id: 'agency.workflow.run' }];
    expect(recordedSignals(trace).workflows).toBe('Launch attempted');
    expect(recordedSignals(trace).tools).toContain('1 failed');
  });
});
