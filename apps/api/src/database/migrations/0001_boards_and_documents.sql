CREATE TABLE "board_documents" (
	"board_id" uuid PRIMARY KEY NOT NULL,
	"state" "bytea" NOT NULL,
	"state_vector" "bytea" NOT NULL,
	"projected_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "board_elements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"board_id" uuid NOT NULL,
	"parent_element_id" uuid,
	"type" text NOT NULL,
	"x" double precision NOT NULL,
	"y" double precision NOT NULL,
	"width" double precision NOT NULL,
	"height" double precision NOT NULL,
	"rotation" double precision DEFAULT 0 NOT NULL,
	"z_index" integer NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"linked_board_id" uuid,
	"data" jsonb NOT NULL,
	"search_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "board_elements_type_check" CHECK ("board_elements"."type" in ('note', 'image', 'video', 'link', 'file', 'drawing', 'arrow', 'container', 'frame', 'color_swatch', 'sticker'))
);
--> statement-breakpoint
CREATE TABLE "boards" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"parent_board_id" uuid,
	"title" text NOT NULL,
	"thumbnail_asset_id" uuid,
	"is_template" boolean DEFAULT false NOT NULL,
	"template_source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "boards_template_source_check" CHECK ("boards"."template_source" is null or "boards"."template_source" in ('user', 'system')),
	CONSTRAINT "boards_no_self_parent_check" CHECK ("boards"."parent_board_id" is distinct from "boards"."id")
);
--> statement-breakpoint
ALTER TABLE "board_documents" ADD CONSTRAINT "board_documents_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_elements" ADD CONSTRAINT "board_elements_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_elements" ADD CONSTRAINT "board_elements_linked_board_id_boards_id_fk" FOREIGN KEY ("linked_board_id") REFERENCES "public"."boards"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_parent_board_id_boards_id_fk" FOREIGN KEY ("parent_board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_elements_board_idx" ON "board_elements" USING btree ("board_id") WHERE "board_elements"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "board_elements_linked_board_unique" ON "board_elements" USING btree ("linked_board_id") WHERE "board_elements"."linked_board_id" is not null;--> statement-breakpoint
CREATE INDEX "boards_workspace_idx" ON "boards" USING btree ("workspace_id") WHERE "boards"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "boards_parent_idx" ON "boards" USING btree ("parent_board_id") WHERE "boards"."deleted_at" is null;