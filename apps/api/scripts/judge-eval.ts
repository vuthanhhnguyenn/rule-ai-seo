// ME-02: measure the judge on hand-written golden samples. Real AI calls.
// Usage: npm run judge:eval -w @seo/api   (exits 1 if any rule is under 90%)
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadEnv } from '../src/config/env';
import * as schema from '../src/db/schema';
import { AiCallService } from '../src/llm/ai-call.service';
import { OpenAiCompatProvider } from '../src/llm/openai-compat.provider';
import { ProviderChain } from '../src/llm/provider-chain';
import { providersFromEnv } from '../src/llm/providers.config';
import { judge } from '../src/rules/judge/judge';

if (existsSync('.env')) process.loadEnvFile();
const GOLDEN = resolve(__dirname, '../src/rules/judge/golden');
type Golden = { ruleId: string; samples: { violates: boolean; text: string }[] };

async function main() {
  const db = drizzle(new Database(':memory:'), { schema });
  migrate(db, { migrationsFolder: resolve(__dirname, '../drizzle') });
  const ai = new AiCallService(new ProviderChain(providersFromEnv(loadEnv(process.env)).map((c) => new OpenAiCompatProvider(c))), db);
  let failed = false;
  for (const file of readdirSync(GOLDEN).filter((f) => f.endsWith('.json'))) {
    const g = JSON.parse(readFileSync(join(GOLDEN, file), 'utf8')) as Golden;
    let right = 0;
    const errors: string[] = [];
    for (const s of g.samples) {
      const findings = await judge(ai, [g.ruleId], s.text, [], 'eval');
      if (findings.some((f) => f.message.startsWith('CHECK_ERROR'))) errors.push(findings[0].message);
      const flagged = findings.some((f) => f.ruleId === g.ruleId && !f.message.startsWith('CHECK_ERROR'));
      if (flagged === s.violates) right++;
    }
    const acc = right / g.samples.length;
    if (acc < 0.9) failed = true;
    console.log(`${g.ruleId}: ${right}/${g.samples.length} (${Math.round(acc * 100)}%)${errors.length ? ` · lỗi gọi AI: ${errors.length}` : ''}`);
  }
  process.exit(failed ? 1 : 0);
}
void main();
