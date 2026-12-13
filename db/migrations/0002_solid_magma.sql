CREATE TYPE "public"."conversation_kind" AS ENUM('group', 'office', 'club');--> statement-breakpoint
CREATE TABLE "conversation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "conversation_kind" NOT NULL,
	"group_id" uuid,
	"person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversation_read" (
	"conversation_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_read_conversation_id_person_id_pk" PRIMARY KEY("conversation_id","person_id")
);
--> statement-breakpoint
CREATE TABLE "message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"author_person_id" uuid,
	"as_office" boolean DEFAULT false NOT NULL,
	"body" text NOT NULL,
	"is_announcement" boolean DEFAULT false NOT NULL,
	"pinned_at" timestamp with time zone,
	"pinned_by_person_id" uuid,
	"removed_at" timestamp with time zone,
	"removed_by_person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_group_id_person_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_read" ADD CONSTRAINT "conversation_read_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_read" ADD CONSTRAINT "conversation_read_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_author_person_id_person_id_fk" FOREIGN KEY ("author_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_pinned_by_person_id_person_id_fk" FOREIGN KEY ("pinned_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_removed_by_person_id_person_id_fk" FOREIGN KEY ("removed_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_group_id_index" ON "conversation" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_person_id_index" ON "conversation" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_one_club_per_org" ON "conversation" USING btree ("organization_id") WHERE "conversation"."kind" = 'club';--> statement-breakpoint
CREATE INDEX "message_conversation_id_created_at_index" ON "message" USING btree ("conversation_id","created_at");--> statement-breakpoint
-- Data: messaging permissions for default roles an admin hasn't edited (lib/roles-defaults.ts holds the same table).
INSERT INTO "role_permission" ("organization_id", "role_type_id", "permission")
SELECT r.organization_id, r.id, d.permission
FROM "role_type" r
JOIN (VALUES
  ('club_admin', 'messages.inbox'), ('club_admin', 'messages.announce'), ('club_admin', 'messages.moderate'),
  ('commissioner', 'messages.inbox'), ('commissioner', 'messages.announce'), ('commissioner', 'messages.moderate'),
  ('league_owner', 'messages.inbox'), ('league_owner', 'messages.announce'), ('league_owner', 'messages.moderate'),
  ('club_staff', 'messages.inbox'), ('club_staff', 'messages.announce'), ('club_staff', 'messages.moderate'),
  ('board_member', 'messages.inbox'), ('board_member', 'messages.announce'), ('board_member', 'messages.moderate'),
  ('front_desk', 'messages.inbox'), ('front_desk', 'messages.announce'), ('front_desk', 'messages.moderate'),
  ('team_owner', 'messages.moderate'), ('team_owner', 'messages.announce'),
  ('team_manager', 'messages.moderate'), ('team_manager', 'messages.announce'),
  ('program_head', 'messages.moderate'), ('program_head', 'messages.announce'),
  ('coach', 'messages.moderate'), ('coach', 'messages.announce')
) AS d(key, permission) ON d.key = r.key
WHERE NOT EXISTS (SELECT 1 FROM "audit_event" e WHERE e.entity_id = r.id)
  AND NOT EXISTS (SELECT 1 FROM "role_permission" x WHERE x.role_type_id = r.id AND x.permission = d.permission);
