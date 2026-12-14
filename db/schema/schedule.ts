/**
 * When: the three layers of time (doc 02 §3.3).
 *   1. allocation_plan   – the yearly ice plan (Wissahickon: program heads + board, Aug/Sep)
 *   2. allocation        – a recurring block owned by one or more Groups or an outside org
 *   3. scheduled_session – a dated occurrence people attend
 * Plus who may attend (eligibility), who signed up or hosts (participants), and ice trades.
 */
import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, date, index, integer, pgTable, smallint, text, time, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id } from "./_shared";
import { allocationKind, attendanceMark, rsvpAnswer, participantRole, participantStatus, planStatus, sessionStatus, tradeStatus } from "./enums";
import { space } from "./facility";
import { entitlement } from "./commerce";
import { externalOrg, person, personGroup } from "./people";
import { organizationId } from "./tenancy";
import { ticketSeries } from "./tickets";

/** The yearly plan. Versioned; publishing it generates allocations' sessions. */
export const allocationPlan = pgTable("allocation_plan", {
  id: id(),
  organizationId: organizationId(),
  name: text().notNull(),
  version: integer().notNull().default(1),
  status: planStatus().notNull().default("draft"),
  startsOn: date().notNull(),
  endsOn: date().notNull(),
  approvedByPersonId: uuid().references(() => person.id),
  approvedAt: at(),
  publishedAt: at(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.name, t.version)]);

/** A recurring block of a space, e.g. "Men's league, Mon 8:30–9:45 pm, Oct–Mar". */
export const allocation = pgTable("allocation", {
  id: id(),
  organizationId: organizationId(),
  planId: uuid().notNull().references(() => allocationPlan.id),
  spaceId: uuid().notNull().references(() => space.id),
  kind: allocationKind().notNull(),
  title: text().notNull(),
  /** 0 = Sunday … 6 = Saturday, in the organization's time zone. */
  weekday: smallint().notNull(),
  startTime: time().notNull(),
  endTime: time().notNull(),
  validFrom: date().notNull(),
  validUntil: date().notNull(),
  /** Contract ice only: hourly rate in cents. */
  rateCentsPerHour: integer(),
  /** Public sessions: the ticket series that prices them (lib/tickets.ts). */
  ticketSeriesId: uuid().references((): AnyPgColumn => ticketSeries.id),
  createdAt: createdAt(),
}, (t) => [
  index().on(t.planId),
  check("weekday_range", sql`${t.weekday} between 0 and 6`),
  check("allocation_times", sql`${t.endTime} > ${t.startTime}`),
]);

/** Owners of a block. Several groups can share one (mixed skates); an outside org owns contract ice. */
export const allocationOwner = pgTable("allocation_owner", {
  id: id(),
  organizationId: organizationId(),
  allocationId: uuid().notNull().references(() => allocation.id),
  groupId: uuid().references(() => personGroup.id),
  externalOrgId: uuid().references(() => externalOrg.id),
  createdAt: createdAt(),
}, (t) => [
  index().on(t.allocationId),
  check("one_owner", sql`num_nonnulls(${t.groupId}, ${t.externalOrgId}) = 1`),
]);

/**
 * A dated occurrence on a space. Not called "session" to avoid clashing with
 * the auth library's session table.
 */
export const scheduledSession = pgTable("scheduled_session", {
  id: id(),
  organizationId: organizationId(),
  allocationId: uuid().references(() => allocation.id),
  spaceId: uuid().notNull().references(() => space.id),
  title: text().notNull(),
  startsAt: at().notNull(),
  endsAt: at().notNull(),
  status: sessionStatus().notNull().default("confirmed"),
  capacity: integer(),
  /** Activation rule (doc 02 §3.3): tentative until these are met by the cutoff, else auto-cancelled. */
  minHosts: integer().notNull().default(0),
  minSignups: integer().notNull().default(0),
  activationCutoffAt: at(),
  cancelledReason: text(),
  /** The closure that cancelled it. No foreign key: the mark stays when a closure that hasn't started is called off. */
  cancelledByClosureId: uuid(),
  createdAt: createdAt(),
}, (t) => [
  index().on(t.spaceId, t.startsAt),
  index().on(t.allocationId),
  check("session_times", sql`${t.endsAt} > ${t.startsAt}`),
]);

/** Which Groups may attend a session. A mixed skate lists several. */
export const sessionEligibleGroup = pgTable("session_eligible_group", {
  id: id(),
  organizationId: organizationId(),
  sessionId: uuid().notNull().references(() => scheduledSession.id),
  groupId: uuid().notNull().references(() => personGroup.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.sessionId, t.groupId), index().on(t.groupId)]);

/** A person's involvement in a session: signed up, hosting, coaching, checked in. */
export const sessionParticipant = pgTable("session_participant", {
  id: id(),
  organizationId: organizationId(),
  sessionId: uuid().notNull().references(() => scheduledSession.id),
  personId: uuid().notNull().references(() => person.id),
  role: participantRole().notNull().default("participant"),
  status: participantStatus().notNull().default("signed_up"),
  /** The entitlement used to attend (season pass, punch card, registration, guest pass). */
  entitlementId: uuid().references(() => entitlement.id),
  checkedInAt: at(),
  /** Team sessions: the family's answer (null = no reply), set by the person or a guardian until the start. */
  rsvp: rsvpAnswer(),
  rsvpNote: text(),
  rsvpAt: at(),
  rsvpByPersonId: uuid().references(() => person.id),
  /** Team sessions: the coach's mark (null = not taken). Never changes the answer. */
  attendance: attendanceMark(),
  attendanceAt: at(),
  attendanceByPersonId: uuid().references(() => person.id),
  /** Each marks its own field as demo data; a real answer or a coach's save clears it. */
  rsvpDemo: boolean().notNull().default(false),
  attendanceDemo: boolean().notNull().default(false),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.sessionId, t.personId, t.role), index().on(t.personId)]);

/** Program heads trading ice (doc 01 §C). Board mediation is an escalation of the same record. */
export const iceTrade = pgTable("ice_trade", {
  id: id(),
  organizationId: organizationId(),
  offeredByGroupId: uuid().notNull().references(() => personGroup.id),
  offeredToGroupId: uuid().notNull().references(() => personGroup.id),
  offeredByPersonId: uuid().notNull().references(() => person.id),
  /** What the offering side gives up and what it wants. Either may be empty (a plain release or request). */
  giveSessionId: uuid().references(() => scheduledSession.id),
  wantSessionId: uuid().references(() => scheduledSession.id),
  status: tradeStatus().notNull().default("offered"),
  note: text(),
  decidedByPersonId: uuid().references(() => person.id),
  decidedAt: at(),
  createdAt: createdAt(),
}, (t) => [
  index().on(t.offeredToGroupId, t.status),
  check("trade_has_ice", sql`num_nonnulls(${t.giveSessionId}, ${t.wantSessionId}) >= 1`),
]);
