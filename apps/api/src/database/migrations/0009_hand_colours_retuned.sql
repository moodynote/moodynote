-- Six of the twelve hand colours are replaced. The old rule comes off first: it would refuse the
-- new names the accounts are moved to.
ALTER TABLE "users" DROP CONSTRAINT "users_hand_color_check";--> statement-breakpoint
-- An account wearing one of the six that go is dealt one of the six that come, in turn, live
-- accounts first and in the order they were made.
UPDATE "users" SET "hand_color" = (ARRAY['maroon', 'bronze', 'sky', 'indigo', 'lavender', 'plum'])[((ordered."n" - 1) % 6) + 1]
FROM (
  SELECT "id", row_number() OVER (ORDER BY ("deleted_at" IS NOT NULL), "created_at", "id") AS "n"
  FROM "users"
  WHERE "hand_color" IN ('gold', 'olive', 'teal', 'cyan', 'magenta', 'brown')
) AS ordered
WHERE "users"."id" = ordered."id";--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_hand_color_check" CHECK ("users"."hand_color" in ('red', 'maroon', 'orange', 'bronze', 'green', 'sky', 'blue', 'indigo', 'purple', 'lavender', 'plum', 'pink'));
