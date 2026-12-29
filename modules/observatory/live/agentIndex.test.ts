import { expect, it } from 'vitest';
import { indexAgents } from './agentIndex';

it('keeps first choice and first approval for each agent with linear lookup work', () => {
  let reads = 0;
  const rows = Array.from({ length: 500 }, (_, i) => ({
    get agentId() {
      reads++;
      return String(i);
    },
    approval: false,
  }));
  const first = { agentId: '22', approval: true };
  const index = indexAgents([
    ...rows,
    { agentId: undefined, approval: false },
    first,
    { ...first },
  ]);
  expect(index.get('22')).toBe(first);
  expect(index.get('1')).toBe(rows[1]);
  expect(index.size).toBe(500);
  expect(reads).toBeLessThanOrEqual(1000);
  expect(indexAgents(rows.slice(0, 10)).get('22')).toBeUndefined();
});

it('matches previous mini-map and work selection at scale', () => {
  for (const count of [30, 300, 1000]) {
    const ids = Array.from({ length: count }, (_, i) => 'person-' + i);
    const states = ids.map((agentId) => ({ agentId }));
    const work = ids.map((agentId, i) => ({ agentId, approval: i % 10 === 0 }));
    const baseline = () => [
      ids.map((id) => states.find((s) => s.agentId === id)),
      ids.map(
        (id) =>
          work.find((w) => w.agentId === id && w.approval) ?? work.find((w) => w.agentId === id)
      ),
    ];
    const indexed = () => {
      const dots = indexAgents(states),
        tasks = indexAgents(work);
      return [ids.map((id) => dots.get(id)), ids.map((id) => tasks.get(id))];
    };
    expect(indexed()).toEqual(baseline());
    if (process.env.OFFICE_BENCHMARK) {
      const measure = (fn: typeof baseline | typeof indexed) => {
        const samples = Array.from({ length: 15 }, () => {
          const start = performance.now();
          for (let i = 0; i < 5; i++) fn();
          return (performance.now() - start) / 5;
        });
        return samples.sort((a, b) => a - b)[7].toFixed(3);
      };
      console.log('Roster', count, 'scan ms', measure(baseline), 'index ms', measure(indexed));
    }
  }
});
