import { sql } from 'drizzle-orm';
import { check, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, inList, primaryId, updatedAt } from './columns';

const ORGANIZATION_PLANS = ['free', 'enterprise'] as const;

export const organizations = pgTable(
  'organizations',
  {
    id: primaryId(),
    plan: text('plan').$type<(typeof ORGANIZATION_PLANS)[number]>().notNull().default('free'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    check('organizations_plan_check', sql`${table.plan} in (${inList(ORGANIZATION_PLANS)})`),
    // On a constant, so the table holds one row at most.
    uniqueIndex('organizations_one').on(sql`(true)`),
  ],
);
