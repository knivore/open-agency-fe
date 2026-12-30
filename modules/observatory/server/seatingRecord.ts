import { z } from 'zod';
import { departments } from '../live/departments';

const id = z.string().trim().min(1).max(512);
const department = z.enum(departments);
const person = z.strictObject({ id, department });
const revision = z.union([z.literal('new'), z.uuid()]);
export const rosterRequest = z
  .strictObject({
    // The active profile is a seating preference for this roster, never a stored permission.
    residents: z.array(person.extend({ main: z.literal(true).optional() })).max(512),
    world: id,
    publishedAt: z.string().optional(),
    change: z
      .strictObject({
        id,
        department: department.nullable(),
        station: z.string().min(1).max(6146).nullable(),
        revision,
      })
      .optional(),
  })
  .refine(
    ({ residents, change }) =>
      residents.filter((r) => r.main).length <= 1 &&
      new Set(residents.map((r) => r.id)).size === residents.length &&
      (!change || residents.some((r) => r.id === change.id))
  );

export const seatingRecord = z.strictObject({
  revision,
  assignments: z
    .array(
      person.extend({
        override: department.optional(),
        pinned: z.literal(true).optional(),
        home: z.strictObject({ floor: id, room: id, desk: id }).optional(),
      })
    )
    .max(512),
});
export type SeatingRecord = z.infer<typeof seatingRecord>;
export const seatingScope = (environment: string, world: string) =>
  JSON.stringify([environment, world]);
