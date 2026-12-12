/**
 * Where: facility → space (typed, splittable), plus the club's sports and seasons.
 * Doc 02 §3.2. Assets, maintenance and work orders are deferred (see db/README.md).
 */
import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, date, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id } from "./_shared";
import { organizationId } from "./tenancy";

/** A site. Wissahickon has one; multi-site operators have several. */
export const facility = pgTable("facility", {
  id: id(),
  organizationId: organizationId(),
  name: text().notNull(),
  address: text(),
  timezone: text(),
  createdAt: createdAt(),
});

/** Configuration row: ice sheet, locker room, party room, pool lane, field… */
export const spaceType = pgTable("space_type", {
  id: id(),
  organizationId: organizationId(),
  key: text().notNull(),
  name: text().notNull(),
  /** Whether spaces of this type appear on the schedule. */
  schedulable: boolean().notNull().default(true),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.key)]);

/**
 * A bookable or tracked space. Splittable spaces (a sheet → halves → thirds)
 * are modelled as child spaces via parent_space_id.
 */
export const space = pgTable("space", {
  id: id(),
  organizationId: organizationId(),
  facilityId: uuid().notNull().references(() => facility.id),
  spaceTypeId: uuid().notNull().references(() => spaceType.id),
  parentSpaceId: uuid().references((): AnyPgColumn => space.id),
  name: text().notNull(),
  capacity: integer(),
  /** Minutes blocked after each session (ice resurfacing). */
  bufferMinutes: integer().notNull().default(0),
  /** Type-specific attributes, e.g. {"dimensions":"200x85","surface":"NHL"}. */
  attributes: jsonb(),
  createdAt: createdAt(),
}, (t) => [index().on(t.facilityId), index().on(t.parentSpaceId)]);

/** Configuration row: hockey, figure skating (Wissahickon); others elsewhere. */
export const sport = pgTable("sport", {
  id: id(),
  organizationId: organizationId(),
  key: text().notNull(),
  name: text().notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.key)]);

/** Configuration row: Wissahickon has Fall/Winter and Spring/Summer; other rinks have more. */
export const season = pgTable("season", {
  id: id(),
  organizationId: organizationId(),
  name: text().notNull(),
  startsOn: date().notNull(),
  endsOn: date().notNull(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex().on(t.organizationId, t.name),
  check("season_dates", sql`${t.endsOn} > ${t.startsOn}`),
]);
