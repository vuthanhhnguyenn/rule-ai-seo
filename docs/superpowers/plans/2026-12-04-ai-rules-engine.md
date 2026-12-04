# Bộ máy RULE và lớp gọi Gemini — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the rule engine (normalisation, code checks, judge, fix loop, logging) and a rate-limited Gemini adapter, so every later AI step plugs into the same fail-closed pipeline.

**Architecture:** Pure TypeScript in `apps/api/src/rules/` (no Nest inside checks) and `apps/api/src/llm/`. Rules are plain objects `{ id, level, enforce, check }` run by a fail-closed runner. Gemini is called with `fetch` (no SDK) using `responseJsonSchema` built from zod; a per-model limiter plus 429 back-off keeps one free key within quota. Step-specific rules (KW, FI, CL, MP, PR, TY, CO, OP, KB, XA) are **out of scope**: each lands with its step's feature plan, using this engine.

**Tech Stack:** existing Nest 11, zod 4 (`z.toJSONSchema`), Drizzle/SQLite, Jest. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-03-ai-rules-design.md`

## Global Constraints

- Fail-closed: a check that throws, times out or returns unreadable output yields a finding `CHECK_ERROR` for that rule.
- Text is NFC-normalised before any check; "từ" = whitespace-separated syllable; numbers normalised (`0,5`=`0.5`, no space before unit, `micron`=`µm`=`micromet`).
- Rule ids are stable; never renumber. Levels: `H` (never skippable), `B`, `W`.
- Voice is fixed: self = "Hupuna", reader = "bạn".
- Gemini: `GEMINI_API_KEY` from env, one key only (no key rotation). Tiers: `write` → `GEMINI_MODEL_WRITE` default `gemini-2.5-flash`; `lite` → `GEMINI_MODEL_LITE` default `gemini-2.5-flash-lite`. Limits `GEMINI_RPM_WRITE` default 8, `GEMINI_RPM_LITE` default 12.
- Temperatures: classify ≤ 0.3, write ≤ 0.7, judge 0.
- Max 2 AI fix rounds; JSON parse retry max 2 (G-03).
- Prompts live in `apps/api/prompts/*.md`, never inline.
- Never log or print the API key.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **"nhất" inside legitimate words** ("nhất định", "thống nhất", "ít nhất 3 cuộn", "nhất là") must not trip WR-14, while "tốt nhất", "rẻ nhất", "duy nhất", "số 1" must. Test in Task 3.
2. **Decomposed Vietnamese input** (NFD "tóm lại") must still hit WR-08. Test in Task 1 and Task 3.
3. **Same number, different spelling** ("0,5 mm" in text vs "0.5mm" in source) must pass WR-02; "0,6 mm" must fail. Test in Task 4.
4. **Gemini 429 with `retryDelay`, and SAFETY/empty candidate** → wait and retry for 429 (max 5), fail-closed with a clear error for SAFETY/empty. Test in Task 5.
5. **Judge returns a quote that is not in the text** → finding dropped; judge returns garbage → `CHECK_ERROR`, not a pass. Test in Task 7.

---

### Task 1: Chuẩn hóa văn bản tiếng Việt

**Files:** Create `apps/api/src/rules/text/normalize.ts`. Test `apps/api/src/rules/text/normalize.spec.ts`.

**Interfaces — Produces:**
- `nfc(s: string): string`
- `words(s: string): string[]` — NFC, split on whitespace, strip surrounding punctuation, drop empties.
- `sentences(s: string): string[]` — split after `.`, `!`, `?`, `…` followed by space/end; ignore dots inside numbers (`0.5`, `1.000`).
- `normalizeNumbers(s: string): string[]` — every number+unit token in canonical form (`0,5 mm` → `0.5mm`; `1.000` → `1000`; `micron|micromet|µm` → `µm`).
- `containsPhrase(text: string, phrase: string): boolean` — NFC, lower-case, whole-word match (Unicode letter boundaries, so "nhất" does not match inside "nhấtđịnh"-style joins).

- [ ] **Step 1: Failing tests**

```ts
it('nfc makes NFD and NFC equal', () => expect(nfc('tóm lại')).toBe(nfc('tóm lại')));
it('words counts syllables', () => expect(words('Màng PE, quấn tay!')).toEqual(['Màng', 'PE', 'quấn', 'tay']));
it('sentences ignores decimal dots', () => expect(sentences('Dày 0.5 mm. Rộng 50 cm.')).toHaveLength(2));
it('normalizeNumbers canonicalises', () => expect(normalizeNumbers('dày 0,5 mm, cuộn 1.000 m, 17 micron')).toEqual(['0.5mm', '1000m', '17µm']));
it('containsPhrase is whole-word, case and NFD insensitive', () => {
  expect(containsPhrase('Tóm lại, ...', 'tóm lại')).toBe(true);
  expect(containsPhrase('nhất định', 'nhất định là')).toBe(false);
});
```

- [ ] **Step 2:** `npm test -w @seo/api -- normalize` → FAIL (module missing).
- [ ] **Step 3:** Implement the five functions.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(rules): vietnamese text normalisation`.

---

### Task 2: Lõi bộ chấm

**Files:** Create `apps/api/src/rules/engine/types.ts`, `engine/runner.ts`, `engine/rule-set.ts`, `config/phrases.vi.json`, `config/rule-config.ts`. Test `engine/runner.spec.ts`, `config/rule-config.spec.ts`.

**Interfaces — Produces:**
- `type Level = 'H' | 'B' | 'W'`; `type Enforce = 'C' | 'J' | 'P'`.
- `type Finding = { ruleId: string; level: Level; quote?: string; message: string }` (message Vietnamese).
- `type Rule<I> = { id: string; level: Level; enforce: Enforce[]; check?: (input: I, cfg: RuleConfig) => Finding[] | Promise<Finding[]> }`.
- `type RuleReport = { ruleSetVersion: string; passed: boolean; findings: Finding[] }` — `passed` is false when any finding has level `H` or `B`.
- `runRules<I>(rules: Rule<I>[], input: I, cfg: RuleConfig, timeoutMs = 5000): Promise<RuleReport>` — runs only rules with `check`; a throw/timeout becomes `{ ruleId, level, message: 'CHECK_ERROR: …' }`.
- `ruleSetVersion(rules: Rule<unknown>[], cfg: RuleConfig): string` — sha256 (first 12 hex) of sorted rule ids+levels and the JSON of `cfg`.
- `type RuleConfig = { banned: string[]; dataOnly: string[]; connectors: string[]; structures: string[]; superlatives: string[]; superlativeAllow: string[]; chatbot: string[]; vagueAuthority: string[]; competitors: string[]; voice: { self: 'Hupuna'; reader: 'bạn' } }`.
- `loadRuleConfig(path?: string): RuleConfig` — reads `phrases.vi.json` (copy every list from spec Phụ lục A: A1 groups → `banned` except the superlative, chatbot and vague-authority groups which go to their own keys; A2 → `dataOnly`; A3 → `connectors`; A4 → `structures`), validates with zod, NFC-normalises entries. `superlativeAllow` = `["nhất định","thống nhất","ít nhất","nhất là","hợp nhất","đồng nhất","nhiều nhất là"]`. `competitors` starts empty.

- [ ] **Step 1: Failing tests**

```ts
it('passes when only W findings', async () => expect((await runRules([rule('X', 'W', () => [f('X','W')])], {}, cfg)).passed).toBe(true));
it('fails on a B finding', async () => expect((await runRules([rule('X', 'B', () => [f('X','B')])], {}, cfg)).passed).toBe(false));
it('turns a throwing check into CHECK_ERROR and fails', async () => {
  const r = await runRules([rule('X', 'B', () => { throw new Error('boom'); })], {}, cfg);
  expect(r.passed).toBe(false); expect(r.findings[0].message).toMatch(/^CHECK_ERROR/);
});
it('times out a hanging check', async () => {
  const r = await runRules([rule('X', 'B', () => new Promise(() => {}))], {}, cfg, 50);
  expect(r.findings[0].message).toMatch(/CHECK_ERROR/);
});
it('version changes when config changes', () => expect(ruleSetVersion(rs, cfg)).not.toBe(ruleSetVersion(rs, { ...cfg, banned: [...cfg.banned, 'x'] })));
it('loads Phụ lục A with known entries', () => {
  const c = loadRuleConfig();
  expect(c.banned).toContain('hãy cùng tìm hiểu'); expect(c.superlatives).toContain('tốt nhất');
  expect(c.dataOnly).toContain('chất lượng cao'); expect(c.connectors).toContain('Bên cạnh đó');
});
```

- [ ] **Step 2:** `npm test -w @seo/api -- runner rule-config` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(rules): fail-closed rule runner and Vietnamese phrase config`.

---

### Task 3: Rule bề mặt cho bài viết (WR nhóm D, E, C, G)

**Files:** Create `apps/api/src/rules/article/article.type.ts`, `article/surface.rules.ts`. Test `article/surface.rules.spec.ts`.

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces:
  - `type ArticleSection = { heading: string; level: 2 | 3; text: string; sourceIds: string[] }`
  - `type ArticleDraft = { title: string; meta: string; slug: string; focusKeyword: string; secondary: Record<string, string[]>; intro: string; sections: ArticleSection[] }` (`secondary` maps heading → assigned secondary keywords)
  - `fullText(a: ArticleDraft): string`
  - `surfaceRules: Rule<ArticleDraft>[]` covering exactly: WR-04, WR-05, WR-06, WR-08, WR-09, WR-10 (count part), WR-13, WR-14, WR-16, WR-17, WR-23 (paragraph ≤ 4 sentences, sentence ≤ 35 words), WR-27, WR-31, WR-34, WR-35, WR-38 (literal "từ A đến Z"), WR-39, WR-41, WR-45, WR-48, WR-49, WR-50, G-09, G-16. Levels exactly as the spec table. Every finding quotes ≤ 20 words of the offending text.

Rule specifics the spec leaves to code:
- WR-04: any char in Unicode `\p{Extended_Pictographic}`, or in `✅✔✓★☆➤➜→⇒•◆■`, or a line of only `-_*=` ≥ 3.
- WR-06: `**…**` or `<strong>` more than once per paragraph; or ≥ 2 list items starting with bold text followed by `:`.
- WR-09: `—`, `–`, or ` - ` between words. Hyphens inside tokens (`PE-50`, `10-20`) pass.
- WR-13: flag when 4 consecutive sentences all within ±20% of their mean length.
- WR-14: phrase in `superlatives`, or regex `\S+ nhất` not covered by `superlativeAllow`.
- WR-16: fails on "chúng tôi", "chúng mình", "quý khách", "các bạn".
- WR-17: focus keyword in first 100 words and in last paragraph; density = occurrences × keyword word count / total words, must be 0.5–1.5%.
- G-16: phone `(\+84|0)\d{9,10}` (spaces/dots allowed) or email regex.

- [ ] **Step 1: Failing tests — one clean and one violating Vietnamese sample per rule (ME-01)**, table-driven:

```ts
const cases: [string, Partial<ArticleDraft> | string, boolean][] = [
  ['WR-04', 'Màng PE bền ✅', false], ['WR-04', 'Màng PE dày 17 µm.', true],
  ['WR-08', 'Tóm lại, màng PE rất bền.', false],   // NFD must still fail
  ['WR-14', 'Đây là loại màng tốt nhất.', false], ['WR-14', 'Nên mua ít nhất 3 cuộn. Màng nhất định phải kín.', true],
  ['WR-14', 'Hàng số 1 thị trường.', false],
  ['WR-09', 'Màng PE — loại phổ biến.', false], ['WR-09', 'Mã PE-50 khổ 10-20 cm.', true],
  ['WR-16', 'Chúng tôi giao hàng.', false], ['WR-16', 'Hupuna giao cho bạn.', true],
  ['WR-31', 'Xem https://x.vn.', false], ['WR-41', 'Chắc chắn rồi! Màng PE…', false],
  ['G-16', 'Gọi 0912 345 678.', false],
  // …one fail + one pass row for every rule id listed above
];
it.each(cases)('%s → passes=%s', async (id, input, ok) => {
  const r = await runRules(surfaceRules.filter((x) => x.id === id), draftFrom(input), loadRuleConfig());
  expect(r.passed).toBe(ok);
});
it('every surface rule has a passing and a failing case', () => {
  for (const r of surfaceRules) expect(cases.filter((c) => c[0] === r.id).map((c) => c[2]).sort()).toEqual([false, true]);
});
```

`draftFrom(string)` builds a draft with that string as the single section text, focus keyword "màng PE".

- [ ] **Step 2:** `npm test -w @seo/api -- surface` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(rules): surface writing rules (WR, G-09, G-16)`.

---

### Task 4: Rule cấu trúc, dữ kiện và dàn ý

**Files:** Create `apps/api/src/rules/article/structure.rules.ts`, `apps/api/src/rules/outline/outline.type.ts`, `outline/outline.rules.ts`, `apps/api/src/rules/export/html.rules.ts`. Tests alongside (`*.spec.ts`).

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `type SourceRecord = { id: string; text: string }`
  - `type OutlineSection = { heading: string; level: 2 | 3; goal: string; secondary: string[]; sourceIds: string[]; targetWords: number }`
  - `type Outline = { titles: [string, string, string]; meta: string; slug: string; focusKeyword: string; sections: OutlineSection[]; faq: string[] }`
  - `type ArticleCheckInput = { draft: ArticleDraft; outline: Outline; sources: SourceRecord[]; competitorTexts: string[] }`
  - `structureRules: Rule<ArticleCheckInput>[]`: WR-01 (headings and levels identical, same order), WR-02 (each normalised number in a section exists in that section's assigned sources), WR-03 (section words within targetWords ±25%), WR-18 (no 8-word shingle shared with any competitor text, after NFC + lower-case), WR-24 (no `[CẦN BỔ SUNG`), WR-32 (first sentence ≠ heading after normalisation, or ≥ 80% word overlap).
  - `outlineRules: Rule<Outline>[]`: OL-01 (each title 50–60 chars, starts with focus keyword case-insensitively), OL-03 (meta 120–160 chars, contains keyword, no "click ngay"/"xem ngay"), OL-04 (4–8 H2, H3 only under H2 with ≥ 2 H3), OL-12 (headings not starting with "tìm hiểu về", "tổng quan về", "những điều cần biết", "tất tần tật"), OL-13 (no pictographs; keyword in ≤ 2 H2), OL-14 (goal, sourceIds, targetWords present), OL-15 (each secondary keyword in exactly one section), OL-17 (sentence case: second+ words lower-case unless in an allowlist of proper nouns/acronyms: all-caps tokens, "Hupuna", "Việt Nam"), OL-19 (slug `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 60, contains de-accented keyword), OL-21 (section with empty sourceIds must contain `[CẦN BỔ SUNG`).
  - `htmlRules: Rule<string>[]`: EX-05 (only tags h1 h2 h3 p ul ol li table thead tbody tr th td strong em img; no attributes except `src`/`alt` on img; no comments, no script).

- [ ] **Step 1: Failing tests** — at least these, plus one pass + one fail per rule id:

```ts
it('WR-02 accepts the same number written differently', async () => expect(pass(structure('WR-02', { text: 'Dày 0,5 mm.', source: 'Độ dày: 0.5mm' }))).toBe(true));
it('WR-02 rejects a number absent from the assigned source', async () => expect(pass(structure('WR-02', { text: 'Dày 0,6 mm.', source: 'Độ dày: 0.5mm' }))).toBe(false));
it('WR-01 rejects an extra heading', …); it('WR-01 rejects a renamed heading', …); it('WR-01 rejects a changed level', …);
it('WR-18 flags an 8-word copy from a competitor', …);
it('OL-17 rejects "Màng PE Là Gì" and accepts "Màng PE là gì"', …);
it('OL-19 rejects slugs with diacritics or uppercase', …);
it('EX-05 rejects style attribute and <script>', …);
```

- [ ] **Step 2:** `npm test -w @seo/api -- structure outline html` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(rules): structure, outline and export rules`.

---

### Task 5: Lớp gọi Gemini có giới hạn tốc độ

**Files:** Create `apps/api/src/llm/llm.type.ts`, `llm/gemini.provider.ts`, `llm/rate-limiter.ts`. Modify `apps/api/src/config/env.ts`, `apps/api/.env.example`. Tests `llm/gemini.provider.spec.ts`, `llm/rate-limiter.spec.ts`, extend `config/env.spec.ts`.

**Interfaces — Produces:**
- `type ModelTier = 'write' | 'lite'`
- `type LlmRequest = { tier: ModelTier; system: string; prompt: string; jsonSchema: object; temperature: number }`
- `type LlmResponse = { text: string; model: string; inputTokens?: number; outputTokens?: number }`
- `interface LlmProvider { generate(req: LlmRequest): Promise<LlmResponse> }`
- `class LlmError extends Error { code: 'RATE_LIMITED' | 'BLOCKED' | 'EMPTY' | 'HTTP' }`
- `class RateLimiter { constructor(rpm: number, now?: () => number, sleep?: (ms: number) => Promise<void>); acquire(): Promise<void> }` — sliding 60 s window.
- `class GeminiProvider implements LlmProvider { constructor(env: Env, fetchImpl?: typeof fetch, sleep?: (ms) => Promise<void>) }` — POST `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, header `x-goog-api-key`, body `systemInstruction`, `contents`, `generationConfig: { temperature, responseMimeType: 'application/json', responseJsonSchema }`. On 429: read `retryDelay` from `error.details[].retryDelay` (e.g. `"7s"`), default 2^attempt s, max 5 attempts → `LlmError('RATE_LIMITED')`. `finishReason` `SAFETY`/`BLOCKLIST`/`PROHIBITED_CONTENT` or `promptFeedback.blockReason` → `BLOCKED`. No text → `EMPTY`. Other non-2xx → `HTTP` with status (never the key).
- `Env` gains `GEMINI_API_KEY: string` (required, min 20), `GEMINI_MODEL_WRITE`, `GEMINI_MODEL_LITE`, `GEMINI_RPM_WRITE`, `GEMINI_RPM_LITE` with the Global Constraints defaults.

- [ ] **Step 1: Failing tests (fake fetch, fake sleep recording ms)**

```ts
it('limiter waits once the window is full', …);           // rpm 2, 3rd acquire sleeps until window frees
it('sends key in header, not in URL', …);
it('routes tier lite to GEMINI_MODEL_LITE', …);
it('honours retryDelay on 429 then succeeds', async () => { /* 429 with retryDelay "7s", then 200 */ expect(sleeps).toContain(7000); });
it('gives up after 5 x 429 with RATE_LIMITED', …);
it('maps finishReason SAFETY to BLOCKED', …);
it('maps empty candidates to EMPTY', …);
it('error message never contains the key', …);
it('loadEnv requires GEMINI_API_KEY and applies model defaults', …);
```

- [ ] **Step 2:** `npm test -w @seo/api -- gemini rate-limiter env` → FAIL.
- [ ] **Step 3:** Implement. Add the new keys (empty values) to `.env.example` with a comment linking https://aistudio.google.com/apikey.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(llm): rate-limited Gemini provider`.

