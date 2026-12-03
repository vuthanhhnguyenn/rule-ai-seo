# Thiết kế: Base dự án Tool SEO nội bộ

Ngày: 2026-12-03 · Trạng thái: chờ duyệt

## 1. Mục đích

Dựng bộ khung chạy được end-to-end cho tool SEO nội bộ (xem `CLAUDE.md`, `context.txt`) **trước khi** làm bất kỳ bước nào trong 13 bước. Khung phải chứng minh được toàn bộ chuỗi: trình duyệt → Next.js trên Vercel → Cloudflare Tunnel → Nest.js trên máy dev → SQLite + job nền BullMQ/Redis → trả kết quả về UI.

Sau khi có base, feature đầu tiên sẽ là giai đoạn C (viết bài từ một từ khóa), làm trong spec riêng.

## 2. Mục tiêu / Không làm / Phản mục tiêu

**Mục tiêu**
- Repo monorepo, một lệnh cài, một lệnh chạy dev cho cả FE và BE.
- Đăng nhập FE bằng danh sách user cố định trong env; BE biết email người gọi.
- BE chỉ nhận request từ server Next.js (service token Cloudflare + API key).
- Có DB SQLite với migration, có hàng đợi BullMQ với một job mẫu, FE theo dõi được tiến độ job bằng polling.
- Schema request/response viết một lần bằng zod trong `packages/shared`, dùng ở cả hai phía.

**Không làm trong base**
- Bất kỳ logic nghiệp vụ nào của 13 bước (SERP, crawl, LLM, clustering, onpage…).
- Adapter LLM, client SERP, thư mục prompts có nội dung. Chỉ làm khi feature cần.
- Trang đăng ký, quản lý user, phân quyền.
- UI component library (shadcn…) — để feature đầu tiên quyết.
- CI/CD ngoài auto-deploy mặc định của Vercel.

**Phản mục tiêu (làm thế này là hỏng dù chạy được)**
- Trình duyệt gọi thẳng domain tunnel, hoặc lộ API key / service token ra client bundle.
- Request nào giữ kết nối qua Vercel quá vài giây (Hobby cắt ~60s).
- Base phình to với abstraction "cho sau này" mà chưa feature nào dùng.

## 3. Ràng buộc

- Máy dev là server + DB: Windows 11, Node 24, npm 11, Docker có sẵn. `cloudflared` chưa cài.
- FE: Vercel Hobby. BE: chạy local, chỉ dùng được khi máy bật.
- Một người dùng chính (intern), vài người xem demo.
- Secret chỉ trong `.env` (không commit), có `.env.example`.
- Ngôn ngữ UI: tiếng Việt.

## 4. Các hướng đã cân nhắc

| Hướng | Mô tả | Đánh đổi |
|---|---|---|
| **A. Monorepo npm workspaces (đã chọn)** | `apps/web`, `apps/api`, `packages/shared` | Type dùng chung trực tiếp, không công cụ thêm. Phải cấu hình Vercel build `shared` cùng `web`. |
| B. Hai repo + client sinh từ OpenAPI | FE/BE tách hẳn | Mỗi lần đổi API phải sinh lại client; hai repo, hai CI cho dự án một người. |
| C. A + Turborepo/Nx | Cache build, task song song | Thừa với 2 app + 1 package, thêm thứ phải học. |

Người dùng chọn **A**. Lý do: dự án một người, cần đổi API nhanh mà không lệch type giữa FE và BE.

**Database:** SQLite (người dùng chốt: dữ liệu nằm trên máy dev). Cân nhắc Postgres trong Docker — bỏ vì không cần nhiều kết nối đồng thời và SQLite sao lưu chỉ bằng copy file.

**ORM:** Drizzle + `better-sqlite3` (đề xuất của Claude, người dùng đồng ý cùng hướng A). Cân nhắc Prisma (JSON trên SQLite chỉ là string, engine nặng) và TypeORM (type lỏng, migration hay lỗi). Lý do chọn: nhiều dữ liệu dạng JSON (SERP, dàn ý, lý do AI), schema bằng TS.

## 5. Kiến trúc đã chốt

```
Trình duyệt
   │  cookie phiên (httpOnly)
   ▼
Next.js trên Vercel (apps/web)
   │  Route Handler proxy /api/be/[...path]  (server-side)
   │  thêm header: CF-Access-Client-Id, CF-Access-Client-Secret,
   │               x-api-key, x-user-email
   ▼
Cloudflare Quick Tunnel (https://<ngẫu nhiên>.trycloudflare.com — đổi mỗi lần khởi động)
   ▼
Nest.js trên máy dev (apps/api, port 4000)
   ├─ SQLite file (apps/api/data/app.db) qua Drizzle
   └─ BullMQ ── Redis (Docker, port 6379)
```

