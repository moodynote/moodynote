ALTER TABLE "board_elements" ADD COLUMN "search_tsv" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', coalesce(search_text, ''))) STORED;--> statement-breakpoint
ALTER TABLE "board_elements" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE INDEX "board_elements_search_idx" ON "board_elements" USING gin ("search_tsv");--> statement-breakpoint
CREATE INDEX "board_elements_tags_idx" ON "board_elements" USING gin ("tags");--> statement-breakpoint
CREATE INDEX "boards_tags_idx" ON "boards" USING gin ("tags");