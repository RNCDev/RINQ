/**
 * What someone has the right to: Offering → Entitlement (doc 02 §3.4).
 * Memberships, season passes, punch cards, registrations, tickets, guest
 * nominations and ice contracts are all entitlements. Check-in asks one
 * question: does this person hold a valid entitlement for this session?
 */
import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, date, index, integer, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id } from "./_shared";
import { entitlementStatus, fulfilledBy, offeringKind } from "./enums";
import { season, sport } from "./facility";
import { billingAccount } from "./money";
import { externalOrg, household, person, personGroup } from "./people";
import { organizationId } from "./tenancy";

/** Anything sellable, in one catalog: programs, memberships, passes, food, merch, rentals, ice time. */
export const offering = pgTable("offering", {
  id: id(),
  organizationId: organizationId(),
  kind: offeringKind().notNull(),
  name: text().notNull(),
  description: text(),
  seasonId: uuid().references(() => season.id),
  sportId: uuid().references(() => sport.id),
  /** Holding this entitlement puts the holder in this Group (e.g. registering for Mites → Mites group). */
  grantsGroupId: uuid().references(() => personGroup.id),
  capacity: integer(),
  /** Food and merch: in-house or an outside vendor (Wissahickon has both). */
  fulfilledBy: fulfilledBy().notNull().default("club"),
  vendorExternalOrgId: uuid().references(() => externalOrg.id),
  active: boolean().notNull().default(true),
  /** Kind-specific settings, e.g. {"uses":10} for a punch card, {"minAge":7,"maxAge":8}. */
  details: jsonb(),
  createdAt: createdAt(),
}, (t) => [index().on(t.organizationId, t.kind)]);

/** A price for an offering. audience_key picks who it applies to (member, non_member, employee…); null = everyone. */
export const price = pgTable("price", {
  id: id(),
  organizationId: organizationId(),
  offeringId: uuid().notNull().references(() => offering.id),
  label: text().notNull(),
  audienceKey: text(),
  amountCents: integer().notNull(),
  validFrom: date(),
  validUntil: date(),
  createdAt: createdAt(),
}, (t) => [index().on(t.offeringId), check("price_non_negative", sql`${t.amountCents} >= 0`)]);

/**
 * A right held by a person, household or outside org. One table for every kind;
 * kind-specific fields are nullable columns or `details`.
 */
export const entitlement = pgTable("entitlement", {
  id: id(),
  organizationId: organizationId(),
  offeringId: uuid().notNull().references(() => offering.id),
  holderPersonId: uuid().references(() => person.id),
  holderHouseholdId: uuid().references(() => household.id),
  holderExternalOrgId: uuid().references(() => externalOrg.id),
  /** Who pays. Guest nominations: the sponsor's account. */
  billingAccountId: uuid().references((): AnyPgColumn => billingAccount.id),
  /** Guest nominations: the member who nominated the guest. */
  sponsorPersonId: uuid().references(() => person.id),
  status: entitlementStatus().notNull().default("pending"),
  validFrom: at(),
  validUntil: at(),
  /** Punch cards: total and remaining uses. */
  usesTotal: integer(),
  usesRemaining: integer(),
  waitlistPosition: integer(),
  details: jsonb(),
  createdAt: createdAt(),
}, (t) => [
  index().on(t.holderPersonId),
  index().on(t.holderHouseholdId),
  index().on(t.offeringId, t.status),
  check("one_holder", sql`num_nonnulls(${t.holderPersonId}, ${t.holderHouseholdId}, ${t.holderExternalOrgId}) = 1`),
]);
