ALTER TABLE "users" ADD COLUMN "practiced_at" timestamp with time zone;--> statement-breakpoint
-- Everyone already here has been using the app, so the wall is for accounts made from now on.
UPDATE "users" SET "practiced_at" = "created_at";
