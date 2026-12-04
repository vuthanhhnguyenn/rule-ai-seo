import { BadRequestException, Body, Controller, Post } from '@nestjs/common';
import { ArticleCheckRequestSchema } from '@seo/shared';
import { fullText } from './article/article.type';
import {
  type ArticleCheckInput,
  structureRules,
} from './article/structure.rules';
import { surfaceRules } from './article/surface.rules';
import { loadRuleConfig } from './config/rule-config';
import { runRules } from './engine/runner';
import type { Finding, RuleReport } from './engine/types';
import { JUDGE_RULES } from './judge/judge';
import { JudgeService } from './judge/judge.service';

const cfg = loadRuleConfig();
const blocks = (f: Finding) => f.level === 'H' || f.level === 'B';

/** Try the rule set on a draft without running any generation step. */
@Controller('rules')
export class RulesController {
  constructor(private readonly judges: JudgeService) {}

  @Post('check')
  async check(@Body() body: unknown): Promise<RuleReport> {
    const parsed = ArticleCheckRequestSchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException(
        parsed.error.issues
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; '),
      );
    const req = parsed.data;

    const surface = await runRules(surfaceRules, req.draft, cfg);
    const findings = [...surface.findings];
    if (req.outline) {
      const input: ArticleCheckInput = {
        draft: req.draft,
        outline: req.outline,
        sources: req.sources,
        competitorTexts: req.competitorTexts,
      };
      findings.push(...(await runRules(structureRules, input, cfg)).findings);
    }
    if (req.useJudge && !findings.some(blocks)) {
      findings.push(
        ...(await this.judges.judge(
          Object.keys(JUDGE_RULES).filter((id) => id.startsWith('WR')),
          fullText(req.draft),
          req.sources,
          surface.ruleSetVersion,
        )),
      );
    }
    return {
      ruleSetVersion: surface.ruleSetVersion,
      passed: !findings.some(blocks),
      findings,
    };
  }
}
