import { pgEnum } from "drizzle-orm/pg-core";

/*
 * Postgres enums are kept for fixed structure and state machines only.
 * Anything a club configures (role types, space types, sports, seasons,
 * policy settings) is a row in a table, not an enum.
 */

// People
export const lifecycleStage = pgEnum("lifecycle_stage", ["lead", "engaged", "applied", "member", "former"]);
export const contactKind = pgEnum("contact_kind", ["email", "phone"]);
export const householdRelationship = pgEnum("household_relationship", ["adult", "dependent"]);
export const groupKind = pgEnum("group_kind", ["program", "team", "level", "committee", "parents_of", "staff_department", "custom"]);
export const groupMembershipRule = pgEnum("group_membership_rule", ["manual", "rule"]);
export const groupMemberSource = pgEnum("group_member_source", ["manual", "rule", "roster", "registration", "entitlement"]);

// Schedule
export const planStatus = pgEnum("plan_status", ["draft", "under_review", "approved", "published", "archived"]);
export const allocationKind = pgEnum("allocation_kind", ["program", "shared", "contract", "public", "closure", "maintenance"]);
export const sessionStatus = pgEnum("session_status", ["tentative", "confirmed", "cancelled", "completed"]);
export const participantRole = pgEnum("participant_role", ["participant", "host", "coach", "staff", "official"]);
export const participantStatus = pgEnum("participant_status", ["signed_up", "waitlisted", "cancelled", "checked_in", "no_show"]);
export const tradeStatus = pgEnum("trade_status", ["offered", "accepted", "declined", "in_mediation", "resolved", "withdrawn"]);

// Commerce
export const offeringKind = pgEnum("offering_kind", [
  "membership", "season_pass", "program_registration", "punch_card", "ticket", "guest_pass", "locker", "ice_contract", "product", "service",
]);
export const fulfilledBy = pgEnum("fulfilled_by", ["club", "vendor"]);
export const entitlementStatus = pgEnum("entitlement_status", ["pending", "active", "waitlisted", "expired", "cancelled", "used_up"]);

// Money
export const accountPolicy = pgEnum("account_policy", ["pay_now", "prepaid", "credit"]);
export const accountStanding = pgEnum("account_standing", ["good", "reminded", "charging_blocked", "closed"]);
export const chargeStatus = pgEnum("charge_status", ["pending", "posted", "voided"]);
export const invoiceStatus = pgEnum("invoice_status", ["draft", "issued", "partially_paid", "paid", "void"]);
export const paymentMethod = pgEnum("payment_method", ["card", "ach", "cash", "check", "account_credit"]);
export const paymentStatus = pgEnum("payment_status", ["pending", "succeeded", "failed", "refunded"]);

// Policy
export const policyKind = pgEnum("policy_kind", [
  "access", "capacity", "guest", "pricing", "account", "eligibility", "activation", "allocation", "compliance", "communication",
]);

// Messaging
export const conversationKind = pgEnum("conversation_kind", ["group", "office", "club"]);

// Forms
export const formKind = pgEnum("form_kind", ["waiver", "conduct", "medical", "photo"]);

// RSVP and attendance (team sessions)
export const rsvpAnswer = pgEnum("rsvp_answer", ["going", "maybe", "not_going"]);
export const attendanceMark = pgEnum("attendance_mark", ["present", "absent", "excused"]);

// Tickets
export const ticketChannel = pgEnum("ticket_channel", ["online", "door"]);
export const ticketStatus = pgEnum("ticket_status", ["valid", "checked_in", "void"]);
export const ticketLineKind = pgEnum("ticket_line_kind", ["admission", "member", "under4", "rental"]);
