import { z } from "zod";

export const HealthResponseSchema = z.object({
  status: z.literal("ok"),
  db: z.boolean(),
  redis: z.boolean(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
