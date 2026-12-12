/**
 * Who: people, households, guardianship, roles and groups.
 * Doc 02 §2–3.1 (Person + Role Assignment + Group) and the auth doc
 * (Household Member, Guardianship). Logins live in the auth library (Better Auth);
 * a person row is linked to an auth user later, and emails here are contact details only.
 */
import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, date, index, integer, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id } from "./_shared";
import { groupKind, groupMemberSource, groupMembershipRule, householdRelationship, lifecycleStage, contactKind } from "./enums";
import { season, sport } from "./facility";
import { organizationId } from "./tenancy";

/** One record per human, whatever hats they wear. Minors are full Persons with no login. */
export const person = pgTable("person", {
  id: id(),
  organizationId: organizationId(),
  firstName: text().notNull(),
  lastName: text().notNull(),
  preferredName: text(),
  dateOfBirth: date(),
  /** A non-member is a lead until they apply; leads are people, not a separate table (doc 02 §5.2). */
  lifecycleStage: lifecycleStage().notNull().default("lead"),
  createdAt: createdAt(),
}, (t) => [index().on(t.organizationId, t.lastName)]);

/**
 * How to reach a Person: an email or phone. Contact details only, not logins.
 * The same email can belong to several people (parents often share one).
 */
export const contactPoint = pgTable("contact_point", {
  id: id(),
  organizationId: organizationId(),
  personId: uuid().notNull().references(() => person.id),
  kind: contactKind().notNull(),
  value: text().notNull(),
  /** e.g. "mobile", "work", "emergency". */
  label: text(),
  isPrimary: boolean().notNull().default(false),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.personId, t.kind, t.value), index().on(t.kind, t.value)]);

/** A billing and family unit. */
export const household = pgTable("household", {
  id: id(),
  organizationId: organizationId(),
  name: text().notNull(),
  primaryPersonId: uuid().references((): AnyPgColumn => person.id),
  createdAt: createdAt(),
});

/** A Person's place in a Household. Many-to-many: a child can be in two households with a billing split. */
export const householdMember = pgTable("household_member", {
  id: id(),
  organizationId: organizationId(),
  householdId: uuid().notNull().references(() => household.id),
  personId: uuid().notNull().references(() => person.id),
  relationship: householdRelationship().notNull(),
  canCharge: boolean().notNull().default(false),
  /** Daily charge limit in cents; null means no limit. */
  chargeLimitCentsPerDay: integer(),
  /** This household's share of the person's fees, in basis points (10000 = 100%). */
  billingShareBp: integer().notNull().default(10000),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex().on(t.householdId, t.personId),
  index().on(t.personId),
  check("billing_share_range", sql`${t.billingShareBp} between 0 and 10000`),
]);

/** A specific adult's authority over a specific minor. Separate from Household on purpose (auth doc). */
export const guardianship = pgTable("guardianship", {
  id: id(),
  organizationId: organizationId(),
  guardianPersonId: uuid().notNull().references(() => person.id),
  minorPersonId: uuid().notNull().references(() => person.id),
  canManageRegistrations: boolean().notNull().default(true),
  canSignWaivers: boolean().notNull().default(true),
  canViewMedical: boolean().notNull().default(true),
  receivesMessages: boolean().notNull().default(true),
  canPickUp: boolean().notNull().default(true),
  verifiedByPersonId: uuid().references(() => person.id),
  verifiedAt: at(),
  endedAt: at(),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex().on(t.guardianPersonId, t.minorPersonId),
  index().on(t.minorPersonId),
  check("not_own_guardian", sql`${t.guardianPersonId} <> ${t.minorPersonId}`),
]);

/** Configuration row: a kind of hat (board member, front desk, program head, coach, volunteer…). */
export const roleType = pgTable("role_type", {
  id: id(),
  organizationId: organizationId(),
  key: text().notNull(),
  name: text().notNull(),
  /** Staff tier from doc 01 (board, advisor, leadership, employee, coach, contractor, volunteer, member). */
  tier: text(),
  description: text(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.key)]);

/** A named set of people. Groups overlap freely and drive eligibility, channels and permissions. */
export const personGroup = pgTable("person_group", {
  id: id(),
  organizationId: organizationId(),
  name: text().notNull(),
  kind: groupKind().notNull(),
  /** Program → teams, etc. */
  parentGroupId: uuid().references((): AnyPgColumn => personGroup.id),
  sportId: uuid().references(() => sport.id),
  seasonId: uuid().references(() => season.id),
  membershipRule: groupMembershipRule().notNull().default("manual"),
  /** For rule-based groups: the rule, e.g. {"minAge":7,"maxAge":8}. */
  ruleDefinition: jsonb(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.name)]);

/** Membership of a Person in a Group, with where it came from. */
export const groupMember = pgTable("group_member", {
  id: id(),
  organizationId: organizationId(),
  groupId: uuid().notNull().references(() => personGroup.id),
  personId: uuid().notNull().references(() => person.id),
  source: groupMemberSource().notNull().default("manual"),
  /** Team-specific: the same skater can wear different numbers on different teams. */
  jerseyNumber: text(),
  /** Team-specific: G, D, F, or blank. */
  position: text(),
  startsOn: date(),
  endsOn: date(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.groupId, t.personId), index().on(t.personId)]);

/**
 * A hat: (person, role type, scope, dates). Scope is a Group (a team, a committee,
 * a staff department such as Front Desk) or null for the whole club.
 */
export const roleAssignment = pgTable("role_assignment", {
  id: id(),
  organizationId: organizationId(),
  personId: uuid().notNull().references(() => person.id),
  roleTypeId: uuid().notNull().references(() => roleType.id),
  scopeGroupId: uuid().references(() => personGroup.id),
  startsOn: date().notNull(),
  endsOn: date(),
  createdAt: createdAt(),
}, (t) => [index().on(t.personId), index().on(t.scopeGroupId)]);

/** An outside organization: visiting club, school, association renting ice, sponsor, vendor. */
export const externalOrg = pgTable("external_org", {
  id: id(),
  organizationId: organizationId(),
  name: text().notNull(),
  /** Free-form tags such as association, school, sponsor, vendor. */
  kinds: text().array().notNull().default(sql`'{}'::text[]`),
  contactPersonId: uuid().references(() => person.id),
  createdAt: createdAt(),
});
