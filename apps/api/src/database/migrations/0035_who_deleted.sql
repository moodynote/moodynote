ALTER TABLE "boards" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- What is already in the trash says who put it there, as far as the audit log remembers.
UPDATE "boards" SET "deleted_by" = (
  SELECT "audit_logs"."actor_id" FROM "audit_logs"
  WHERE "audit_logs"."action" = 'board.deleted' AND "audit_logs"."target_id" = "boards"."id"::text
  ORDER BY "audit_logs"."created_at" DESC LIMIT 1
) WHERE "deleted_at" IS NOT NULL;--> statement-breakpoint
UPDATE "workspaces" SET "deleted_by" = (
  SELECT "audit_logs"."actor_id" FROM "audit_logs"
  WHERE "audit_logs"."action" = 'workspace.deleted'
    AND "audit_logs"."target_id" = "workspaces"."id"::text
  ORDER BY "audit_logs"."created_at" DESC LIMIT 1
) WHERE "deleted_at" IS NOT NULL;
