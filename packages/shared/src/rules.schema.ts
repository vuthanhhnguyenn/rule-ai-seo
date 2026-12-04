import { z } from "zod";

export const LevelSchema = z.enum(["H", "B", "W"]);

export const FindingSchema = z.object({
  ruleId: z.string(),
  level: LevelSchema,
  quote: z.string().optional(),
  message: z.string(),
});
export type FindingDto = z.infer<typeof FindingSchema>;

export const RuleReportSchema = z.object({
  ruleSetVersion: z.string(),
  passed: z.boolean(),
  findings: z.array(FindingSchema),
});
export type RuleReportDto = z.infer<typeof RuleReportSchema>;

const SectionSchema = z.object({
  heading: z.string(),
  level: z.union([z.literal(2), z.literal(3)]),
  text: z.string(),
  sourceIds: z.array(z.string()).default([]),
});

export const ArticleDraftSchema = z.object({
  title: z.string().default(""),
  meta: z.string().default(""),
  slug: z.string().default(""),
  focusKeyword: z.string().min(1),
  secondary: z.record(z.string(), z.array(z.string())).default({}),
  intro: z.string().default(""),
  sections: z.array(SectionSchema).min(1),
});

const OutlineSectionSchema = z.object({
  heading: z.string(),
  level: z.union([z.literal(2), z.literal(3)]),
  goal: z.string(),
  secondary: z.array(z.string()),
  sourceIds: z.array(z.string()),
  targetWords: z.number().int().positive(),
});

export const OutlineSchema = z.object({
  titles: z.tuple([z.string(), z.string(), z.string()]),
  meta: z.string(),
  slug: z.string(),
  focusKeyword: z.string(),
  sections: z.array(OutlineSectionSchema),
  faq: z.array(z.string()),
});

export const ArticleCheckRequestSchema = z.object({
  draft: ArticleDraftSchema,
  outline: OutlineSchema.optional(),
  sources: z.array(z.object({ id: z.string(), text: z.string() })).default([]),
  competitorTexts: z.array(z.string()).default([]),
  useJudge: z.boolean().default(false),
});
export type ArticleCheckRequest = z.infer<typeof ArticleCheckRequestSchema>;