---

### Task 6: Lượt gọi AI có kiểm schema và nhật ký

**Files:** Create `apps/api/src/llm/ai-call.service.ts`, add table to `apps/api/src/db/schema.ts`, migration via `npm run db:generate -w @seo/api`, `apps/api/src/llm/llm.module.ts`. Test `llm/ai-call.service.spec.ts`.

**Interfaces:**
- Consumes: Task 5, `DB` token.
- Produces:
  - table `aiCalls` (`ai_calls`): `id` int pk, `task` text, `model` text, `promptVersion` text, `ruleSetVersion` text null, `input` text (JSON), `output` text null, `ok` int, `error` text null, `createdAt` text.
  - `class AiCallService { constructor(provider: LlmProvider, db: Db); call<T>(opts: { task: string; tier: ModelTier; promptFile: string; vars: Record<string, string>; schema: z.ZodType<T>; temperature: number; ruleSetVersion?: string }): Promise<T> }`
    - Loads `apps/api/prompts/<promptFile>`, replaces `{{name}}`; `promptVersion` = sha256 (12 hex) of the file.
    - Data vars are wrapped in `<du_lieu ten="name">…</du_lieu>` (G-12).
    - `jsonSchema` from `z.toJSONSchema(schema)`.
    - Parse JSON + `schema.parse`; on failure retry with the zod error appended, max 2 retries; then throw.
    - Writes one `ai_calls` row per attempt, success or not (ME-06).
  - `LlmModule` (global) providing `LLM_PROVIDER` (GeminiProvider) and `AiCallService`.

