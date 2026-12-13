/**
 * The change log: who changed what, when, with the before and after.
 * Role and permission changes write here first; later features reuse it (doc 02 §6, point 6).
 */
import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { id } from "./_shared";
import { person } from "./people";
import { organizationId } from "./tenancy";

export const auditEvent = pgTable("audit_event", {
  id: id(),
  organizationId: organizationId(),
  actorPersonId: uuid().references(() => person.id),
  /** e.g. role.create, role.permissions, assignment.end. */
  action: text().notNull(),
  /** The kind of thing changed, e.g. role, role_assignment. */
  entity: text().notNull(),
  entityId: uuid(),
  before: jsonb(),
  after: jsonb(),
  at: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.organizationId, t.at.desc())]);
