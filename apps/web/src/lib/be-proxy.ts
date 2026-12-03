// Server-only: attaches the BE secrets. Never import from a client component.
export type BeEnv = {
  BE_URL: string;
  BE_API_KEY: string;
  CF_ACCESS_CLIENT_ID?: string;
  CF_ACCESS_CLIENT_SECRET?: string;
};

export type BeRequest = {
  method: string;
  path: string[];
  search: string;
  body?: ArrayBuffer;
  contentType?: string | null;
  userEmail: string;
};

const TIMEOUT_MS = 15000;

const unreachable = () => Response.json({ code: "BE_UNREACHABLE", message: "Không kết nối được BE" }, { status: 502 });

// A dead or restarted tunnel answers with a Cloudflare HTML page, not with our BE.
const isGatewayError = (response: Response) =>
  (response.status >= 520 || [502, 503, 504].includes(response.status)) &&
  !response.headers.get("content-type")?.includes("application/json");

export async function forwardToBe(input: BeRequest, env: BeEnv, fetchImpl: typeof fetch = fetch): Promise<Response> {
  if (input.path.some((segment) => segment === "." || segment === "..")) {
    return Response.json({ code: "BAD_PATH", message: "Đường dẫn không hợp lệ" }, { status: 400 });
  }

  const headers = new Headers({ "x-api-key": env.BE_API_KEY, "x-user-email": input.userEmail });
  if (input.contentType) headers.set("content-type", input.contentType);
  if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
    headers.set("CF-Access-Client-Id", env.CF_ACCESS_CLIENT_ID);
    headers.set("CF-Access-Client-Secret", env.CF_ACCESS_CLIENT_SECRET);
  }

  try {
    const url = `${env.BE_URL.replace(/\/+$/, "")}/${input.path.map(encodeURIComponent).join("/")}${input.search}`;
    const response = await fetchImpl(url, {
      method: input.method,
      headers,
      body: input.body,
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (isGatewayError(response)) return unreachable();

    const contentType = response.headers.get("content-type");
    const body = [204, 304].includes(response.status) ? null : await response.arrayBuffer();
    return new Response(body, {
      status: response.status,
      headers: contentType ? { "content-type": contentType } : undefined,
    });
  } catch {
    return unreachable();
  }
}
