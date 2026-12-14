CREATE TYPE "public"."form_kind" AS ENUM('waiver', 'conduct', 'medical', 'photo');--> statement-breakpoint
CREATE TABLE "emergency_contact" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"name" text NOT NULL,
	"relationship" text,
	"phone" text NOT NULL,
	CONSTRAINT "emergency_contact_position" CHECK ("emergency_contact"."position" between 1 and 3)
);
--> statement-breakpoint
CREATE TABLE "form_document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "form_kind" NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "form_signature" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"subject_person_id" uuid NOT NULL,
	"signer_person_id" uuid,
	"season_id" uuid NOT NULL,
	"signed_name" text NOT NULL,
	"choice" boolean,
	"demo" boolean DEFAULT false NOT NULL,
	"signed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "form_version" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"body" text NOT NULL,
	"resign" boolean DEFAULT true NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by_person_id" uuid
);
--> statement-breakpoint
CREATE TABLE "medical_record" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"allergies" text,
	"conditions" text,
	"medications" text,
	"doctor_name" text,
	"doctor_phone" text,
	"share_with_coaches" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by_person_id" uuid
);
--> statement-breakpoint
ALTER TABLE "emergency_contact" ADD CONSTRAINT "emergency_contact_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emergency_contact" ADD CONSTRAINT "emergency_contact_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_document" ADD CONSTRAINT "form_document_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_signature" ADD CONSTRAINT "form_signature_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_signature" ADD CONSTRAINT "form_signature_version_id_form_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."form_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_signature" ADD CONSTRAINT "form_signature_subject_person_id_person_id_fk" FOREIGN KEY ("subject_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_signature" ADD CONSTRAINT "form_signature_signer_person_id_person_id_fk" FOREIGN KEY ("signer_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_signature" ADD CONSTRAINT "form_signature_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_version" ADD CONSTRAINT "form_version_document_id_form_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."form_document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_version" ADD CONSTRAINT "form_version_published_by_person_id_person_id_fk" FOREIGN KEY ("published_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_record" ADD CONSTRAINT "medical_record_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_record" ADD CONSTRAINT "medical_record_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medical_record" ADD CONSTRAINT "medical_record_updated_by_person_id_person_id_fk" FOREIGN KEY ("updated_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "emergency_contact_person_id_position_index" ON "emergency_contact" USING btree ("person_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "form_document_organization_id_kind_index" ON "form_document" USING btree ("organization_id","kind");--> statement-breakpoint
CREATE INDEX "form_signature_subject_person_id_season_id_index" ON "form_signature" USING btree ("subject_person_id","season_id");--> statement-breakpoint
CREATE UNIQUE INDEX "form_version_document_id_version_index" ON "form_version" USING btree ("document_id","version");--> statement-breakpoint
-- Data: forms and medical permissions for Club admin roles an admin hasn't edited (lib/roles-defaults.ts holds the same table).
INSERT INTO "role_permission" ("organization_id", "role_type_id", "permission")
SELECT r.organization_id, r.id, d.permission
FROM "role_type" r
JOIN (VALUES
  ('club_admin', 'forms.manage'), ('club_admin', 'medical.view')
) AS d(key, permission) ON d.key = r.key
WHERE NOT EXISTS (SELECT 1 FROM "audit_event" e WHERE e.entity_id = r.id)
  AND NOT EXISTS (SELECT 1 FROM "role_permission" x WHERE x.role_type_id = r.id AND x.permission = d.permission);
