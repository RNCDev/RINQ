CREATE TYPE "public"."attendance_mark" AS ENUM('present', 'absent', 'excused');--> statement-breakpoint
CREATE TYPE "public"."rsvp_answer" AS ENUM('going', 'maybe', 'not_going');--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "rsvp" "rsvp_answer";--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "rsvp_note" text;--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "rsvp_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "rsvp_by_person_id" uuid;--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "attendance" "attendance_mark";--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "attendance_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "attendance_by_person_id" uuid;--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "rsvp_demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "session_participant" ADD COLUMN "attendance_demo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "session_participant" ADD CONSTRAINT "session_participant_rsvp_by_person_id_person_id_fk" FOREIGN KEY ("rsvp_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_participant" ADD CONSTRAINT "session_participant_attendance_by_person_id_person_id_fk" FOREIGN KEY ("attendance_by_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;