import { ArrowDown, ArrowRight, CircleDot } from 'lucide-react';
import { Button } from '@/components/library/shadcn/button';
import type { Work, FlowStep } from './activity';
import styles from './WorkFlow.module.css';

type Props = {
  item: Work;
  find: (id: string) => string | undefined;
  location: (id: string) => string | undefined;
  onFollow: (id: string) => void;
};

export function WorkFlow({ item, find, location, onFollow }: Props) {
  const { flow, handoff } = item;
  if (!flow && !handoff) return null;
  function owner(id?: string) {
    if (!id) return null;
    const name = find(id);
    const place = name && id !== item.agentId ? location(id) : undefined;
    return place ? (
      <Button type="button" size="sm" variant="ghost" onClick={() => onFollow(id)}>
        {name} · {place}
      </Button>
    ) : (
      <span>{name || 'Workflow agent'}</span>
    );
  }
  function stage(label: string, steps: FlowStep[], active = false) {
    if (!steps.length) return null;
    return (
      <li aria-current={active ? 'step' : undefined}>
        {active ? <CircleDot aria-hidden /> : <ArrowDown aria-hidden />}
        <div>
          <small>{label}</small>
          {steps.map((step, index) => (
            <div className={styles.step} key={index}>
              <strong>{step.name}</strong>
              {owner(step.agentId)}
            </div>
          ))}
        </div>
      </li>
    );
  }
  return (
    <section aria-label="Workflow connections" className={styles.flow}>
      {handoff && (
        <div>
          <strong>{handoff.completed ? 'Handoff complete' : 'Handoff requested'}</strong>
          <div className={styles.transfer}>
            {owner(handoff.from)}
            <ArrowRight aria-hidden />
            {owner(handoff.to)}
          </div>
        </div>
      )}
      {flow && (
        <ol aria-label="Workflow steps">
          {stage('Incoming', flow.before)}
          {stage('Current step', [flow.current], true)}
          {stage('Possible next', flow.after)}
        </ol>
      )}
    </section>
  );
}
