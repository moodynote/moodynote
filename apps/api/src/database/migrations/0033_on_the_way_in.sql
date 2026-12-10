ALTER TABLE "users" ADD COLUMN "welcomed_at" timestamp with time zone;--> statement-breakpoint
-- Everyone already here has been using the app: only accounts made from now on take the step.
UPDATE "users" SET "welcomed_at" = "created_at";
