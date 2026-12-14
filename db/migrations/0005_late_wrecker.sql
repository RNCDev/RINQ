CREATE TYPE "public"."ticket_channel" AS ENUM('online', 'door');--> statement-breakpoint
CREATE TYPE "public"."ticket_line_kind" AS ENUM('admission', 'member', 'under4', 'rental');--> statement-breakpoint
CREATE TYPE "public"."ticket_status" AS ENUM('valid', 'checked_in', 'void');--> statement-breakpoint
CREATE TABLE "ticket_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"kind" "ticket_line_kind" NOT NULL,
	"person_id" uuid,
	"quantity" integer NOT NULL,
	"unit_cents" integer NOT NULL,
	"discount_pct" smallint DEFAULT 0 NOT NULL,
	"amount_cents" integer NOT NULL,
	CONSTRAINT "line_quantity_positive" CHECK ("ticket_line"."quantity" > 0),
	CONSTRAINT "line_amounts_non_negative" CHECK ("ticket_line"."unit_cents" >= 0 and "ticket_line"."amount_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ticket_order" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"code" text NOT NULL,
	"buyer_name" text NOT NULL,
	"buyer_email" text,
	"buyer_person_id" uuid,
	"sold_by_person_id" uuid,
	"channel" "ticket_channel" NOT NULL,
	"status" "ticket_status" DEFAULT 'valid' NOT NULL,
	"total_cents" integer NOT NULL,
	"checked_in_at" timestamp with time zone,
	"checked_in_by_person_id" uuid,
	"voided_at" timestamp with time zone,
	"voided_by_person_id" uuid,
	"demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_total_non_negative" CHECK ("ticket_order"."total_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "ticket_override" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"admission_cents" integer,
	"rental_cents" integer,
	"member_discount_pct" smallint,
	"capacity" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "override_discount_range" CHECK ("ticket_override"."member_discount_pct" between 0 and 100),
	CONSTRAINT "override_capacity_positive" CHECK ("ticket_override"."capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "ticket_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"admission_cents" integer NOT NULL,
	"rental_cents" integer NOT NULL,
	"member_discount_pct" smallint NOT NULL,
	"capacity" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "series_discount_range" CHECK ("ticket_series"."member_discount_pct" between 0 and 100),
	CONSTRAINT "series_capacity_positive" CHECK ("ticket_series"."capacity" > 0),
	CONSTRAINT "series_prices_non_negative" CHECK ("ticket_series"."admission_cents" >= 0 and "ticket_series"."rental_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "allocation" ADD COLUMN "ticket_series_id" uuid;--> statement-breakpoint
ALTER TABLE "ticket_line" ADD CONSTRAINT "ticket_line_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_line" ADD CONSTRAINT "ticket_line_order_id_ticket_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."ticket_order"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_line" ADD CONSTRAINT "ticket_line_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_order" ADD CONSTRAINT "ticket_order_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_order" ADD CONSTRAINT "ticket_order_session_id_scheduled_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."scheduled_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_order" ADD CONSTRAINT "ticket_order_buyer_person_id_person_id_fk" FOREIGN KEY ("buyer_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_order" ADD CONSTRAINT "ticket_order_sold_by_person_id_person_id_fk" FOREIGN KEY ("sold_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_order" ADD CONSTRAINT "ticket_order_checked_in_by_person_id_person_id_fk" FOREIGN KEY ("checked_in_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_order" ADD CONSTRAINT "ticket_order_voided_by_person_id_person_id_fk" FOREIGN KEY ("voided_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_override" ADD CONSTRAINT "ticket_override_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_override" ADD CONSTRAINT "ticket_override_session_id_scheduled_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."scheduled_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_series" ADD CONSTRAINT "ticket_series_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_line_order_id_index" ON "ticket_line" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_order_code_index" ON "ticket_order" USING btree ("code");--> statement-breakpoint
CREATE INDEX "ticket_order_session_id_status_index" ON "ticket_order" USING btree ("session_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_override_session_id_index" ON "ticket_override" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_series_organization_id_key_index" ON "ticket_series" USING btree ("organization_id","key");--> statement-breakpoint
ALTER TABLE "allocation" ADD CONSTRAINT "allocation_ticket_series_id_ticket_series_id_fk" FOREIGN KEY ("ticket_series_id") REFERENCES "public"."ticket_series"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Data: ticket permissions for default roles an admin hasn't edited (lib/roles-defaults.ts holds the same table).
INSERT INTO "role_permission" ("organization_id", "role_type_id", "permission")
SELECT r.organization_id, r.id, d.permission
FROM "role_type" r
JOIN (VALUES
  ('club_admin', 'tickets.sell'), ('club_staff', 'tickets.sell'), ('front_desk', 'tickets.sell'), ('club_admin', 'tickets.manage')
) AS d(key, permission) ON d.key = r.key
WHERE NOT EXISTS (SELECT 1 FROM "audit_event" e WHERE e.entity_id = r.id)
  AND NOT EXISTS (SELECT 1 FROM "role_permission" x WHERE x.role_type_id = r.id AND x.permission = d.permission);
