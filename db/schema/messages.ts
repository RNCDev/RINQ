/**
 * Messaging: a member's private thread with the club office, one chat per group
 * (team, program, level, division), and the club's announcements. Who may read and
 * post is computed from rosters, guardianships and permissions (lib/messages.ts),
 * never stored. Nothing here is sent by email or text in the demo.
 */
import { sql } from "drizzle-orm";
import { boolean, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { at, createdAt, id } from "./_shared";
import { conversationKind } from "./enums";
import { person, personGroup } from "./people";
import { organizationId } from "./tenancy";

export const conversation = pgTable("conversation", {
  id: id(),
  organizationId: organizationId(),
  kind: conversationKind().notNull(),
  /** For a group chat. */
  groupId: uuid().references(() => personGroup.id),
  /** For an office thread: the member it belongs to. */
  personId: uuid().references(() => person.id),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex().on(t.groupId),
  uniqueIndex().on(t.personId),
  uniqueIndex("conversation_one_club_per_org").on(t.organizationId).where(sql`${t.kind} = 'club'`),
]);

export const message = pgTable("message", {
  id: id(),
  organizationId: organizationId(),
  conversationId: uuid().notNull().references(() => conversation.id),
  /** Null only for seeded "Club office" demo messages. */
  authorPersonId: uuid().references(() => person.id),
  /** Written by an inbox holder for the club office: shown as "Club office". */
  asOffice: boolean().notNull().default(false),
  body: text().notNull(),
  isAnnouncement: boolean().notNull().default(false),
  pinnedAt: at(),
  pinnedByPersonId: uuid().references(() => person.id),
  /** Removed by a moderator: the text is hidden, the row stays. */
  removedAt: at(),
  removedByPersonId: uuid().references(() => person.id),
  createdAt: createdAt(),
}, (t) => [index().on(t.conversationId, t.createdAt)]);

export const conversationRead = pgTable("conversation_read", {
  conversationId: uuid().notNull().references(() => conversation.id),
  personId: uuid().notNull().references(() => person.id),
  lastReadAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.conversationId, t.personId] })]);
