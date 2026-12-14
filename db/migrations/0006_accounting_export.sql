CREATE TABLE "accounting_export" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"actor_person_id" uuid,
	"from_day" date NOT NULL,
	"to_day" date NOT NULL,
	"file" text NOT NULL,
	"demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "accounting_mapping" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"account" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounting_export" ADD CONSTRAINT "accounting_export_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_export" ADD CONSTRAINT "accounting_export_actor_person_id_person_id_fk" FOREIGN KEY ("actor_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounting_mapping" ADD CONSTRAINT "accounting_mapping_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounting_export_organization_id_from_day_index" ON "accounting_export" USING btree ("organization_id","from_day");--> statement-breakpoint
CREATE UNIQUE INDEX "accounting_mapping_organization_id_key_index" ON "accounting_mapping" USING btree ("organization_id","key");--> statement-breakpoint
-- Data: the export permission for a default Club admin role an admin hasn't edited (lib/roles-defaults.ts holds the same table).
INSERT INTO "role_permission" ("organization_id", "role_type_id", "permission")
SELECT r.organization_id, r.id, d.permission
FROM "role_type" r
JOIN (VALUES ('club_admin', 'accounts.export')) AS d(key, permission) ON d.key = r.key
WHERE NOT EXISTS (SELECT 1 FROM "audit_event" e WHERE e.entity_id = r.id)
  AND NOT EXISTS (SELECT 1 FROM "role_permission" x WHERE x.role_type_id = r.id AND x.permission = d.permission);
