/**
 * Tickets for public sessions. A series ("Friday night public skating") holds the prices,
 * member discount and capacity for its allocations' sessions; a session can override any of
 * them. Orders stand alone (guests have no person or house account): a code, a buyer, lines,
 * a total and a state. Rules are in lib/tickets.ts.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id } from "./_shared";
import { ticketChannel, ticketLineKind, ticketStatus } from "./enums";
import { person } from "./people";
import { scheduledSession } from "./schedule";
import { organizationId } from "./tenancy";

export const ticketSeries = pgTable("ticket_series", {
  id: id(),
  organizationId: organizationId(),
  /** "friday", "saturday", "holiday". */
  key: text().notNull(),
  name: text().notNull(),
  admissionCents: integer().notNull(),
  rentalCents: integer().notNull(),
  memberDiscountPct: smallint().notNull(),
  capacity: integer().notNull(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex().on(t.organizationId, t.key),
  check("series_discount_range", sql`${t.memberDiscountPct} between 0 and 100`),
  check("series_capacity_positive", sql`${t.capacity} > 0`),
  check("series_prices_non_negative", sql`${t.admissionCents} >= 0 and ${t.rentalCents} >= 0`),
]);

/** One session's exceptions to its series. Null = the series value. */
export const ticketOverride = pgTable("ticket_override", {
  id: id(),
  organizationId: organizationId(),
  sessionId: uuid().notNull().references(() => scheduledSession.id),
  admissionCents: integer(),
  rentalCents: integer(),
  memberDiscountPct: smallint(),
  capacity: integer(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex().on(t.sessionId),
  check("override_discount_range", sql`${t.memberDiscountPct} between 0 and 100`),
  check("override_capacity_positive", sql`${t.capacity} > 0`),
]);

export const ticketOrder = pgTable("ticket_order", {
  id: id(),
  organizationId: organizationId(),
  sessionId: uuid().notNull().references(() => scheduledSession.id),
  code: text().notNull(),
  /** Guests: the name and email they gave. Members: copied from the person. */
  buyerName: text().notNull(),
  buyerEmail: text(),
  buyerPersonId: uuid().references(() => person.id),
  /** Door sales: who sold it. */
  soldByPersonId: uuid().references(() => person.id),
  channel: ticketChannel().notNull(),
  status: ticketStatus().notNull().default("valid"),
  totalCents: integer().notNull(),
  checkedInAt: at(),
  checkedInByPersonId: uuid().references(() => person.id),
  voidedAt: at(),
  voidedByPersonId: uuid().references(() => person.id),
  demo: boolean().notNull().default(false),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex().on(t.code),
  index().on(t.sessionId, t.status),
  check("order_total_non_negative", sql`${t.totalCents} >= 0`),
]);

/** What an order covers. Member lines name the person; the price is fixed when sold. */
export const ticketLine = pgTable("ticket_line", {
  id: id(),
  organizationId: organizationId(),
  orderId: uuid().notNull().references(() => ticketOrder.id),
  kind: ticketLineKind().notNull(),
  personId: uuid().references(() => person.id),
  quantity: integer().notNull(),
  unitCents: integer().notNull(),
  discountPct: smallint().notNull().default(0),
  amountCents: integer().notNull(),
}, (t) => [
  index().on(t.orderId),
  check("line_quantity_positive", sql`${t.quantity} > 0`),
  check("line_amounts_non_negative", sql`${t.unitCents} >= 0 and ${t.amountCents} >= 0`),
]);
