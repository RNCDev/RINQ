/**
 * Facility operations (lib/facility.ts, lib/facility-data.ts): the plant and its readings,
 * recurring maintenance, work orders, closures of a space, and locker room assignments.
 */
import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id } from "./_shared";
import { space } from "./facility";
import { person, personGroup } from "./people";
import { scheduledSession } from "./schedule";
import { organizationId } from "./tenancy";

/** A machine worth tracking: the Zamboni, a compressor. `readings` lists what staff log: {key: {label, unit, min, max}}. */
export const equipment = pgTable("equipment", {
  id: id(),
  organizationId: organizationId(),
  spaceId: uuid().notNull().references(() => space.id),
  name: text().notNull(),
  /** "resurfacer", "compressor" or "other". */
  kind: text().notNull(),
  readings: jsonb().notNull().default({}),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.name)]);

/** One reading: brine supply 16.2 °F at 6 am. */
export const equipmentReading = pgTable("equipment_reading", {
  id: id(),
  organizationId: organizationId(),
  equipmentId: uuid().notNull().references(() => equipment.id),
  key: text().notNull(),
  value: numeric({ precision: 10, scale: 2 }).notNull(),
  takenAt: at().notNull().defaultNow(),
  takenByPersonId: uuid().references(() => person.id),
  createdAt: createdAt(),
}, (t) => [index().on(t.equipmentId, t.key, t.takenAt)]);

/** A recurring task on a machine, due by days or by engine hours. When due, it opens a work order. */
export const maintenancePlan = pgTable("maintenance_plan", {
  id: id(),
  organizationId: organizationId(),
  equipmentId: uuid().notNull().references(() => equipment.id),
  title: text().notNull(),
  everyDays: integer(),
  everyHours: integer(),
  lastDoneAt: at().notNull(),
  lastDoneHours: numeric({ precision: 10, scale: 2 }),
  createdAt: createdAt(),
}, (t) => [check("plan_interval", sql`num_nonnulls(${t.everyDays}, ${t.everyHours}) >= 1`)]);

/** Something to fix: reported by anyone, run by facilities staff. Numbered per club (#41). */
export const workOrder = pgTable("work_order", {
  id: id(),
  organizationId: organizationId(),
  number: integer().notNull(),
  spaceId: uuid().notNull().references(() => space.id),
  equipmentId: uuid().references(() => equipment.id),
  maintenancePlanId: uuid().references(() => maintenancePlan.id),
  title: text().notNull(),
  description: text().notNull().default(""),
  /** "low", "normal" or "urgent". */
  priority: text().notNull().default("normal"),
  /** "open", "assigned", "waiting" (on parts), "done" or "cancelled". */
  status: text().notNull().default("open"),
  assigneePersonId: uuid().references(() => person.id),
  /** An outside service company, by name. */
  assigneeCompany: text(),
  costCents: integer(),
  reporterPersonId: uuid().references(() => person.id),
  doneAt: at(),
  updatedAt: at().notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex().on(t.organizationId, t.number),
  index().on(t.spaceId),
  check("work_order_priority", sql`${t.priority} in ('low', 'normal', 'urgent')`),
  check("work_order_status", sql`${t.status} in ('open', 'assigned', 'waiting', 'done', 'cancelled')`),
]);

export const workOrderNote = pgTable("work_order_note", {
  id: id(),
  organizationId: organizationId(),
  workOrderId: uuid().notNull().references(() => workOrder.id),
  authorPersonId: uuid().references(() => person.id),
  body: text().notNull(),
  createdAt: createdAt(),
}, (t) => [index().on(t.workOrderId)]);

/**
 * A space closed for a window (no end: until ended). Creating one cancels the sessions in it,
 * refunds their tickets and messages everyone affected, once (lib/facility-data.ts).
 */
export const closure = pgTable("closure", {
  id: id(),
  organizationId: organizationId(),
  spaceId: uuid().notNull().references(() => space.id),
  startsAt: at().notNull(),
  endsAt: at(),
  reason: text().notNull(),
  workOrderId: uuid().references(() => workOrder.id),
  createdByPersonId: uuid().references(() => person.id),
  endedByPersonId: uuid().references(() => person.id),
  createdAt: createdAt(),
}, (t) => [index().on(t.spaceId, t.startsAt), check("closure_times", sql`${t.endsAt} is null or ${t.endsAt} > ${t.startsAt}`)]);

/** A locker room given to a team (or a visiting group) around a session. */
export const lockerAssignment = pgTable("locker_assignment", {
  id: id(),
  organizationId: organizationId(),
  sessionId: uuid().notNull().references(() => scheduledSession.id),
  spaceId: uuid().notNull().references(() => space.id),
  groupId: uuid().references(() => personGroup.id),
  label: text().notNull(),
  startsAt: at().notNull(),
  endsAt: at().notNull(),
  /** "auto" (from the schedule) or "manual" (staff). */
  source: text().notNull().default("auto"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.sessionId, t.spaceId), index().on(t.spaceId, t.startsAt)]);