### 5.1 Đăng nhập (người dùng đã duyệt)
- User khai báo trong env của web: `AUTH_USERS` = danh sách `email:scrypt-hash`. Có script `npm run hash-password` trong `apps/web` để tạo hash.
- Trang `/login` → Route Handler kiểm tra mật khẩu (Node `crypto.scrypt`, không thêm thư viện) → set cookie phiên httpOnly, Secure, SameSite=Lax, ký HMAC bằng `AUTH_SECRET`, hết hạn 7 ngày.
- `middleware.ts` chặn mọi trang trừ `/login`; chưa có phiên thì chuyển về `/login`. Có nút đăng xuất.
- Proxy gửi `x-user-email` từ phiên xuống BE. BE tin header này vì chỉ server Next.js gọi được BE.

**Thay đổi (người dùng quyết khi đang build):** đăng nhập được viết sẵn nhưng **chưa bật**; khi có nhiều người dùng mới tích hợp.
- Công tắc `AUTH_ENABLED` trong env của web, mặc định tắt. Chỉ giá trị `true` mới bật.
- Khi tắt: không chặn trang nào, không cần `AUTH_SECRET`/`AUTH_USERS`; proxy gửi `x-user-email` = `DEFAULT_USER_EMAIL` (mặc định `local@seo-tool`) để quy ước "ai sửa" vẫn chạy. Header trang chủ không hiện nút đăng xuất.
- Khi bật: đúng như các gạch đầu dòng ở trên.
- Rủi ro: khi tắt mà web đã deploy công khai, ai biết URL Vercel đều gọi được BE qua proxy. Trước khi deploy phải chọn: bật đăng nhập, hoặc bật Vercel Deployment Protection, hoặc chấp nhận rủi ro.
- Tiêu chí xong base số 1 đổi thành: mở trang chủ (không cần đăng nhập) chạy được demo; bật `AUTH_ENABLED=true` thì luồng đăng nhập hoạt động.

### 5.2 Bảo vệ BE (người dùng đã duyệt)
- Người dùng chưa có tên miền trên Cloudflare → dùng **Quick Tunnel** (`cloudflared tunnel --url http://localhost:4000`). Quick Tunnel không gắn được Cloudflare Access, nên phase này **chỉ có lớp API key**. Khi có tên miền: chuyển sang named tunnel + bật Access service token (header `CF-Access-Client-*` đã có sẵn trong proxy, để trống thì không gửi).
- API key: tối thiểu 32 byte ngẫu nhiên, chỉ nằm ở `apps/api/.env` và env server của Vercel.
- Nest global guard kiểm tra `x-api-key` == `API_KEY` (so sánh constant-time). Thiếu/sai → 401. Endpoint `GET /health` cũng yêu cầu key (không có endpoint công khai).
- Guard đọc `x-user-email` gắn vào request (decorator `@CurrentUser()`), bắt buộc với route ghi dữ liệu.
- CORS: tắt hoàn toàn trên BE (trình duyệt không bao giờ gọi trực tiếp). *Quyết định của Claude. CLAUDE.md ghi "CORS chỉ mở cho domain FE" và "named tunnel" — base sẽ cập nhật hai dòng đó trong CLAUDE.md cho khớp.*

### 5.3 Job nền và tiến độ (người dùng đã duyệt)
- Mọi việc lâu là job BullMQ. API tạo job trả ngay `{ jobId }`.
- `GET /jobs/:id` trả `{ id, name, state, progress, result?, error? }` (schema trong `shared`).
- FE polling mỗi 2 giây khi job chưa xong. Không SSE/WebSocket qua Vercel.
- Base có **một job mẫu** `demo` (chạy ~10 giây, cập nhật progress 0→100, ghi một dòng vào bảng `demo_runs`) chỉ để chứng minh chuỗi; feature đầu tiên sẽ xoá nó.

### 5.4 Deploy (người dùng đã duyệt)
- FE deploy bằng **Vercel CLI** (`vercel link` trong `apps/web`, `vercel --prod`), không nối GitHub.
- Vì URL tunnel đổi mỗi lần khởi động: script `npm run tunnel` ở gốc chạy `cloudflared`, đọc URL `trycloudflare.com` từ output, rồi `vercel env rm/add BE_URL production` + `vercel --prod` để redeploy. Một lệnh là xong.
- `docs/setup.md`: cài `cloudflared` (winget), cài/đăng nhập Vercel CLI, tạo env trên Vercel, thứ tự khởi động máy khi demo.

