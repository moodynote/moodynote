ALTER TABLE "users" DROP CONSTRAINT "users_authentication_method_check";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_authentication_method_check" CHECK ("users"."deleted_at" is not null or "users"."password_hash" is not null or "users"."oidc_subject" is not null);--> statement-breakpoint
-- Accounts deleted earlier were only hidden: they lose the person now, as a deletion does.
-- Their pictures and the mentions of them in comments are left to the code that deletes.
UPDATE "users" SET "email" = 'former-' || "id" || '@deleted.invalid', "display_name" = 'Former member', "first_name" = NULL, "last_name" = NULL, "avatar_asset_id" = NULL, "password_hash" = NULL, "oidc_subject" = NULL, "palette" = NULL, "time_zone" = NULL, "digest_sent_at" = NULL, "is_active" = false WHERE "deleted_at" IS NOT NULL;--> statement-breakpoint
DELETE FROM "workspace_members" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "deleted_at" IS NOT NULL);--> statement-breakpoint
DELETE FROM "user_group_members" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "deleted_at" IS NOT NULL);--> statement-breakpoint
DELETE FROM "notifications" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "deleted_at" IS NOT NULL);--> statement-breakpoint
DELETE FROM "notification_preferences" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "deleted_at" IS NOT NULL);--> statement-breakpoint
DELETE FROM "user_favorites" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "deleted_at" IS NOT NULL);--> statement-breakpoint
DELETE FROM "board_access" WHERE "user_id" IN (SELECT "id" FROM "users" WHERE "deleted_at" IS NOT NULL);--> statement-breakpoint
DELETE FROM "mentions" WHERE "mentioned_user_id" IN (SELECT "id" FROM "users" WHERE "deleted_at" IS NOT NULL);
