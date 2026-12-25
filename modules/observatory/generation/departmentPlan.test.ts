import { describe, expect, it } from 'vitest';
import { residentRoster } from '../live/activity';
import { departments } from '../live/departments';
import { planDepartments, teamDemand } from './departmentPlan';

describe('department demand', () => {
  it('uses declared departments, roles and saved choices, counting each active identity once', () => {
    const { residents } = residentRoster(
      [
        { id: 'a', name: 'A', role: 'Developer' },
        { id: 'b', name: 'B', role: 'Designer', metadata: { department: 'Finance' } },
        { id: 'c', name: 'C', role: 'Tester', enabled: false },
        { id: 'd', name: 'D', role: 'Designer' },
        { id: 'm', name: 'M' },
      ],
      { agent_id: 'm', name: 'Main' }
    );
    expect(
      teamDemand(residents, [
        { id: 'd', department: 'Engineering' },
        { id: 'gone', department: 'People' },
      ])
    ).toEqual([
      { department: 'Engineering', count: 2 },
      { department: 'Leadership', count: 1 },
      { department: 'Finance', count: 1 },
    ]);
  });
  it('separates draft overflow, splits large teams evenly and preserves per-team spares', () => {
    const teams = [
      { department: 'Engineering' as const, count: 7 },
      { department: 'Support' as const, count: 1 },
    ];
    const plan = planDepartments(teams, 0, 0, 9, 5);
    const rooms = plan.programs!.flat();
    expect(plan.desks).toBe(9);
    expect(rooms.filter((r) => r.department === 'Engineering').map((r) => r.desks)).toEqual([4, 3]);
    expect(rooms.find((r) => !r.department)?.desks).toBe(1);
    const expanded = planDepartments(teams, 2, 0, 9, 5);
    expect(expanded.desks).toBe(12);
    expect(expanded.programs!.flat().every((r) => r.department)).toBe(true);
    expect(planDepartments(teams.reverse(), 0, 0, 9, 5)).toEqual(plan);
  });
  it('splits rooms only when whole teams cannot fill the available floors', () => {
    const teams = departments.map((department) => ({ department, count: 5 }));
    const { programs } = planDepartments(teams, 0, 0, 0, 5);
    const rooms = programs!.flat();
    expect(programs!.every((f) => f.length <= 4 && f.reduce((n, r) => n + r.desks, 0) === 12)).toBe(
      true
    );
    expect(new Set(rooms.map((r) => r.name)).size).toBe(rooms.length);
    for (const { department } of teams)
      expect(
        rooms.filter((r) => r.department === department).reduce((n, r) => n + r.desks, 0)
      ).toBe(5);
  });
  it('respects room and desk limits independently and rejects partial buildings', () => {
    const teams = departments.map((department) => ({ department, count: 1 }));
    expect(() => planDepartments(teams, 0, 2, 0, 5)).toThrow('at least 3');
    expect(() => planDepartments([], 0, 0, 0, 5)).toThrow('No active agents');
    expect(() => planDepartments([...teams, teams[0]], 0, 0, 0, 5)).toThrow('roster');
    expect(() => planDepartments([{ department: 'Engineering', count: 61 }], 0, 0, 0, 5)).toThrow(
      '61 desks'
    );
    const plan = planDepartments(teams, 1, 3, 0, 5);
    expect(plan.programs!.every((f) => f.length === 4 && f.every((r) => r.desks === 2))).toBe(true);
    expect(plan.programs!.flat()).toHaveLength(12);
    const large = planDepartments([{ department: 'Engineering', count: 60 }], 0, 0, 0, 5);
    expect(large.programs!.map((f) => f.reduce((n, r) => n + r.desks, 0))).toEqual([
      12, 12, 12, 12, 12,
    ]);
  });
});
