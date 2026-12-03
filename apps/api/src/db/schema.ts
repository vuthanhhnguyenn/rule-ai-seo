import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const demoRuns = sqliteTable('demo_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  jobId: text('job_id').notNull(),
  startedBy: text('started_by').notNull(),
  createdAt: text('created_at').notNull(),
});
