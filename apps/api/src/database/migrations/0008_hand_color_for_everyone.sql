-- Accounts without a colour take the twelve in turn, live accounts first and in the order they
-- were made, so a small instance starts with nobody sharing.
UPDATE "users" SET "hand_color" = (ARRAY['red', 'orange', 'gold', 'olive', 'green', 'teal', 'cyan', 'blue', 'purple', 'magenta', 'pink', 'brown'])[((ordered."n" - 1) % 12) + 1]
FROM (
  SELECT "id", row_number() OVER (ORDER BY ("deleted_at" IS NOT NULL), "created_at", "id") AS "n"
  FROM "users"
  WHERE "hand_color" IS NULL
) AS ordered
WHERE "users"."id" = ordered."id";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_hand_color_check";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "hand_color" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_hand_color_check" CHECK ("users"."hand_color" in ('red', 'orange', 'gold', 'olive', 'green', 'teal', 'cyan', 'blue', 'purple', 'magenta', 'pink', 'brown'));
