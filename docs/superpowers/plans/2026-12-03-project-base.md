# Base dự án Tool SEO — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng monorepo chạy được end-to-end: đăng nhập trên Next.js → proxy server-side → Nest.js local (qua Quick Tunnel) → SQLite + job BullMQ mẫu → UI theo dõi tiến độ.

**Architecture:** npm workspaces gồm `apps/web` (Next.js App Router, deploy Vercel CLI), `apps/api` (Nest.js, chạy local port 4000), `packages/shared` (zod schema dùng chung, build tsc ra CJS). Trình duyệt chỉ gọi Next.js; Route Handler `/api/be/[...path]` gắn `x-api-key` + `x-user-email` rồi gọi BE. Job lâu chạy BullMQ, FE polling 2 giây.

**Tech Stack:** Node 24, npm 11 workspaces, TypeScript strict, zod 4, Nest.js 11, `@nestjs/bullmq` + `bullmq`, Redis 7 (Docker), Drizzle ORM + `better-sqlite3` + `drizzle-kit`, Next.js (bản mới nhất của create-next-app) + Tailwind, Jest (api), Vitest (shared, web), `concurrently`, `cloudflared`, Vercel CLI.

**Spec:** `docs/superpowers/specs/2026-12-03-project-base-design.md`

## Global Constraints

- Mọi package TypeScript `strict: true`.
- Tên package: root `seo-tool` (private), `@seo/shared`, `@seo/api`, `@seo/web`.
- Không biến env nào có tiền tố `NEXT_PUBLIC_`. API key/secret không bao giờ vào client bundle.
- Trình duyệt không gọi BE trực tiếp. BE tắt CORS.
- Mọi route BE (kể cả `/health`) yêu cầu `x-api-key` đúng, so sánh constant-time; sai/thiếu → 401.
- Không request nào qua Vercel giữ kết nối lâu; job lâu → BullMQ + polling 2000 ms.
- Secret chỉ trong `.env` / `.env.local` (gitignored); mỗi app có `.env.example`.
- Không thêm dependency ngoài danh sách Tech Stack mà không hỏi người dùng.
- UI copy tiếng Việt.
- Commit message dạng `feat:` / `chore:` / `docs:` / `test:`, kết thúc bằng dòng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **BE tắt / URL tunnel cũ** → proxy trả `502 { code: "BE_UNREACHABLE" }`, trang chủ hiện "Không kết nối được BE" thay vì crash. Test ở Task 7.
2. **Redis chưa chạy** → `GET /health` vẫn trả 200 với `redis: false` (không treo, timeout ping 1000 ms). Test ở Task 4.
3. **Cookie phiên hết hạn hoặc bị sửa** → `verifySession` trả `null`, middleware chuyển `/login`. Test ở Task 6.
4. **Env thiếu/sai định dạng** (thiếu `API_KEY`, `AUTH_USERS` sai format) → app crash khi khởi động với thông báo nêu tên biến. Test ở Task 3 (api) và Task 6 (web `parseUsers`).
5. **Job không tồn tại / job lỗi** → `GET /jobs/:id` trả 404 cho id lạ; job failed trả `state: "failed"` kèm `error`. Test ở Task 5.

---

