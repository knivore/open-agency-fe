import { periodAt, isMeal, type Activity, type Preferences } from '../world-sim/activityChoice';
import type { Person } from './activity';
import type { ObservatoryAgentVisualState as State } from '../engine/rendering/agentVisualState';

type Habit = Preferences & { partner?: string };
export type Habits = ReadonlyMap<string, Habit>;

const interests: [RegExp, string[]][] = [
  [/espresso|coffee|barista/i, ['coffee', 'brew', 'tea']],
  [/tea\b|pantry|cook|snack/i, ['tea', 'snack', 'prepare']],
  [/book|quiet|reader|research|writer|editor|analyst/i, ['read', 'browse', 'notes']],
  [/plants?|garden|nature/i, ['plant', 'water']],
  [/social|outgoing|chat|friendly|host|sales/i, ['table', 'relax', 'notes']],
  [/tech|engineer|developer|hardware|curious/i, ['server', 'bench', 'display']],
  [/art|design|creativ/i, ['board', 'notes', 'read']],
];

export function interestsFor(person: Person) {
  // Only use public roster tags and roles. Private chat, prompts and work
  // descriptions have no bearing on how someone spends a break.
  const meta = person.config?.metadata ?? person.metadata;
  for (const value of [meta?.favorite, meta?.interests, meta?.personality, person.role]) {
    const tags = Array.isArray(value)
      ? value.filter((v) => typeof v === 'string').join(' ')
      : value;
    if (typeof tags !== 'string') continue;
    if (value === meta?.favorite) {
      const favorite = tags.trim().toLowerCase();
      const alternatives = interests.find(([, actions]) => actions.includes(favorite))?.[1];
      if (alternatives) return [favorite, ...alternatives.filter((id) => id !== favorite)];
    }
    const match = interests.find(([pattern]) => pattern.test(tags));
    if (match) return match[1];
  }
  let seed = 0;
  for (const c of person.id) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  return interests[seed % interests.length][1];
}

type Observation = { key: string; activity?: Activity; seat?: string; partner?: string };
function favorite(recent: Observation[], field: 'seat' | 'partner') {
  // Newer visits win ties and an old preference can fade as the office changes.
  const counts = new Map<string, number>();
  for (const visit of recent) {
    const value = visit[field];
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function createOfficeHabits() {
  // Scoped to one mounted office. Never issue invitations, update a social
  // profile or persist a record of where someone went.
  const lunches = new Map<string, string>();
  const floors = new Map<
    string,
    { turn: number; choices: Habits; recent: Map<string, Observation[]> }
  >();
  return (
    floor: string,
    turn: number,
    people: Person[],
    ids: ReadonlyMap<string, string>,
    states: State[],
    settled?: (id: string) => State['targetPoint'],
    now?: number
  ): Habits => {
    let local = floors.get(floor);
    if (!local || local.turn !== turn) {
      const recent = local?.recent ?? new Map<string, Observation[]>();
      const choices = new Map<string, Habit>();
      const clock = now === undefined ? undefined : new Date(now);
      const minute = clock ? clock.getHours() * 60 + clock.getMinutes() : 0;
      const day = clock?.toDateString();
      for (const [id, when] of lunches) if (when !== day) lunches.delete(id);
      for (const [index, person] of people.entries()) {
        const list = recent.get(person.id) ?? [];
        const period = clock ? periodAt(minute, index) : undefined;
        choices.set(person.id, {
          interests: interestsFor(person),
          recent: list.flatMap((item) => item.activity ?? []).slice(0, 3),
          period: period === 'lunch' && lunches.get(person.id) === day ? 'afternoon' : period,
          seat: favorite(list, 'seat'),
          partner: favorite(list, 'partner'),
        });
      }
      for (const id of recent.keys()) if (!choices.has(id)) recent.delete(id);
      // Publish only at a round boundary so an arrival cannot reroute the
      // remaining bookings or move this guest to a different chair.
      local = { turn, choices, recent };
      floors.set(floor, local);
    }
    if (!settled) return local.choices;
    const pairs = new Map<string, { id: string; observation: Observation }>();
    for (const state of states) {
      const { visit, targetPoint, speechGroupKey: group, speechKey: key } = state;
      const id = ids.get(state.agentId);
      if (!id || !key || !targetPoint || visit?.reducedMotion) continue;
      const ambient =
        visit?.purpose === 'break' && (key.startsWith('break:') || key.startsWith('shared:'));
      if (!ambient && visit?.purpose !== 'handoff') continue;
      const point = settled(state.agentId);
      if (!point || point.x !== targetPoint.x || point.y !== targetPoint.y) continue;
      const seat = ambient ? visit?.interaction?.seatId : undefined;
      const slot = visit?.interaction;
      const activity =
        ambient && slot?.furniture
          ? { action: slot.furniture.id, resource: slot.propId ?? slot.objectId }
          : undefined;
      if (!seat && !group && !activity) continue;
      if (
        activity &&
        now !== undefined &&
        local.choices.get(id)?.period === 'lunch' &&
        isMeal(activity.action)
      )
        lunches.set(id, new Date(now).toDateString());
      const list = local.recent.get(id) ?? [];
      // A solo seat can become a conversation halfway through this break.
      const visitKey = ambient ? 'break:' + turn : key;
      let observation = list.find((item) => item.key === visitKey);
      if (!observation) {
        observation = { key: visitKey, seat, activity };
        list.unshift(observation);
        if (list.length > 8) list.pop();
        local.recent.set(id, list);
      }
      if (!group) continue;
      const other = pairs.get(group);
      if (other && other.id !== id) {
        observation.partner = other.id;
        other.observation.partner = id;
      } else pairs.set(group, { id, observation });
    }
    return local.choices;
  };
}