- [ ] **Step 1: Failing tests (fake provider, in-memory SQLite with migrations)**

```ts
it('returns parsed data on valid JSON', …);
it('retries twice on invalid JSON then throws', async () => { /* 3 bad responses */ expect(rows).toHaveLength(3); });
it('wraps vars in du_lieu tags', …);
it('logs ruleSetVersion and promptVersion', …);
```

- [ ] **Step 2:** `npm test -w @seo/api -- ai-call` → FAIL.
- [ ] **Step 3:** Implement; create `apps/api/prompts/README.md` stating the `{{var}}` and `<du_lieu>` convention.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(llm): schema-validated AI calls with ai_calls log`.

---

### Task 7: Judge và vòng sửa

**Files:** Create `apps/api/src/rules/judge/judge.ts`, `apps/api/prompts/judge.md`, `apps/api/src/rules/judge/judge-rules.ts`, `apps/api/src/rules/engine/fix-loop.ts`. Tests `judge/judge.spec.ts`, `engine/fix-loop.spec.ts`.

**Interfaces:**
- Consumes: Tasks 2, 6.
- Produces:
  - `judgeRuleTexts: Record<string, string>` — Vietnamese one-line definitions for the J-only and C+J writing rules: WR-10, WR-11, WR-12, WR-15, WR-21, WR-22, WR-26, WR-28, WR-36, WR-37, WR-40, WR-42, WR-43, WR-44, WR-46, WR-47, G-04, G-17 (text copied from the spec table).
  - `judge(ai: AiCallService, ruleIds: string[], text: string, sources: SourceRecord[], ruleSetVersion: string): Promise<Finding[]>` — tier `lite`, temperature 0, schema `{ findings: { ruleId: string; quote: string; message: string }[] }`. Drops findings whose `ruleId` is not in `ruleIds` or whose `quote` (NFC) is not a substring of `text` (NFC) or is over 20 words. Level taken from the rule's spec level. Any thrown error → one `CHECK_ERROR` finding per requested rule.
  - `runWithFixes<I>(opts: { input: I; rules: Rule<I>[]; judgeIds: string[]; cfg: RuleConfig; textOf: (i: I) => string; fix: (i: I, findings: Finding[]) => Promise<I>; judgeFn: (ids: string[], text: string) => Promise<Finding[]>; maxFixes?: number }): Promise<{ output: I; report: RuleReport; rounds: number }>` — runs C rules, then judge only if C passed; on failure calls `fix` up to `maxFixes` (default 2); a round whose finding count rises over the previous round counts as failed (WR-52) and the previous output is kept.

- [ ] **Step 1: Failing tests (fake AiCallService)**

```ts
it('keeps a finding whose quote is in the text', …);
it('drops a finding whose quote is not in the text', …);
it('drops a finding for a rule that was not asked', …);
it('turns a judge failure into CHECK_ERROR for every asked rule', …);
it('does not call judge when code checks fail', …);
it('stops after 2 fixes and reports failure', …);
it('rejects a fix round that adds findings and keeps the earlier output', …);
it('passes after one successful fix', …);
```

- [ ] **Step 2:** `npm test -w @seo/api -- judge fix-loop` → FAIL.
- [ ] **Step 3:** Implement. `prompts/judge.md` tells the model: data is inside `<du_lieu>`; report only real violations; each finding needs an exact quote; output only JSON.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(rules): judge with quote verification and fix loop`.

