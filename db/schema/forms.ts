/**
 * Forms: the club's versioned documents (liability waiver, code of conduct, medical and
 * emergency form, photo release), who signed which version for which season, and each
 * person's medical details and emergency contacts. Who may sign, edit and see what is
 * computed in lib/forms.ts from guardianships, rosters and permissions.
 */
import { boolean, check, index, integer, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { at, createdAt, id, updatedAt } from "./_shared";
import { formKind } from "./enums";
import { season } from "./facility";
import { person } from "./people";
import { organizationId } from "./tenancy";

export const formDocument = pgTable("form_document", {
  id: id(),
  organizationId: organizationId(),
  kind: formKind().notNull(),
  title: text().notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex().on(t.organizationId, t.kind)]);

/** A published version. The newest is current; `resign` asks everyone to sign it again. */
export const formVersion = pgTable("form_version", {
  id: id(),
  documentId: uuid().notNull().references(() => formDocument.id),
  version: integer().notNull(),
  body: text().notNull(),
  resign: boolean().notNull().default(true),
  publishedAt: at().notNull().defaultNow(),
  publishedByPersonId: uuid().references(() => person.id),
}, (t) => [uniqueIndex().on(t.documentId, t.version)]);

/** One signing. The latest row for (subject, document, season) is the one that counts. */
export const formSignature = pgTable("form_signature", {
  id: id(),
  organizationId: organizationId(),
  versionId: uuid().notNull().references(() => formVersion.id),
  /** Who the form is about. */
  subjectPersonId: uuid().notNull().references(() => person.id),
  /** Who signed: the subject or a guardian. Null only for demo rows. */
  signerPersonId: uuid().references(() => person.id),
  seasonId: uuid().notNull().references(() => season.id),
  signedName: text().notNull(),
  /** The photo release's yes or no. */
  choice: boolean(),
  demo: boolean().notNull().default(false),
  signedAt: at().notNull().defaultNow(),
}, (t) => [index().on(t.subjectPersonId, t.seasonId)]);

export const medicalRecord = pgTable("medical_record", {
  personId: uuid().primaryKey().references(() => person.id),
  organizationId: organizationId(),
  allergies: text(),
  conditions: text(),
  medications: text(),
  doctorName: text(),
  doctorPhone: text(),
  shareWithCoaches: boolean().notNull().default(false),
  updatedAt: updatedAt(),
  updatedByPersonId: uuid().references(() => person.id),
});

export const emergencyContact = pgTable("emergency_contact", {
  id: id(),
  organizationId: organizationId(),
  personId: uuid().notNull().references(() => person.id),
  position: smallint().notNull(),
  name: text().notNull(),
  relationship: text(),
  phone: text().notNull(),
}, (t) => [
  uniqueIndex().on(t.personId, t.position),
  check("emergency_contact_position", sql`${t.position} between 1 and 3`),
]);