### Task 1: Khung repo gốc + Redis

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore`, `.editorconfig`, `docker-compose.yml`, `README.md`

**Interfaces:**
- Produces: script gốc `dev`, `build`, `test`, `lint`, `typecheck` chạy `--workspaces --if-present`; `tsconfig.base.json` cho các package `extends`.

- [ ] **Step 1:** `git init` trong `e:\tool`, branch `main`.
- [ ] **Step 2:** Tạo `package.json` gốc: `"private": true`, `"workspaces": ["packages/*", "apps/*"]`, `"engines": { "node": ">=24" }`, devDependency `concurrently`. Script:
  - `build:shared`: `npm run build -w @seo/shared`
  - `dev`: `npm run build:shared && concurrently -n shared,api,web "npm run dev -w @seo/shared" "npm run dev -w @seo/api" "npm run dev -w @seo/web"`
  - `build`/`test`/`lint`/`typecheck`: `npm run build:shared && npm run <x> --workspaces --if-present`
  - `tunnel`: `node scripts/tunnel.mjs` (file tạo ở Task 8)
- [ ] **Step 3:** `tsconfig.base.json`: `strict`, `target ES2022`, `skipLibCheck`, `esModuleInterop`, `forceConsistentCasingInFileNames`.
- [ ] **Step 4:** `.gitignore`: `node_modules`, `dist`, `.next`, `.vercel`, `.env`, `.env.*` + `!.env.example`, `apps/api/data/`, `coverage`.
- [ ] **Step 5:** `docker-compose.yml`: service `redis`, image `redis:7-alpine`, port `6379:6379`, volume `redis-data:/data`, command `redis-server --appendonly yes`, `restart: unless-stopped`.
- [ ] **Step 6:** Verify: `docker compose up -d && docker compose exec redis redis-cli ping` → `PONG`.
- [ ] **Step 7:** `README.md` ngắn: yêu cầu (Node 24, Docker), `npm install`, `docker compose up -d`, `npm run dev`, link `docs/setup.md`.
- [ ] **Step 8:** Commit `chore: init monorepo and redis compose` (gồm cả `CLAUDE.md`, `context.txt`, `docs/`).

---

### Task 2: `packages/shared` — schema dùng chung + Editable

**Files:**
- Create: `packages/shared/package.json`, `tsconfig.json`, `src/index.ts`, `src/health.schema.ts`, `src/jobs.schema.ts`, `src/editable.ts`
- Test: `packages/shared/src/jobs.schema.test.ts`, `src/editable.test.ts`

**Interfaces:**
- Produces (export từ `@seo/shared`):
  - `HealthResponseSchema` = `z.object({ status: z.literal("ok"), db: z.boolean(), redis: z.boolean() })`; `type HealthResponse`
  - `JobStateSchema` = `z.enum(["waiting","active","completed","failed","delayed","unknown"])`
  - `JobStatusSchema` = `z.object({ id: z.string(), name: z.string(), state: JobStateSchema, progress: z.number().min(0).max(100), result: z.unknown().optional(), error: z.string().optional() })`; `type JobStatus`
  - `CreateJobResponseSchema` = `z.object({ jobId: z.string() })`; `type CreateJobResponse`
  - `ErrorResponseSchema` = `z.object({ code: z.string(), message: z.string() })`
  - `type Editable<T> = { ai: T; aiReason?: string; edited: T | null; editedBy: string | null; editedAt: string | null }`
  - `effective<T>(e: Editable<T>): T`, `isEdited<T>(e: Editable<T>): boolean`

- [ ] **Step 1:** `package.json`: name `@seo/shared`, `main: dist/index.js`, `types: dist/index.d.ts`, dependency `zod@^4`, devDependency `vitest`, `typescript`. Script: `build: tsc -p tsconfig.json`, `dev: tsc -p tsconfig.json --watch --preserveWatchOutput`, `test: vitest run`, `typecheck: tsc --noEmit`. tsconfig: `extends ../../tsconfig.base.json`, `module commonjs`, `declaration true`, `outDir dist`, `rootDir src`, exclude `**/*.test.ts`.
- [ ] **Step 2: Write failing tests**

```ts
// jobs.schema.test.ts
it("parses a valid job status", () => {
  expect(JobStatusSchema.parse({ id: "a", name: "demo", state: "active", progress: 40 }).progress).toBe(40);
});
it("rejects progress > 100", () => {
  expect(() => JobStatusSchema.parse({ id: "a", name: "demo", state: "active", progress: 101 })).toThrow();
});
// editable.test.ts
const base = { ai: "AI", edited: null, editedBy: null, editedAt: null };
it("effective returns ai when not edited", () => expect(effective(base)).toBe("AI"));
it("effective returns edited when edited", () =>
  expect(effective({ ...base, edited: "Me", editedBy: "a@x.vn", editedAt: "2026-12-03T00:00:00Z" })).toBe("Me"));
it("isEdited is false for edited=null", () => expect(isEdited(base)).toBe(false));
```

- [ ] **Step 3:** `npm install` ở gốc, `npm test -w @seo/shared` → FAIL (module chưa có).
- [ ] **Step 4:** Implement các schema và helper ở Interfaces; `src/index.ts` re-export tất cả.
- [ ] **Step 5:** `npm test -w @seo/shared` → PASS; `npm run build -w @seo/shared` tạo `dist/index.d.ts`.
- [ ] **Step 6:** Commit `feat(shared): add shared zod schemas and Editable helper`.

---

### Task 3: `apps/api` — Nest bootstrap, env, API key guard

**Files:**
- Create (qua `npx @nestjs/cli new api --package-manager npm --skip-git` trong `apps/`, rồi dọn `app.controller/service` mẫu): `apps/api/src/main.ts`, `src/app.module.ts`, `src/config/env.ts`, `src/auth/api-key.guard.ts`, `src/auth/current-user.decorator.ts`, `apps/api/.env.example`
- Test: `apps/api/src/config/env.spec.ts`, `src/auth/api-key.guard.spec.ts`

**Interfaces:**
- Consumes: `@seo/shared` (dependency `"@seo/shared": "*"`).
- Produces:
  - `loadEnv(source: Record<string, string | undefined>): Env` — `Env = { PORT: number; API_KEY: string; DATABASE_PATH: string; REDIS_URL: string }`. Defaults: `PORT=4000`, `DATABASE_PATH=./data/app.db`, `REDIS_URL=redis://localhost:6379`. `API_KEY` bắt buộc, `min(32)`. Lỗi → throw `Error` có message chứa tên biến.
  - Provider token `ENV` (const string) cung cấp `Env` trong `AppModule` (global).
  - `ApiKeyGuard` đăng ký `APP_GUARD`; đúng key → gán `req.userEmail = header x-user-email ?? null`.
  - `@CurrentUser()` param decorator trả `string`; nếu `req.userEmail` null → `UnauthorizedException`.

- [ ] **Step 1:** Scaffold Nest, đổi name thành `@seo/api`, xoá `.git`/`README` sinh ra, tsconfig `extends ../../tsconfig.base.json` (giữ `module commonjs`, `emitDecoratorMetadata`, `experimentalDecorators`, bật `strict`). Thêm script `typecheck: tsc --noEmit`, `dev: nest start --watch`. Dependency `zod@^4`, `@seo/shared`.
- [ ] **Step 2: Write failing tests**

```ts
// env.spec.ts
const key = "k".repeat(32);
it("applies defaults", () => expect(loadEnv({ API_KEY: key })).toEqual({ PORT: 4000, API_KEY: key, DATABASE_PATH: "./data/app.db", REDIS_URL: "redis://localhost:6379" }));
it("throws naming API_KEY when missing", () => expect(() => loadEnv({})).toThrow(/API_KEY/));
it("throws when API_KEY shorter than 32", () => expect(() => loadEnv({ API_KEY: "short" })).toThrow(/API_KEY/));
// api-key.guard.spec.ts — dựng ExecutionContext giả với headers
it("rejects missing key", () => expect(() => guard.canActivate(ctx({}))).toThrow(UnauthorizedException));
it("rejects wrong key of same length", () => expect(() => guard.canActivate(ctx({ "x-api-key": "x".repeat(32) }))).toThrow(UnauthorizedException));
it("rejects wrong key of different length without throwing RangeError", () => expect(() => guard.canActivate(ctx({ "x-api-key": "x" }))).toThrow(UnauthorizedException));
it("accepts correct key and attaches user email", () => {
  const req = { headers: { "x-api-key": key, "x-user-email": "a@hupuna.vn" } };
  expect(guard.canActivate(ctxFromReq(req))).toBe(true);
  expect(req.userEmail).toBe("a@hupuna.vn");
});
```

- [ ] **Step 3:** `npm test -w @seo/api` → FAIL.
- [ ] **Step 4:** Implement `loadEnv` (zod `z.coerce.number()` cho PORT), guard (`crypto.timingSafeEqual` trên hai `Buffer`, kiểm tra độ dài trước), decorator. `main.ts`: `loadEnv(process.env)` trước khi tạo app (đọc `.env` bằng `process.loadEnvFile()` của Node nếu file tồn tại), không gọi `enableCors`, listen `env.PORT`.
- [ ] **Step 5:** `npm test -w @seo/api` → PASS. Tạo `apps/api/.env` từ `.env.example` (sinh key bằng `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`); `npm run start -w @seo/api` khởi động không lỗi; xoá `API_KEY` khỏi `.env` → crash với message chứa `API_KEY` (rồi khôi phục).
- [ ] **Step 6:** Commit `feat(api): bootstrap nest with env validation and api key guard`.

---

### Task 4: `apps/api` — SQLite/Drizzle + health

**Files:**
- Create: `apps/api/src/db/schema.ts`, `src/db/db.module.ts`, `apps/api/drizzle.config.ts`, `apps/api/drizzle/` (migration sinh ra), `src/health/health.controller.ts`, `src/health/health.service.ts`, `src/health/health.module.ts`
- Test: `apps/api/src/health/health.service.spec.ts`

**Interfaces:**
- Consumes: `ENV` (Task 3), `HealthResponse` (Task 2).
- Produces:
  - Provider token `DB` → `BetterSQLite3Database<typeof schema>`; `DbModule` global. Khi khởi tạo: tạo thư mục chứa `DATABASE_PATH` nếu chưa có, bật `PRAGMA journal_mode = WAL`, chạy `migrate(db, { migrationsFolder: "drizzle" })`.
  - Bảng `demoRuns` (`demo_runs`): `id` integer PK autoincrement, `jobId` text not null, `startedBy` text not null, `createdAt` text not null (ISO).
  - Provider token `REDIS` → `ioredis` instance (dùng `ioredis` do `bullmq` kéo theo) tạo từ `REDIS_URL` với `maxRetriesPerRequest: null`, `lazyConnect: true`; dùng chung cho health và BullMQ (Task 5).
  - `HealthService.check(): Promise<HealthResponse>`; `GET /health`.

- [ ] **Step 1:** Thêm dependency `drizzle-orm`, `better-sqlite3`, `@types/better-sqlite3` (dev), `drizzle-kit` (dev), `bullmq` (để có `ioredis`). Script `db:generate: drizzle-kit generate`.
- [ ] **Step 2: Write failing tests** (mock `DB` và `REDIS`)

```ts
it("reports db and redis true when both respond", async () => {
  expect(await svc(okDb, { ping: async () => "PONG" }).check()).toEqual({ status: "ok", db: true, redis: true });
});
it("reports redis false when ping rejects", async () => {
  expect((await svc(okDb, { ping: async () => { throw new Error("ECONNREFUSED"); } }).check()).redis).toBe(false);
});
it("reports redis false within ~1s when ping hangs", async () => {
  const t = Date.now();
  const r = await svc(okDb, { ping: () => new Promise(() => {}) }).check();
  expect(r.redis).toBe(false);
  expect(Date.now() - t).toBeLessThan(1500);
});
it("reports db false when select 1 throws", async () => {
  expect((await svc(badDb, { ping: async () => "PONG" }).check()).db).toBe(false);
});
```

- [ ] **Step 3:** `npm test -w @seo/api` → FAIL.
- [ ] **Step 4:** Implement schema, `DbModule`, `REDIS` provider, `HealthService` (db: chạy `select 1` qua `db.run(sql\`select 1\`)`; redis: `Promise.race` ping với timeout 1000 ms), controller.
- [ ] **Step 5:** `npm run db:generate -w @seo/api` sinh migration trong `apps/api/drizzle/`.
- [ ] **Step 6:** `npm test -w @seo/api` → PASS. Chạy api, `curl -H "x-api-key: $KEY" localhost:4000/health` → `{"status":"ok","db":true,"redis":true}`; không header → 401; `docker compose stop redis` → `redis:false` trong < 2s; `docker compose start redis`. File `apps/api/data/app.db` tồn tại.
- [ ] **Step 7:** Commit `feat(api): add sqlite via drizzle and health endpoint`.

---

### Task 5: `apps/api` — BullMQ, job demo, GET /jobs/:id

**Files:**
- Create: `apps/api/src/jobs/jobs.module.ts`, `src/jobs/jobs.controller.ts`, `src/jobs/jobs.service.ts`, `src/jobs/demo.processor.ts`, `src/jobs/queues.ts`
- Test: `apps/api/src/jobs/jobs.service.spec.ts`

**Interfaces:**
- Consumes: `REDIS`, `DB`, `demoRuns`, `@CurrentUser()`, `JobStatus`, `CreateJobResponse`.
- Produces:
  - `QUEUE_NAMES = ["demo"] as const` trong `queues.ts` — feature sau thêm queue vào đây.
  - `POST /jobs/demo` (cần `@CurrentUser()`) → `CreateJobResponse`; jobId = `crypto.randomUUID()`, data `{ startedBy }`.
  - `JobsService.getStatus(id: string): Promise<JobStatus | null>` — tìm id lần lượt trong các queue của `QUEUE_NAMES`; map `job.getState()` vào `JobStateSchema` (giá trị ngoài enum → `"unknown"`), `progress` số (không phải số → 0), `result = job.returnvalue`, `error = job.failedReason`.
  - `GET /jobs/:id` → `JobStatus`, null → `NotFoundException` (404).
  - `DemoProcessor`: 10 bước × 1000 ms, `job.updateProgress(i*10)`, cuối cùng insert `demoRuns` và trả `{ runId, finishedAt }`.
  - Job options mặc định: `removeOnComplete: { age: 86400 }`, `removeOnFail: { age: 604800 }`.

- [ ] **Step 1:** Thêm dependency `@nestjs/bullmq`. `BullModule.forRootAsync` dùng connection từ `REDIS`; `registerQueue` cho mỗi tên trong `QUEUE_NAMES`.
- [ ] **Step 2: Write failing tests** (queue giả có `getJob`)

```ts
it("returns null for unknown id", async () => expect(await svc({ demo: queue(undefined) }).getStatus("nope")).toBeNull());
it("maps an active job", async () => {
  const s = await svc({ demo: queue(fakeJob({ state: "active", progress: 40 })) }).getStatus("j1");
  expect(s).toMatchObject({ id: "j1", name: "demo", state: "active", progress: 40 });
});
it("maps a failed job with error", async () => {
  const s = await svc({ demo: queue(fakeJob({ state: "failed", progress: 30, failedReason: "boom" })) }).getStatus("j1");
  expect(s).toMatchObject({ state: "failed", error: "boom" });
});
it("maps unexpected state to unknown and non-number progress to 0", async () => {
  const s = await svc({ demo: queue(fakeJob({ state: "waiting-children", progress: { a: 1 } })) }).getStatus("j1");
  expect(s).toMatchObject({ state: "unknown", progress: 0 });
});
```

- [ ] **Step 3:** `npm test -w @seo/api` → FAIL.
- [ ] **Step 4:** Implement service, controller, processor.
- [ ] **Step 5:** `npm test -w @seo/api` → PASS. Thử tay: `POST /jobs/demo` với key + `x-user-email` → `{jobId}`; poll `GET /jobs/<id>` thấy progress tăng tới 100, `state: completed`, `result.runId`; `POST /jobs/demo` thiếu `x-user-email` → 401; `GET /jobs/abc` → 404; `sqlite3`/drizzle-kit studio thấy dòng trong `demo_runs`.
- [ ] **Step 6:** Commit `feat(api): add bullmq jobs module with demo job`.

---

### Task 6: `apps/web` — đăng nhập

**Files:**
- Create (qua `npx create-next-app@latest web --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --no-git` trong `apps/`): `apps/web/src/lib/session.ts`, `src/lib/password.ts`, `src/lib/users.ts`, `src/app/login/page.tsx`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/middleware.ts` (**hoặc `src/proxy.ts` nếu bản Next cài về ≥ 16 — dùng đúng tên file mà bản đó yêu cầu**), `apps/web/scripts/hash-password.mjs`, `apps/web/.env.example`, `apps/web/vitest.config.ts`
- Test: `apps/web/src/lib/session.test.ts`, `src/lib/password.test.ts`, `src/lib/users.test.ts`

**Interfaces:**
- Produces:
  - `SESSION_COOKIE = "seo_session"`, `SESSION_TTL_SECONDS = 604800`.
  - `signSession(email: string, secret: string, now?: number): Promise<string>` và `verifySession(token: string | undefined, secret: string, now?: number): Promise<{ email: string } | null>` — chỉ dùng Web Crypto (`crypto.subtle`, HMAC-SHA256) để chạy được trong middleware. Format token: `base64url(JSON {email, exp}) + "." + base64url(hmac)`.
  - `hashPassword(pw: string): Promise<string>` → `"<saltHex>:<hashHex>"` (salt 16 byte, `crypto.scrypt` keylen 64); `verifyPassword(pw: string, stored: string): Promise<boolean>` (timingSafeEqual).
  - `parseUsers(raw: string | undefined): Map<string, string>` — `AUTH_USERS` dạng `email:saltHex:hashHex` cách nhau dấu phẩy; email lowercase; rỗng/sai format → throw `Error` chứa `AUTH_USERS`.
  - `getSession(): Promise<{ email: string } | null>` (đọc cookie trong server component/route handler) — dùng ở Task 7.

- [ ] **Step 1:** Scaffold, đổi name `@seo/web`, devDependency `vitest`, script `test: vitest run`, `typecheck: tsc --noEmit`, `hash-password: node scripts/hash-password.mjs`. Thêm `"@seo/shared": "*"`, `prebuild: cd ../../packages/shared && npm run build`.
- [ ] **Step 2: Write failing tests**

```ts
// session.test.ts
const S = "s".repeat(32);
it("round-trips", async () => expect(await verifySession(await signSession("a@x.vn", S, 0), S, 1000)).toEqual({ email: "a@x.vn" }));
it("rejects expired", async () => expect(await verifySession(await signSession("a@x.vn", S, 0), S, (SESSION_TTL_SECONDS + 1) * 1000)).toBeNull());
it("rejects tampered payload", async () => {
  const [, sig] = (await signSession("a@x.vn", S, 0)).split(".");
  const forged = Buffer.from(JSON.stringify({ email: "evil@x.vn", exp: 9e12 })).toString("base64url");
  expect(await verifySession(`${forged}.${sig}`, S, 0)).toBeNull();
});
it("rejects wrong secret, garbage and undefined", async () => {
  const t = await signSession("a@x.vn", S, 0);
  expect(await verifySession(t, "o".repeat(32), 0)).toBeNull();
  expect(await verifySession("garbage", S, 0)).toBeNull();
  expect(await verifySession(undefined, S, 0)).toBeNull();
});
// password.test.ts
it("verifies correct and rejects wrong", async () => {
  const h = await hashPassword("matkhau");
  expect(await verifyPassword("matkhau", h)).toBe(true);
  expect(await verifyPassword("sai", h)).toBe(false);
  expect(await verifyPassword("matkhau", "hong")).toBe(false);
});
// users.test.ts
it("parses and lowercases", () => expect(parseUsers("A@X.vn:aa:bb,b@x.vn:cc:dd").get("a@x.vn")).toBe("aa:bb"));
it("throws naming AUTH_USERS when empty or malformed", () => {
  expect(() => parseUsers(undefined)).toThrow(/AUTH_USERS/);
  expect(() => parseUsers("a@x.vn:onlyone")).toThrow(/AUTH_USERS/);
});
```

- [ ] **Step 3:** `npm test -w @seo/web` → FAIL.
- [ ] **Step 4:** Implement lib. `login/route.ts` (runtime `nodejs`): body `{email, password}`, sai → 401 `{code:"INVALID_CREDENTIALS", message:"Email hoặc mật khẩu không đúng"}`, đúng → set cookie httpOnly, `secure` khi production, `sameSite: "lax"`, `maxAge: SESSION_TTL_SECONDS`. `logout/route.ts`: xoá cookie, redirect `/login`. Middleware: matcher loại trừ `/login`, `/api/auth/*`, `_next/*`, file tĩnh; không có phiên hợp lệ → page redirect `/login`, `/api/*` trả 401 JSON. Trang `/login`: form email + mật khẩu, hiện lỗi tiếng Việt. `hash-password.mjs`: nhận mật khẩu từ argv, in `saltHex:hashHex` (cùng thuật toán với `hashPassword`).
- [ ] **Step 5:** `npm test -w @seo/web` → PASS. `.env.local` từ `.env.example` với một user thật; `npm run dev -w @seo/web`: vào `/` → bị chuyển `/login`; sai mật khẩu → báo lỗi; đúng → vào `/`; đăng xuất → về `/login`.
- [ ] **Step 6:** Commit `feat(web): add env-based login with signed session cookie`.

---

**Amendment (user, during build): login is built but off by default.**
- Add `src/lib/auth-config.ts`: `isAuthEnabled(env: Record<string,string|undefined>): boolean` (true only for `AUTH_ENABLED === "true"`), `DEFAULT_USER_EMAIL = "local@seo-tool"`, and `currentUserEmail(session: {email:string}|null, env): string | null` (disabled → `env.DEFAULT_USER_EMAIL || DEFAULT_USER_EMAIL`; enabled → `session?.email ?? null`). Test all three branches plus `AUTH_ENABLED` values `undefined`, `"1"`, `"true"`.
- Middleware/proxy file returns immediately when auth is disabled. `.env.example` sets `AUTH_ENABLED=false`.
- Task 7: route handler uses `currentUserEmail`; null → 401. Home page shows the logout button only when auth is enabled.
- Task 8: stop and ask before deploying with auth disabled.

---

### Task 7: `apps/web` — proxy tới BE + trang chủ demo

**Files:**
- Create: `apps/web/src/app/api/be/[...path]/route.ts`, `src/lib/be-proxy.ts`, `src/app/page.tsx` (thay trang mặc định), `src/app/_components/health-card.tsx`, `src/app/_components/demo-job.tsx`
- Test: `apps/web/src/lib/be-proxy.test.ts`

**Interfaces:**
- Consumes: `getSession` (Task 6), `HealthResponseSchema`, `JobStatusSchema`, `CreateJobResponseSchema` (Task 2), BE endpoints Task 4–5.
- Produces:
  - `forwardToBe(input: { method: string; path: string[]; search: string; body?: ArrayBuffer; contentType?: string | null; userEmail: string }, env: { BE_URL: string; BE_API_KEY: string; CF_ACCESS_CLIENT_ID?: string; CF_ACCESS_CLIENT_SECRET?: string }, fetchImpl?: typeof fetch): Promise<Response>`
    - Gọi `${BE_URL}/${path.join("/")}${search}` với header `x-api-key`, `x-user-email`, `content-type` (nếu có), thêm `CF-Access-Client-Id/Secret` chỉ khi cả hai có giá trị. Không chuyển cookie/authorization của trình duyệt.
    - Timeout 15000 ms (AbortSignal). Lỗi mạng/timeout → `502 { code: "BE_UNREACHABLE", message: "Không kết nối được BE" }`.
    - Trả nguyên status + body + content-type của BE.
  - Route handler export `GET`, `POST`, `PUT`, `PATCH`, `DELETE`; runtime `nodejs`; không có phiên → 401.
  - Client components gọi `/api/be/health`, `POST /api/be/jobs/demo`, `GET /api/be/jobs/<id>` mỗi 2000 ms tới khi `completed`/`failed`, dừng polling khi unmount.

- [ ] **Step 1: Write failing tests** (fetch giả ghi lại request)

```ts
const env = { BE_URL: "http://be", BE_API_KEY: "k" };
it("forwards path, query and auth headers, never browser cookies", async () => {
  const f = spyFetch(new Response("{}", { status: 200 }));
  await forwardToBe({ method: "GET", path: ["jobs", "1"], search: "?a=1", userEmail: "a@x.vn" }, env, f);
  expect(f.url).toBe("http://be/jobs/1?a=1");
  expect(f.headers.get("x-api-key")).toBe("k");
  expect(f.headers.get("x-user-email")).toBe("a@x.vn");
  expect(f.headers.get("cookie")).toBeNull();
  expect(f.headers.get("cf-access-client-id")).toBeNull();
});
it("adds CF Access headers only when both are set", async () => { /* set cả hai → có header */ });
it("passes through BE status and body", async () => {
  const r = await forwardToBe(req, env, spyFetch(new Response('{"code":"X"}', { status: 404 })));
  expect(r.status).toBe(404);
});
it("returns 502 BE_UNREACHABLE when fetch rejects", async () => {
  const r = await forwardToBe(req, env, async () => { throw new TypeError("fetch failed"); });
  expect(r.status).toBe(502);
  expect(await r.json()).toMatchObject({ code: "BE_UNREACHABLE" });
});
```

- [ ] **Step 2:** `npm test -w @seo/web` → FAIL.
- [ ] **Step 3:** Implement `forwardToBe`, route handler, trang chủ: header hiện email đang đăng nhập + nút Đăng xuất; `HealthCard` hiện "BE: OK / DB / Redis" hoặc "Không kết nối được BE" + nút Thử lại; `DemoJob` nút "Chạy job demo", thanh tiến độ %, khi xong hiện `runId`, khi lỗi hiện `error`. Validate response bằng schema shared.
- [ ] **Step 4:** `npm test -w @seo/web` → PASS.
- [ ] **Step 5:** Thử tay local (redis + api + web chạy): đăng nhập → HealthCard OK → chạy demo → tiến độ lên 100% → hiện runId. Tắt api → HealthCard báo "Không kết nối được BE", trang không crash. DevTools → Network: không request nào tới `localhost:4000` từ trình duyệt; tìm `BE_API_KEY` trong `.next/static` → không thấy.
- [ ] **Step 6:** Commit `feat(web): add server-side BE proxy and demo home page`.

---

### Task 8: Tunnel script, tài liệu setup, cập nhật CLAUDE.md, deploy

**Files:**
- Create: `scripts/tunnel.mjs`, `docs/setup.md`, `.env.example` (gốc: chỉ trỏ tới hai file của app)
- Modify: `CLAUDE.md` (mục Stack: dòng "named tunnel" và "CORS chỉ mở cho domain FE"; thêm mục "Quy ước sửa kết quả AI")

**Interfaces:**
- Consumes: Vercel project đã `vercel link` **ở thư mục gốc repo**, Root Directory = `apps/web` (cài trong Vercel dashboard).
- Produces: `npm run tunnel` — giữ `cloudflared` chạy và tự cập nhật `BE_URL` production.

- [ ] **Step 1:** `scripts/tunnel.mjs` (Node, không dependency):
  1. `spawn("cloudflared", ["tunnel", "--url", "http://localhost:4000"])`, pipe stdout/stderr ra console.
  2. Bắt URL đầu tiên khớp `/https:\/\/[a-z0-9-]+\.trycloudflare\.com/` từ stderr; quá 30 s không thấy → in lỗi, kill, exit 1.
  3. Lần lượt: `vercel env rm BE_URL production --yes` (bỏ qua lỗi nếu chưa có), `vercel env add BE_URL production` với URL ghi vào stdin, `vercel --prod --yes`. Dùng `shell: true` để chạy được `vercel.cmd` trên Windows. Lỗi bước nào → in rõ bước đó, giữ tunnel chạy.
  4. In "Xong: <URL production>". Ctrl+C → kill cloudflared.
- [ ] **Step 2:** `docs/setup.md` (tiếng Việt): cài `cloudflared` (`winget install --id Cloudflare.cloudflared`), `npm i -g vercel`, `vercel login`, `vercel link` ở gốc, đặt Root Directory `apps/web` trong dashboard, thêm env Production `BE_API_KEY`, `AUTH_SECRET`, `AUTH_USERS` (`vercel env add`), cách sinh key/hash. Thứ tự demo: Docker Desktop → `docker compose up -d` → `npm run start -w @seo/api` (hoặc `npm run dev`) → `npm run tunnel`. Mục "Khi có tên miền": named tunnel + Cloudflare Access service token + điền `CF_ACCESS_CLIENT_ID/SECRET`.
- [ ] **Step 3:** Sửa `CLAUDE.md`: Stack ghi Quick Tunnel tạm thời (named tunnel khi có domain), "Trình duyệt không gọi BE; Next.js proxy server-side; BE tắt CORS, bảo vệ bằng API key"; thêm mục quy ước sửa kết quả AI đúng như spec §5.5 (lưu bản AI + bản sửa + editedBy/editedAt, nhãn "đã sửa", nút quay về bản AI, chạy lại → hỏi trước khi ghi đè, dùng `Editable<T>` từ `@seo/shared`).
- [ ] **Step 4:** **Dừng, báo người dùng** cài `cloudflared`, `vercel login` và `vercel link` (cần tài khoản của họ, tương tác). Sau khi họ xong: `npm run tunnel`.
- [ ] **Step 5:** Verify: script in URL production; mở URL đó → đăng nhập → HealthCard OK → chạy demo tới 100%. `curl https://<tunnel>/health` không header → 401.
- [ ] **Step 6:** Commit `docs: add setup guide, tunnel script and update CLAUDE.md`.

---

### Task 9: Kiểm tra toàn bộ

- [ ] **Step 1:** `npm run typecheck` → 0 lỗi; `npm run lint` → 0 lỗi; `npm test` → tất cả PASS; `npm run build` → build cả api và web thành công.
- [ ] **Step 2:** Đối chiếu 4 tiêu chí xong ở spec §5.8 và 5 mục Review Focus; ghi kết quả (kèm output lệnh) vào báo cáo cho người dùng.
- [ ] **Step 3:** Commit nếu có sửa vặt: `chore: fix lint/type issues`.
