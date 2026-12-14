/**
 * Money: Account → Charge → Invoice → Payment (doc 02 §3.4).
 * All amounts are integer cents. Wissahickon is a credit ("put it on my account")
 * policy with a monthly cycle and a half-season aging limit.
 */
import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id } from "./_shared";
import { accountPolicy, accountStanding, chargeStatus, invoiceStatus, paymentMethod, paymentStatus } from "./enums";
import { entitlement, offering } from "./commerce";
import { externalOrg, household, person } from "./people";
import { organizationId } from "./tenancy";

/** The house account. Belongs to a household or an outside org. Not called "account" (auth library clash). */
export const billingAccount = pgTable("billing_account", {
  id: id(),
  organizationId: organizationId(),
  householdId: uuid().references(() => household.id),
  externalOrgId: uuid().references(() => externalOrg.id),
  name: text().notNull(),
  policy: accountPolicy().notNull().default("credit"),
  /** Day of month the invoice is issued. */
  billingDay: smallint().notNull().default(1),
  creditLimitCents: integer(),
  standing: accountStanding().notNull().default("good"),
  standingChangedAt: at(),
  createdAt: createdAt(),
}, (t) => [
  check("one_account_owner", sql`num_nonnulls(${t.householdId}, ${t.externalOrgId}) = 1`),
  check("billing_day_range", sql`${t.billingDay} between 1 and 28`),
]);

/** Something put on the account: a hot chocolate, a program fee, a guest fee, a locker. */
export const charge = pgTable("charge", {
  id: id(),
  organizationId: organizationId(),
  billingAccountId: uuid().notNull().references(() => billingAccount.id),
  /** Who it was for (Sam's hot chocolate). */
  personId: uuid().references(() => person.id),
  /** Who made the charge, if different (a guardian, or front desk staff). */
  chargedByPersonId: uuid().references(() => person.id),
  offeringId: uuid().references(() => offering.id),
  entitlementId: uuid().references(() => entitlement.id),
  description: text().notNull(),
  quantity: integer().notNull().default(1),
  unitAmountCents: integer().notNull(),
  amountCents: integer().notNull(),
  /** Where: snack bar, pro shop, front desk, online. */
  channel: text(),
  occurredAt: at().notNull().defaultNow(),
  invoiceId: uuid().references(() => invoice.id),
  status: chargeStatus().notNull().default("posted"),
  createdAt: createdAt(),
}, (t) => [
  index().on(t.billingAccountId, t.occurredAt),
  index().on(t.invoiceId),
  check("amount_matches", sql`${t.amountCents} = ${t.quantity} * ${t.unitAmountCents}`),
]);

/** The monthly electronic invoice. */
export const invoice = pgTable("invoice", {
  id: id(),
  organizationId: organizationId(),
  billingAccountId: uuid().notNull().references(() => billingAccount.id),
  number: text().notNull(),
  periodStart: date().notNull(),
  periodEnd: date().notNull(),
  issuedAt: at(),
  dueAt: at(),
  totalCents: integer().notNull().default(0),
  status: invoiceStatus().notNull().default("draft"),
  /** Processor reference once sent through Stripe. */
  externalRef: text(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.number), index().on(t.billingAccountId)]);

/** Money received against an account (and usually an invoice). */
export const payment = pgTable("payment", {
  id: id(),
  organizationId: organizationId(),
  billingAccountId: uuid().notNull().references(() => billingAccount.id),
  invoiceId: uuid().references(() => invoice.id),
  amountCents: integer().notNull(),
  method: paymentMethod().notNull(),
  status: paymentStatus().notNull().default("pending"),
  receivedAt: at(),
  processorRef: text(),
  createdAt: createdAt(),
}, (t) => [index().on(t.billingAccountId), check("payment_positive", sql`${t.amountCents} > 0`)]);

/**
 * A reminder or pause notice sent for an account on a day (lib/billing-data.ts). One per
 * account, kind and day, so catching up twice never sends twice.
 */
export const billingNotice = pgTable("billing_notice", {
  id: id(),
  organizationId: organizationId(),
  billingAccountId: uuid().notNull().references(() => billingAccount.id),
  /** "reminder" or "paused". */
  kind: text().notNull(),
  day: date().notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.billingAccountId, t.kind, t.day)]);
