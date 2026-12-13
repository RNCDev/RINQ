CREATE TABLE "role_permission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"role_type_id" uuid NOT NULL,
	"permission" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"actor_person_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid,
	"before" jsonb,
	"after" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "role_assignment" ADD COLUMN "created_by_person_id" uuid;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD COLUMN "ended_by_person_id" uuid;--> statement-breakpoint
ALTER TABLE "role_type" ADD COLUMN "is_system" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "role_type" ADD COLUMN "retired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_type_id_role_type_id_fk" FOREIGN KEY ("role_type_id") REFERENCES "public"."role_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_actor_person_id_person_id_fk" FOREIGN KEY ("actor_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "role_permission_role_type_id_permission_index" ON "role_permission" USING btree ("role_type_id","permission");--> statement-breakpoint
CREATE INDEX "audit_event_organization_id_at_index" ON "audit_event" USING btree ("organization_id","at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_created_by_person_id_person_id_fk" FOREIGN KEY ("created_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_ended_by_person_id_person_id_fk" FOREIGN KEY ("ended_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Data: default roles for databases that already exist (lib/roles-defaults.ts holds the same table).
INSERT INTO "role_type" ("organization_id", "key", "name", "tier", "description", "is_system")
SELECT o.id, 'club_admin', 'Club admin', 'governance', 'Manages roles and who holds them. Built in: it can''t be retired.', true
FROM "organization" o
WHERE NOT EXISTS (SELECT 1 FROM "role_type" r WHERE r.organization_id = o.id AND r.key = 'club_admin');--> statement-breakpoint
INSERT INTO "role_permission" ("organization_id", "role_type_id", "permission")
SELECT r.organization_id, r.id, d.permission
FROM "role_type" r
JOIN (VALUES
  ('club_admin', 'club.view'), ('club_admin', 'people.search'), ('club_admin', 'accounts.view'), ('club_admin', 'roles.manage'), ('club_admin', 'audit.view'),
  ('commissioner', 'club.view'), ('commissioner', 'people.search'), ('commissioner', 'accounts.view'),
  ('league_owner', 'club.view'), ('league_owner', 'people.search'), ('league_owner', 'accounts.view'),
  ('club_staff', 'club.view'), ('club_staff', 'people.search'), ('club_staff', 'accounts.view'),
  ('board_member', 'club.view'), ('board_member', 'people.search'), ('board_member', 'accounts.view'),
  ('front_desk', 'club.view'), ('front_desk', 'people.search'), ('front_desk', 'accounts.view'),
  ('team_owner', 'team.manage'), ('team_manager', 'team.manage'), ('program_head', 'team.manage'), ('coach', 'team.manage')
) AS d(key, permission) ON d.key = r.key
WHERE NOT EXISTS (SELECT 1 FROM "role_permission" x WHERE x.role_type_id = r.id);--> statement-breakpoint
INSERT INTO "role_assignment" ("organization_id", "person_id", "role_type_id", "starts_on")
SELECT DISTINCT a.organization_id, a.person_id, admin.id, current_date
FROM "role_assignment" a
JOIN "role_type" t ON t.id = a.role_type_id
LEFT JOIN "person_group" g ON g.id = a.scope_group_id
JOIN "role_type" admin ON admin.organization_id = a.organization_id AND admin.key = 'club_admin'
WHERE t.tier IN ('governance', 'staff') AND t.retired_at IS NULL
  AND (a.scope_group_id IS NULL OR g.kind IN ('committee', 'staff_department'))
  AND a.starts_on <= current_date AND (a.ends_on IS NULL OR a.ends_on >= current_date)
  AND NOT EXISTS (
    SELECT 1 FROM "role_assignment" x WHERE x.role_type_id = admin.id
      AND x.starts_on <= current_date AND (x.ends_on IS NULL OR x.ends_on >= current_date));
