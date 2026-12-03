// Browser side: talks only to this app's /api/be proxy and validates what comes back.
import { ErrorResponseSchema } from "@seo/shared";

export async function callBe<T>(schema: { parse(data: unknown): T }, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/be/${path}`, { cache: "no-store", ...init });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = ErrorResponseSchema.safeParse(data);
    throw new Error(error.success ? error.data.message : `BE trả về lỗi ${response.status}`);
  }
  return schema.parse(data);
}

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : "Lỗi không xác định");
