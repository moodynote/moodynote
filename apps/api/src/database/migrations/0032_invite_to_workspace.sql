ALTER TABLE "invites" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "invites" ADD COLUMN "workspace_role" text;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_workspace_role_check" CHECK ("invites"."workspace_role" is null or "invites"."workspace_role" in ('viewer', 'commenter', 'editor', 'owner'));