### 5.5 Quy ước sửa kết quả AI (người dùng đã duyệt, áp dụng cho mọi feature sau)
Base chỉ ghi quy ước vào `CLAUDE.md` và đặt helper type trong `shared`; chưa có bảng nghiệp vụ nào.
- **Mọi** kết quả AI đều sửa được: từ khóa đã lọc, cụm/head keyword, keyword map, thứ tự ưu tiên, dàn ý, bài viết.
- Mỗi kết quả lưu: bản AI gốc (+ lý do của AI), bản người sửa (null nếu chưa sửa), `editedBy` (email), `editedAt`. Giá trị hiệu lực = bản sửa nếu có, không thì bản AI.
- UI: mục đã sửa có nhãn "đã sửa" và nút "quay về bản AI".
- **Chạy lại một bước khi đã có chỉnh sửa của người dùng: hỏi xác nhận trước khi ghi đè**, nói rõ bao nhiêu mục đã sửa sẽ bị mất. Không tự động gộp.
- `shared` có type generic `Editable<T> = { ai: T; aiReason?: string; edited: T | null; editedBy: string | null; editedAt: string | null }` và helper `effective(e)`.
- Trình soạn thảo bài viết (rich text đủ heading/bảng/ảnh/link, xuất HTML) chọn trong spec giai đoạn C, không thuộc base.

### 5.6 Cấu trúc repo
```
/
├─ package.json            workspaces, script dev/build/test/lint/typecheck
├─ tsconfig.base.json
├─ docker-compose.yml      redis:7 (volume persistent)
├─ .env.example            (gốc: chỉ ghi chú, mỗi app có .env.example riêng)
├─ CLAUDE.md, context.txt
├─ docs/
│   ├─ superpowers/specs/
│   └─ setup.md            cài cloudflared + Vercel CLI, env, thứ tự khởi động khi demo
├─ scripts/tunnel.mjs      chạy quick tunnel + cập nhật BE_URL trên Vercel + redeploy
├─ packages/shared/        zod schema + type; build bằng tsc ra dist (CJS + d.ts)
├─ apps/api/               Nest.js
│   ├─ src/config/         validate env bằng zod khi khởi động, thiếu là crash
│   ├─ src/auth/           ApiKeyGuard, @CurrentUser
│   ├─ src/db/             Drizzle schema, module, migrations (drizzle-kit)
│   ├─ src/jobs/           BullMQ module, JobsController (GET /jobs/:id), demo processor
│   └─ src/health/         GET /health (kiểm tra DB + Redis)
└─ apps/web/               Next.js App Router + Tailwind (mặc định create-next-app)
    ├─ src/app/login/
    ├─ src/app/api/auth/   login/logout
    ├─ src/app/api/be/[...path]/   proxy
    ├─ src/lib/session.ts, src/lib/be-client.ts
    └─ src/app/page.tsx    trang chủ: trạng thái BE + nút chạy job demo + thanh tiến độ
```

### 5.7 Env
- `apps/api/.env`: `PORT=4000`, `API_KEY`, `DATABASE_PATH=./data/app.db`, `REDIS_URL=redis://localhost:6379`.
- `apps/web/.env.local` (và Vercel env): `BE_URL` (local: `http://localhost:4000`; Vercel: URL trycloudflare do script cập nhật), `BE_API_KEY`, `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` (để trống phase này), `AUTH_SECRET`, `AUTH_USERS`.
- Không biến nào có tiền tố `NEXT_PUBLIC_`.

### 5.8 Dev & kiểm tra
- `docker compose up -d` → `npm run dev` (chạy song song api + web; shared ở chế độ watch).
- `npm run typecheck`, `npm run lint`, `npm test` ở gốc chạy cho mọi workspace.
- Test tối thiểu: ApiKeyGuard (thiếu/sai/đúng key), ký/verify cookie phiên, verify mật khẩu scrypt, schema `JobStatus` parse, helper `effective()` của `Editable`.
- Tiêu chí xong base:
  1. Local: đăng nhập → trang chủ báo BE "OK" → bấm chạy demo → thanh tiến độ chạy tới 100% → hiện kết quả; dòng mới trong `demo_runs`.
  2. Gọi BE không có `x-api-key` → 401.
  3. `npm run tunnel` → Vercel tự redeploy với URL mới → lặp lại bước 1 trên domain Vercel.
  4. typecheck/lint/test xanh.

## 6. Để lại cho người build quyết
- Tên package (`@seo/shared`…), cấu hình ESLint/Prettier cụ thể, test runner (giữ mặc định Nest là Jest; web dùng Vitest nếu cần test).
- Cách chạy song song (`npm run dev --workspaces` hay `concurrently` — được thêm devDependency nhỏ).
- Chi tiết UI trang login/trang chủ (đơn giản, tiếng Việt).
- Git: thư mục chưa là repo; `git init` ở đầu kế hoạch, `.gitignore` loại `.env*` (trừ `.example`), `apps/api/data/`, `node_modules`, `.next`, `dist`.
