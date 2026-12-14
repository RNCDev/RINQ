/**
 * The accounting export (lib/accounting.ts). How RINQ's revenue categories and balance-sheet
 * roles map to QuickBooks account names (a row only where an admin changed the default), and
 * which ranges were downloaded, so overlapping exports can be warned about.
 */
import { boolean, date, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id } from "./_shared";
import { person } from "./people";
import { organizationId } from "./tenancy";

export const accountingMapping = pgTable("accounting_mapping", {
  id: id(),
  organizationId: organizationId(),
  /** A category ("snack_bar") or role ("ar") key from lib/accounting.ts. */
  key: text().notNull(),
  /** The QuickBooks account name. */
  account: text().notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.key)]);

export const accountingExport = pgTable("accounting_export", {
  id: id(),
  organizationId: organizationId(),
  actorPersonId: uuid().references(() => person.id),
  fromDay: date().notNull(),
  toDay: date().notNull(),
  /** "journal", "transactions" or "customers". */
  file: text().notNull(),
  demo: boolean().notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index().on(t.organizationId, t.fromDay)]);
