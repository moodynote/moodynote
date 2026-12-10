-- One organization. Nothing kept a second from being made before: the oldest takes the workspaces
-- of any other, and the others go.
UPDATE "workspaces" SET "organization_id" = (SELECT "id" FROM "organizations" ORDER BY "created_at", "id" LIMIT 1) WHERE "organization_id" <> (SELECT "id" FROM "organizations" ORDER BY "created_at", "id" LIMIT 1);--> statement-breakpoint
DELETE FROM "organizations" WHERE "id" <> (SELECT "id" FROM "organizations" ORDER BY "created_at", "id" LIMIT 1);--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_one" ON "organizations" USING btree ((true));--> statement-breakpoint
ALTER TABLE "organizations" DROP COLUMN "name";
