import {
  BookOpen,
  Bot,
  CodeXml,
  PenLine,
  ScanSearch,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { VoiceRing, type VoiceMeters } from './VoiceRing';
import styles from './console.module.css';

function roleIcon(role = '') {
  if (/research|search|analyst/i.test(role))
    return <ScanSearch strokeWidth={1.8} />;
  if (/edit|writ|author/i.test(role)) return <PenLine strokeWidth={1.8} />;
  if (/cod|develop|engineer/i.test(role)) return <CodeXml strokeWidth={1.8} />;
  if (/review|qualit|check|test/i.test(role))
    return <ShieldCheck strokeWidth={1.8} />;
  if (/plan|teach|learn|curriculum/i.test(role))
    return <BookOpen strokeWidth={1.8} />;
  if (/deliver|publish|send/i.test(role)) return <Send strokeWidth={1.8} />;
  return <Bot strokeWidth={1.8} />;
}

// Resolve collisions in ID order, independent of activity or roster order.
// The same palette slot follows an agent from the orbit into a detail window.
export function signalColors(ids: string[]) {
  const used = new Map<string, number>();
  const slots = 8;
  for (const id of [...new Set(ids)].sort()) {
    let seed = 0;
    for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
    let slot = seed % slots;
    if (used.size < slots) {
      while ([...used.values()].includes(slot)) slot = (slot + 1) % slots;
    }
    used.set(id, slot);
  }
  return ids.map((id) => used.get(id)!);
}

export function AgentSignal({
  color,
  role,
  state,
  meters,
}: {
  color: number;
  role?: string;
  state: string;
  meters?: VoiceMeters;
}) {
  const speaking = state === 'Speaking';
  const phase = speaking
    ? 'speaking'
    : state === 'Working'
      ? 'working'
      : state === 'Sent' || state === 'Received'
        ? 'opening'
        : 'idle';
  return (
    <span
      className={styles.signal}
      data-color={color}
      data-state={state}
      aria-hidden
    >
      <VoiceRing
        advanced={false}
        phase={phase}
        signalSeed={color}
        meters={speaking ? meters : undefined}
      />
      {!speaking && roleIcon(role)}
    </span>
  );
}
