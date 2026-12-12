CREATE TYPE "public"."account_policy" AS ENUM('pay_now', 'prepaid', 'credit');--> statement-breakpoint
CREATE TYPE "public"."account_standing" AS ENUM('good', 'reminded', 'charging_blocked', 'closed');--> statement-breakpoint
CREATE TYPE "public"."allocation_kind" AS ENUM('program', 'shared', 'contract', 'public', 'closure', 'maintenance');--> statement-breakpoint
CREATE TYPE "public"."charge_status" AS ENUM('pending', 'posted', 'voided');--> statement-breakpoint
CREATE TYPE "public"."contact_kind" AS ENUM('email', 'phone');--> statement-breakpoint
CREATE TYPE "public"."entitlement_status" AS ENUM('pending', 'active', 'waitlisted', 'expired', 'cancelled', 'used_up');--> statement-breakpoint
CREATE TYPE "public"."fulfilled_by" AS ENUM('club', 'vendor');--> statement-breakpoint
CREATE TYPE "public"."group_kind" AS ENUM('program', 'team', 'level', 'committee', 'parents_of', 'staff_department', 'custom');--> statement-breakpoint
CREATE TYPE "public"."group_member_source" AS ENUM('manual', 'rule', 'roster', 'registration', 'entitlement');--> statement-breakpoint
CREATE TYPE "public"."group_membership_rule" AS ENUM('manual', 'rule');--> statement-breakpoint
CREATE TYPE "public"."household_relationship" AS ENUM('adult', 'dependent');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('draft', 'issued', 'partially_paid', 'paid', 'void');--> statement-breakpoint
CREATE TYPE "public"."lifecycle_stage" AS ENUM('lead', 'engaged', 'applied', 'member', 'former');--> statement-breakpoint
CREATE TYPE "public"."offering_kind" AS ENUM('membership', 'season_pass', 'program_registration', 'punch_card', 'ticket', 'guest_pass', 'locker', 'ice_contract', 'product', 'service');--> statement-breakpoint
CREATE TYPE "public"."participant_role" AS ENUM('participant', 'host', 'coach', 'staff', 'official');--> statement-breakpoint
CREATE TYPE "public"."participant_status" AS ENUM('signed_up', 'waitlisted', 'cancelled', 'checked_in', 'no_show');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('card', 'ach', 'cash', 'check', 'account_credit');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'succeeded', 'failed', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."plan_status" AS ENUM('draft', 'under_review', 'approved', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."policy_kind" AS ENUM('access', 'capacity', 'guest', 'pricing', 'account', 'eligibility', 'activation', 'allocation', 'compliance', 'communication');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('tentative', 'confirmed', 'cancelled', 'completed');--> statement-breakpoint
CREATE TYPE "public"."trade_status" AS ENUM('offered', 'accepted', 'declined', 'in_mediation', 'resolved', 'withdrawn');--> statement-breakpoint
CREATE TABLE "external_ref" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"source" text NOT NULL,
	"external_id" text NOT NULL,
	"entity_table" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"timezone" text DEFAULT 'America/New_York' NOT NULL,
	"template" text DEFAULT 'members_club' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "contact_point" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"kind" "contact_kind" NOT NULL,
	"value" text NOT NULL,
	"label" text,
	"is_primary" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_org" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kinds" text[] DEFAULT '{}'::text[] NOT NULL,
	"contact_person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "group_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"source" "group_member_source" DEFAULT 'manual' NOT NULL,
	"jersey_number" text,
	"position" text,
	"starts_on" date,
	"ends_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guardianship" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"guardian_person_id" uuid NOT NULL,
	"minor_person_id" uuid NOT NULL,
	"can_manage_registrations" boolean DEFAULT true NOT NULL,
	"can_sign_waivers" boolean DEFAULT true NOT NULL,
	"can_view_medical" boolean DEFAULT true NOT NULL,
	"receives_messages" boolean DEFAULT true NOT NULL,
	"can_pick_up" boolean DEFAULT true NOT NULL,
	"verified_by_person_id" uuid,
	"verified_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "not_own_guardian" CHECK ("guardianship"."guardian_person_id" <> "guardianship"."minor_person_id")
);
--> statement-breakpoint
CREATE TABLE "household" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"primary_person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "household_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"household_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"relationship" "household_relationship" NOT NULL,
	"can_charge" boolean DEFAULT false NOT NULL,
	"charge_limit_cents_per_day" integer,
	"billing_share_bp" integer DEFAULT 10000 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_share_range" CHECK ("household_member"."billing_share_bp" between 0 and 10000)
);
--> statement-breakpoint
CREATE TABLE "person" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"preferred_name" text,
	"date_of_birth" date,
	"lifecycle_stage" "lifecycle_stage" DEFAULT 'lead' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "person_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "group_kind" NOT NULL,
	"parent_group_id" uuid,
	"sport_id" uuid,
	"season_id" uuid,
	"membership_rule" "group_membership_rule" DEFAULT 'manual' NOT NULL,
	"rule_definition" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_assignment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role_type_id" uuid NOT NULL,
	"scope_group_id" uuid,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "role_type" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"tier" text,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "facility" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"timezone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "season" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "season_dates" CHECK ("season"."ends_on" > "season"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "space" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"space_type_id" uuid NOT NULL,
	"parent_space_id" uuid,
	"name" text NOT NULL,
	"capacity" integer,
	"buffer_minutes" integer DEFAULT 0 NOT NULL,
	"attributes" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "space_type" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"schedulable" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sport" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "allocation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"space_id" uuid NOT NULL,
	"kind" "allocation_kind" NOT NULL,
	"title" text NOT NULL,
	"weekday" smallint NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"valid_from" date NOT NULL,
	"valid_until" date NOT NULL,
	"rate_cents_per_hour" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weekday_range" CHECK ("allocation"."weekday" between 0 and 6),
	CONSTRAINT "allocation_times" CHECK ("allocation"."end_time" > "allocation"."start_time")
);
--> statement-breakpoint
CREATE TABLE "allocation_owner" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"allocation_id" uuid NOT NULL,
	"group_id" uuid,
	"external_org_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "one_owner" CHECK (num_nonnulls("allocation_owner"."group_id", "allocation_owner"."external_org_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "allocation_plan" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"status" "plan_status" DEFAULT 'draft' NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"approved_by_person_id" uuid,
	"approved_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ice_trade" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"offered_by_group_id" uuid NOT NULL,
	"offered_to_group_id" uuid NOT NULL,
	"offered_by_person_id" uuid NOT NULL,
	"give_session_id" uuid,
	"want_session_id" uuid,
	"status" "trade_status" DEFAULT 'offered' NOT NULL,
	"note" text,
	"decided_by_person_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trade_has_ice" CHECK (num_nonnulls("ice_trade"."give_session_id", "ice_trade"."want_session_id") >= 1)
);
--> statement-breakpoint
CREATE TABLE "scheduled_session" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"allocation_id" uuid,
	"space_id" uuid NOT NULL,
	"title" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "session_status" DEFAULT 'confirmed' NOT NULL,
	"capacity" integer,
	"min_hosts" integer DEFAULT 0 NOT NULL,
	"min_signups" integer DEFAULT 0 NOT NULL,
	"activation_cutoff_at" timestamp with time zone,
	"cancelled_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_times" CHECK ("scheduled_session"."ends_at" > "scheduled_session"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "session_eligible_group" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_participant" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role" "participant_role" DEFAULT 'participant' NOT NULL,
	"status" "participant_status" DEFAULT 'signed_up' NOT NULL,
	"entitlement_id" uuid,
	"checked_in_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "entitlement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"offering_id" uuid NOT NULL,
	"holder_person_id" uuid,
	"holder_household_id" uuid,
	"holder_external_org_id" uuid,
	"billing_account_id" uuid,
	"sponsor_person_id" uuid,
	"status" "entitlement_status" DEFAULT 'pending' NOT NULL,
	"valid_from" timestamp with time zone,
	"valid_until" timestamp with time zone,
	"uses_total" integer,
	"uses_remaining" integer,
	"waitlist_position" integer,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "one_holder" CHECK (num_nonnulls("entitlement"."holder_person_id", "entitlement"."holder_household_id", "entitlement"."holder_external_org_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "offering" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "offering_kind" NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"season_id" uuid,
	"sport_id" uuid,
	"grants_group_id" uuid,
	"capacity" integer,
	"fulfilled_by" "fulfilled_by" DEFAULT 'club' NOT NULL,
	"vendor_external_org_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"details" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"offering_id" uuid NOT NULL,
	"label" text NOT NULL,
	"audience_key" text,
	"amount_cents" integer NOT NULL,
	"valid_from" date,
	"valid_until" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_non_negative" CHECK ("price"."amount_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "billing_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"household_id" uuid,
	"external_org_id" uuid,
	"name" text NOT NULL,
	"policy" "account_policy" DEFAULT 'credit' NOT NULL,
	"billing_day" smallint DEFAULT 1 NOT NULL,
	"credit_limit_cents" integer,
	"standing" "account_standing" DEFAULT 'good' NOT NULL,
	"standing_changed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "one_account_owner" CHECK (num_nonnulls("billing_account"."household_id", "billing_account"."external_org_id") = 1),
	CONSTRAINT "billing_day_range" CHECK ("billing_account"."billing_day" between 1 and 28)
);
--> statement-breakpoint
CREATE TABLE "charge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"billing_account_id" uuid NOT NULL,
	"person_id" uuid,
	"charged_by_person_id" uuid,
	"offering_id" uuid,
	"entitlement_id" uuid,
	"description" text NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"unit_amount_cents" integer NOT NULL,
	"amount_cents" integer NOT NULL,
	"channel" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"invoice_id" uuid,
	"status" charge_status DEFAULT 'posted' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "amount_matches" CHECK ("charge"."amount_cents" = "charge"."quantity" * "charge"."unit_amount_cents")
);
--> statement-breakpoint
CREATE TABLE "invoice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"billing_account_id" uuid NOT NULL,
	"number" text NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"issued_at" timestamp with time zone,
	"due_at" timestamp with time zone,
	"total_cents" integer DEFAULT 0 NOT NULL,
	"status" "invoice_status" DEFAULT 'draft' NOT NULL,
	"external_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"billing_account_id" uuid NOT NULL,
	"invoice_id" uuid,
	"amount_cents" integer NOT NULL,
	"method" "payment_method" NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"received_at" timestamp with time zone,
	"processor_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_positive" CHECK ("payment"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "policy" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" "policy_kind" NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"settings" jsonb NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"created_by_person_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "external_ref" ADD CONSTRAINT "external_ref_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_point" ADD CONSTRAINT "contact_point_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_point" ADD CONSTRAINT "contact_point_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_org" ADD CONSTRAINT "external_org_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "external_org" ADD CONSTRAINT "external_org_contact_person_id_person_id_fk" FOREIGN KEY ("contact_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_group_id_person_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_member" ADD CONSTRAINT "group_member_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardianship" ADD CONSTRAINT "guardianship_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardianship" ADD CONSTRAINT "guardianship_guardian_person_id_person_id_fk" FOREIGN KEY ("guardian_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardianship" ADD CONSTRAINT "guardianship_minor_person_id_person_id_fk" FOREIGN KEY ("minor_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardianship" ADD CONSTRAINT "guardianship_verified_by_person_id_person_id_fk" FOREIGN KEY ("verified_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household" ADD CONSTRAINT "household_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household" ADD CONSTRAINT "household_primary_person_id_person_id_fk" FOREIGN KEY ("primary_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_member" ADD CONSTRAINT "household_member_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_member" ADD CONSTRAINT "household_member_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_member" ADD CONSTRAINT "household_member_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_group" ADD CONSTRAINT "person_group_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_group" ADD CONSTRAINT "person_group_parent_group_id_person_group_id_fk" FOREIGN KEY ("parent_group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_group" ADD CONSTRAINT "person_group_sport_id_sport_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sport"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_group" ADD CONSTRAINT "person_group_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_role_type_id_role_type_id_fk" FOREIGN KEY ("role_type_id") REFERENCES "public"."role_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_scope_group_id_person_group_id_fk" FOREIGN KEY ("scope_group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_type" ADD CONSTRAINT "role_type_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facility" ADD CONSTRAINT "facility_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season" ADD CONSTRAINT "season_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space" ADD CONSTRAINT "space_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space" ADD CONSTRAINT "space_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space" ADD CONSTRAINT "space_space_type_id_space_type_id_fk" FOREIGN KEY ("space_type_id") REFERENCES "public"."space_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space" ADD CONSTRAINT "space_parent_space_id_space_id_fk" FOREIGN KEY ("parent_space_id") REFERENCES "public"."space"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "space_type" ADD CONSTRAINT "space_type_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sport" ADD CONSTRAINT "sport_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation" ADD CONSTRAINT "allocation_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation" ADD CONSTRAINT "allocation_plan_id_allocation_plan_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."allocation_plan"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation" ADD CONSTRAINT "allocation_space_id_space_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."space"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_owner" ADD CONSTRAINT "allocation_owner_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_owner" ADD CONSTRAINT "allocation_owner_allocation_id_allocation_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."allocation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_owner" ADD CONSTRAINT "allocation_owner_group_id_person_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_owner" ADD CONSTRAINT "allocation_owner_external_org_id_external_org_id_fk" FOREIGN KEY ("external_org_id") REFERENCES "public"."external_org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_plan" ADD CONSTRAINT "allocation_plan_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_plan" ADD CONSTRAINT "allocation_plan_approved_by_person_id_person_id_fk" FOREIGN KEY ("approved_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ice_trade" ADD CONSTRAINT "ice_trade_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ice_trade" ADD CONSTRAINT "ice_trade_offered_by_group_id_person_group_id_fk" FOREIGN KEY ("offered_by_group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ice_trade" ADD CONSTRAINT "ice_trade_offered_to_group_id_person_group_id_fk" FOREIGN KEY ("offered_to_group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ice_trade" ADD CONSTRAINT "ice_trade_offered_by_person_id_person_id_fk" FOREIGN KEY ("offered_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ice_trade" ADD CONSTRAINT "ice_trade_give_session_id_scheduled_session_id_fk" FOREIGN KEY ("give_session_id") REFERENCES "public"."scheduled_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ice_trade" ADD CONSTRAINT "ice_trade_want_session_id_scheduled_session_id_fk" FOREIGN KEY ("want_session_id") REFERENCES "public"."scheduled_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ice_trade" ADD CONSTRAINT "ice_trade_decided_by_person_id_person_id_fk" FOREIGN KEY ("decided_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session" ADD CONSTRAINT "scheduled_session_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session" ADD CONSTRAINT "scheduled_session_allocation_id_allocation_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."allocation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_session" ADD CONSTRAINT "scheduled_session_space_id_space_id_fk" FOREIGN KEY ("space_id") REFERENCES "public"."space"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_eligible_group" ADD CONSTRAINT "session_eligible_group_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_eligible_group" ADD CONSTRAINT "session_eligible_group_session_id_scheduled_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."scheduled_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_eligible_group" ADD CONSTRAINT "session_eligible_group_group_id_person_group_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_participant" ADD CONSTRAINT "session_participant_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_participant" ADD CONSTRAINT "session_participant_session_id_scheduled_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."scheduled_session"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_participant" ADD CONSTRAINT "session_participant_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_participant" ADD CONSTRAINT "session_participant_entitlement_id_entitlement_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlement"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_offering_id_offering_id_fk" FOREIGN KEY ("offering_id") REFERENCES "public"."offering"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_holder_person_id_person_id_fk" FOREIGN KEY ("holder_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_holder_household_id_household_id_fk" FOREIGN KEY ("holder_household_id") REFERENCES "public"."household"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_holder_external_org_id_external_org_id_fk" FOREIGN KEY ("holder_external_org_id") REFERENCES "public"."external_org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_billing_account_id_billing_account_id_fk" FOREIGN KEY ("billing_account_id") REFERENCES "public"."billing_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entitlement" ADD CONSTRAINT "entitlement_sponsor_person_id_person_id_fk" FOREIGN KEY ("sponsor_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offering" ADD CONSTRAINT "offering_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offering" ADD CONSTRAINT "offering_season_id_season_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."season"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offering" ADD CONSTRAINT "offering_sport_id_sport_id_fk" FOREIGN KEY ("sport_id") REFERENCES "public"."sport"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offering" ADD CONSTRAINT "offering_grants_group_id_person_group_id_fk" FOREIGN KEY ("grants_group_id") REFERENCES "public"."person_group"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offering" ADD CONSTRAINT "offering_vendor_external_org_id_external_org_id_fk" FOREIGN KEY ("vendor_external_org_id") REFERENCES "public"."external_org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price" ADD CONSTRAINT "price_offering_id_offering_id_fk" FOREIGN KEY ("offering_id") REFERENCES "public"."offering"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_account" ADD CONSTRAINT "billing_account_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_account" ADD CONSTRAINT "billing_account_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "public"."household"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "billing_account" ADD CONSTRAINT "billing_account_external_org_id_external_org_id_fk" FOREIGN KEY ("external_org_id") REFERENCES "public"."external_org"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_billing_account_id_billing_account_id_fk" FOREIGN KEY ("billing_account_id") REFERENCES "public"."billing_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_charged_by_person_id_person_id_fk" FOREIGN KEY ("charged_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_offering_id_offering_id_fk" FOREIGN KEY ("offering_id") REFERENCES "public"."offering"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_entitlement_id_entitlement_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "public"."entitlement"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge" ADD CONSTRAINT "charge_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_billing_account_id_billing_account_id_fk" FOREIGN KEY ("billing_account_id") REFERENCES "public"."billing_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_billing_account_id_billing_account_id_fk" FOREIGN KEY ("billing_account_id") REFERENCES "public"."billing_account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy" ADD CONSTRAINT "policy_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "policy" ADD CONSTRAINT "policy_created_by_person_id_person_id_fk" FOREIGN KEY ("created_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "external_ref_organization_id_source_entity_table_external_id_index" ON "external_ref" USING btree ("organization_id","source","entity_table","external_id");--> statement-breakpoint
CREATE INDEX "external_ref_entity_table_entity_id_index" ON "external_ref" USING btree ("entity_table","entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_point_person_id_kind_value_index" ON "contact_point" USING btree ("person_id","kind","value");--> statement-breakpoint
CREATE INDEX "contact_point_kind_value_index" ON "contact_point" USING btree ("kind","value");--> statement-breakpoint
CREATE UNIQUE INDEX "group_member_group_id_person_id_index" ON "group_member" USING btree ("group_id","person_id");--> statement-breakpoint
CREATE INDEX "group_member_person_id_index" ON "group_member" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "guardianship_guardian_person_id_minor_person_id_index" ON "guardianship" USING btree ("guardian_person_id","minor_person_id");--> statement-breakpoint
CREATE INDEX "guardianship_minor_person_id_index" ON "guardianship" USING btree ("minor_person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "household_member_household_id_person_id_index" ON "household_member" USING btree ("household_id","person_id");--> statement-breakpoint
CREATE INDEX "household_member_person_id_index" ON "household_member" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "person_organization_id_last_name_index" ON "person" USING btree ("organization_id","last_name");--> statement-breakpoint
CREATE UNIQUE INDEX "person_group_organization_id_name_index" ON "person_group" USING btree ("organization_id","name");--> statement-breakpoint
CREATE INDEX "role_assignment_person_id_index" ON "role_assignment" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "role_assignment_scope_group_id_index" ON "role_assignment" USING btree ("scope_group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "role_type_organization_id_key_index" ON "role_type" USING btree ("organization_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "season_organization_id_name_index" ON "season" USING btree ("organization_id","name");--> statement-breakpoint
CREATE INDEX "space_facility_id_index" ON "space" USING btree ("facility_id");--> statement-breakpoint
CREATE INDEX "space_parent_space_id_index" ON "space" USING btree ("parent_space_id");--> statement-breakpoint
CREATE UNIQUE INDEX "space_type_organization_id_key_index" ON "space_type" USING btree ("organization_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "sport_organization_id_key_index" ON "sport" USING btree ("organization_id","key");--> statement-breakpoint
CREATE INDEX "allocation_plan_id_index" ON "allocation" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "allocation_owner_allocation_id_index" ON "allocation_owner" USING btree ("allocation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "allocation_plan_organization_id_name_version_index" ON "allocation_plan" USING btree ("organization_id","name","version");--> statement-breakpoint
CREATE INDEX "ice_trade_offered_to_group_id_status_index" ON "ice_trade" USING btree ("offered_to_group_id","status");--> statement-breakpoint
CREATE INDEX "scheduled_session_space_id_starts_at_index" ON "scheduled_session" USING btree ("space_id","starts_at");--> statement-breakpoint
CREATE INDEX "scheduled_session_allocation_id_index" ON "scheduled_session" USING btree ("allocation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "session_eligible_group_session_id_group_id_index" ON "session_eligible_group" USING btree ("session_id","group_id");--> statement-breakpoint
CREATE INDEX "session_eligible_group_group_id_index" ON "session_eligible_group" USING btree ("group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "session_participant_session_id_person_id_role_index" ON "session_participant" USING btree ("session_id","person_id","role");--> statement-breakpoint
CREATE INDEX "session_participant_person_id_index" ON "session_participant" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "entitlement_holder_person_id_index" ON "entitlement" USING btree ("holder_person_id");--> statement-breakpoint
CREATE INDEX "entitlement_holder_household_id_index" ON "entitlement" USING btree ("holder_household_id");--> statement-breakpoint
CREATE INDEX "entitlement_offering_id_status_index" ON "entitlement" USING btree ("offering_id","status");--> statement-breakpoint
CREATE INDEX "offering_organization_id_kind_index" ON "offering" USING btree ("organization_id","kind");--> statement-breakpoint
CREATE INDEX "price_offering_id_index" ON "price" USING btree ("offering_id");--> statement-breakpoint
CREATE INDEX "charge_billing_account_id_occurred_at_index" ON "charge" USING btree ("billing_account_id","occurred_at");--> statement-breakpoint
CREATE INDEX "charge_invoice_id_index" ON "charge" USING btree ("invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_organization_id_number_index" ON "invoice" USING btree ("organization_id","number");--> statement-breakpoint
CREATE INDEX "invoice_billing_account_id_index" ON "invoice" USING btree ("billing_account_id");--> statement-breakpoint
CREATE INDEX "payment_billing_account_id_index" ON "payment" USING btree ("billing_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "policy_organization_id_kind_version_index" ON "policy" USING btree ("organization_id","kind","version");--> statement-breakpoint
CREATE INDEX "policy_organization_id_kind_effective_from_index" ON "policy" USING btree ("organization_id","kind","effective_from");