CREATE TABLE "board_templates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"state" "bytea" NOT NULL,
	"asset_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_templates_kind_check" CHECK ("board_templates"."kind" in ('board', 'frame'))
);
--> statement-breakpoint
ALTER TABLE "boards" DROP CONSTRAINT "boards_template_source_check";--> statement-breakpoint
ALTER TABLE "board_templates" ADD CONSTRAINT "board_templates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_templates" ADD CONSTRAINT "board_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_templates_workspace_idx" ON "board_templates" USING btree ("workspace_id");--> statement-breakpoint
ALTER TABLE "boards" DROP COLUMN "is_template";--> statement-breakpoint
ALTER TABLE "boards" DROP COLUMN "template_source";