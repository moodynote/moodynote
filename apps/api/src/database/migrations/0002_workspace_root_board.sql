ALTER TABLE "instance_settings" ADD COLUMN "instance_name" text DEFAULT 'Moodynote' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "first_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_name" text;--> statement-breakpoint
-- The index below allows one parentless board in a workspace, so the oldest adopts the others:
-- without this the index cannot be created on data that holds several.
UPDATE "boards" AS b
SET "parent_board_id" = root."id"
FROM (
  SELECT DISTINCT ON ("workspace_id") "workspace_id", "id"
  FROM "boards"
  WHERE "parent_board_id" IS NULL AND "deleted_at" IS NULL
  ORDER BY "workspace_id", "created_at", "id"
) AS root
WHERE b."workspace_id" = root."workspace_id"
  AND b."parent_board_id" IS NULL
  AND b."deleted_at" IS NULL
  AND b."id" <> root."id";--> statement-breakpoint
CREATE UNIQUE INDEX "boards_workspace_root_unique" ON "boards" USING btree ("workspace_id") WHERE "boards"."parent_board_id" is null and "boards"."deleted_at" is null;