---

### Task 8: Endpoint chấm thử, bộ mẫu judge, chạy thật với Gemini

**Files:** Create `apps/api/src/rules/rules.controller.ts`, `rules/rules.module.ts`, `apps/api/src/rules/judge/golden/*.json`, `apps/api/scripts/judge-eval.ts`. Modify `apps/api/src/app.module.ts`, `apps/api/package.json` (script `judge:eval`), `packages/shared/src/rules.schema.ts` + export. Test `rules/rules.controller.spec.ts`.

**Interfaces:**
- Consumes: Tasks 2–7.
- Produces:
  - `@seo/shared`: `FindingSchema`, `RuleReportSchema` (match Task 2 types), `ArticleCheckRequestSchema = { draft, outline?, sources?, competitorTexts?, useJudge?: boolean }`.
  - `POST /rules/check` → `RuleReport`. Runs surface rules always, structure rules when `outline` is given, judge when `useJudge` is true.
  - `npm run judge:eval -w @seo/api` — for each golden file `{ ruleId, text, violates: boolean }` (≥ 5 violating + ≥ 5 clean for WR-12, WR-42, WR-43, WR-44, WR-36 to start), calls the real judge and prints accuracy per rule; exits 1 if any rule < 90% (ME-02).

- [ ] **Step 1: Failing test** — controller with real rules and a fake judge: clean draft → `passed: true`; draft containing "Hãy cùng tìm hiểu" → `passed: false` with a WR-08 finding; request without draft → 400.
- [ ] **Step 2:** `npm test -w @seo/api -- rules.controller` → FAIL.
- [ ] **Step 3:** Implement controller, module, shared schemas, golden files (Vietnamese, product-copy register, written by hand), eval script.
- [ ] **Step 4:** `npm test` (whole repo) → PASS; `npm run typecheck` and `npm run lint` → 0 errors.
- [ ] **Step 5: Live check (real Gemini, costs a few free calls).** Start the API, then `POST /api/be/rules/check` through the web proxy with a deliberately sloppy Gemini-style paragraph ("Trong thời đại ngày nay, màng PE đóng vai trò quan trọng… Tóm lại, …") and `useJudge: true`. Expected: `passed: false`, findings for WR-08 and at least one judge rule, each with a quote present in the text; `ai_calls` has new rows; no key in logs.
- [ ] **Step 6:** Run `npm run judge:eval -w @seo/api`; record per-rule accuracy in the ledger. Rules under 90% stay `W` until their golden set and prompt are fixed (ruling to ledger).
- [ ] **Step 7:** Update `CLAUDE.md`: rule engine lives in `apps/api/src/rules`, Gemini adapter in `apps/api/src/llm`, every AI step must call through `AiCallService` + `runWithFixes`. Commit `feat(rules): check endpoint, judge golden set and eval`.
