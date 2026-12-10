ALTER TABLE "instance_settings" ADD COLUMN "setup_step" text;--> statement-breakpoint
ALTER TABLE "instance_settings" ADD COLUMN "email_postponed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "instance_settings" ADD CONSTRAINT "instance_settings_setup_step_check" CHECK ("instance_settings"."setup_step" in ('access', 'email', 'workspace', 'you'));