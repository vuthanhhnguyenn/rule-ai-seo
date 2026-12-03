import { NextResponse } from "next/server";
import { isAuthEnabled } from "@/lib/auth-config";
import { verifyPassword } from "@/lib/password";
import { SESSION_COOKIE, SESSION_TTL_SECONDS, signSession } from "@/lib/session";
import { parseUsers } from "@/lib/users";

export async function POST(request: Request) {
  if (!isAuthEnabled(process.env)) {
    return NextResponse.json({ code: "AUTH_DISABLED", message: "Đăng nhập chưa được bật" }, { status: 404 });
  }

  const body = (await request.json().catch(() => null)) as { email?: unknown; password?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const stored = parseUsers(process.env.AUTH_USERS).get(email);

  if (!stored || !(await verifyPassword(password, stored))) {
    return NextResponse.json(
      { code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng" },
      { status: 401 },
    );
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, await signSession(email, process.env.AUTH_SECRET ?? ""), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
  });
  return response;
}
