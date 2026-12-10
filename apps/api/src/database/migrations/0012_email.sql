CREATE TABLE "notification_preferences" (
	"user_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"in_app_enabled" boolean DEFAULT true NOT NULL,
	"email_mode" text DEFAULT 'off' NOT NULL,
	"push_enabled" boolean DEFAULT true NOT NULL,
	CONSTRAINT "notification_preferences_user_id_event_type_pk" PRIMARY KEY("user_id","event_type"),
	CONSTRAINT "notification_preferences_event_type_check" CHECK ("notification_preferences"."event_type" in ('mention', 'comment', 'workspace')),
	CONSTRAINT "notification_preferences_email_mode_check" CHECK ("notification_preferences"."email_mode" in ('immediate', 'digest', 'off'))
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "emailed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "digest_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_unsent_idx" ON "notifications" USING btree ("created_at") WHERE "notifications"."emailed_at" is null;--> statement-breakpoint
-- Notifications written before email existed are never sent: turning email on later must not post the history.
UPDATE "notifications" SET "emailed_at" = "created_at";
