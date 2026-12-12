/**
 * Tenancy: the Organization is the tenant (doc 02, §5.7). Every other table
 * carries organization_id so rows can be scoped (and later row-level secured)
 * per club. Wissahickon is one organization.
 */
import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, id } from "./_shared";

export const organization = pgTable("organization", {
  id: id(),
  name: text().notNull(),
  slug: text().notNull().unique(),
  /** IANA zone, e.g. America/New_York. Times are stored in UTC and shown in this zone. */
  timezone: text().notNull().default("America/New_York"),
  /** Operating-model template the club started from (doc 02 §4), e.g. members_club, public_rink. */
  template: text().notNull().default("members_club"),
  createdAt: createdAt(),
});

/** Shorthand for the tenant foreign key used on every table. */
export const organizationId = () => uuid().notNull().references(() => organization.id);
