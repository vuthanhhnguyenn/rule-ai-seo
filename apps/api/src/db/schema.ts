import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const demoRuns = sqliteTable('demo_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  jobId: text('job_id').notNull(),
  startedBy: text('started_by').notNull(),
  createdAt: text('created_at').notNull(),
});

/** ME-06: one row per AI call attempt, success or not. */
export const aiCalls = sqliteTable('ai_calls', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  task: text('task').notNull(),
  model: text('model').notNull(),
  promptVersion: text('prompt_version').notNull(),
  ruleSetVersion: text('rule_set_version'),
  input: text('input').notNull(),
  output: text('output'),
  ok: integer('ok').notNull(),
  error: text('error'),
  createdAt: text('created_at').notNull(),
});
