import type { RuleConfig } from '../config/rule-config';
import { ruleSetVersion } from './rule-set';
import { runRules } from './runner';
import type { Finding, Rule, RuleReport } from './types';

export type FixLoopOptions<I> = {
  input: I;
  rules: Rule<I>[];
  judgeIds: string[];
  cfg: RuleConfig;
  textOf: (i: I) => string;
  fix: (i: I, findings: Finding[]) => Promise<I>;
  judgeFn: (ids: string[], text: string) => Promise<Finding[]>;
  maxFixes?: number;
};

const blocks = (f: Finding) => f.level === 'H' || f.level === 'B';

/** Code checks first, judge only when they pass; up to maxFixes AI fix rounds; a round that adds findings is discarded (WR-52). */
export async function runWithFixes<I>(
  o: FixLoopOptions<I>,
): Promise<{ output: I; report: RuleReport; rounds: number }> {
  const maxFixes = o.maxFixes ?? 2;
  const version = ruleSetVersion(o.rules as Rule<unknown>[], o.cfg);

  const evaluate = async (input: I): Promise<RuleReport> => {
    const code = await runRules(o.rules, input, o.cfg);
    if (!code.passed || o.judgeIds.length === 0) return code;
    const judged = await o.judgeFn(o.judgeIds, o.textOf(input));
    const findings = [...code.findings, ...judged];
    return {
      ruleSetVersion: version,
      passed: !findings.some(blocks),
      findings,
    };
  };

  let output = o.input;
  let report = await evaluate(output);
  let rounds = 0;
  while (!report.passed && rounds < maxFixes) {
    rounds++;
    const candidate = await o.fix(output, report.findings.filter(blocks));
    const next = await evaluate(candidate);
    if (
      next.findings.filter(blocks).length >
      report.findings.filter(blocks).length
    )
      continue;
    output = candidate;
    report = next;
  }
  return { output, report, rounds };
}
