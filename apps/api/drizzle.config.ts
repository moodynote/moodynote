import { defineConfig } from 'drizzle-kit';

// drizzle-kit generate connects to no database: it diffs the schema against the migration journal.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema/index.ts',
  out: './src/database/migrations',
  casing: 'snake_case',
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgres://localhost:5432/moodynote',
  },
});
