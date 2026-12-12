/**
 * The rules: each club's policies, versioned with an effective date (doc 02 §3.5).
 * Wissahickon-specific behaviour (application-only access, the person-counted cap,
 * member-nominated guests, credit accounts, volunteer-activated sessions) lives
 * here as settings, not as special code.
 */
import { index, integer, jsonb, pgTable, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id } from "./_shared";
import { policyKind } from "./enums";
import { person } from "./people";
import { organizationId } from "./tenancy";

export const policy = pgTable("policy", {
  id: id(),
  organizationId: organizationId(),
  kind: policyKind().notNull(),
  version: integer().notNull().default(1),
  /** The settings for this kind, e.g. account: {"cycle":"monthly","agingLimit":"half_season","enforcement":"block_charging"}. */
  settings: jsonb().notNull(),
  effectiveFrom: at().notNull(),
  createdByPersonId: uuid().references(() => person.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.kind, t.version), index().on(t.organizationId, t.kind, t.effectiveFrom)]);
