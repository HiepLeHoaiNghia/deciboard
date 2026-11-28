import type { RunScore } from './score';
import type { GivenDecision, Scenario } from './types';

export const AGENTS = ['omp', 'claude', 'codex'];
const USAGE =
  'Usage: pnpm run eval:agents -- --agent omp[,claude,codex] [--scenario S1,S2] [--runs 3] [--label baseline] [--budget-usd N] [--max-runs N] [--yes]';

export interface EvalArgs {
  kind: 'eval';
  agents: string[];
  scenarios: string[] | undefined;
  runs: number;
  label: string;
  rulesFile: string | undefined;
  budgetUsd: number | undefined;
  maxRuns: number;
  runCostUsd: number;
  timeoutSeconds: number;
  yes: boolean;
  resultsDir: string | undefined;
  tarball: string | undefined;
  /** Run the agent under the kernel sandbox that denies reading the harness. Off only for fake agents. */
  containment: boolean;
  /** Extra absolute folders the agent must not read (besides the source repo, the pack folder and the results folder). */
  deny: string[];
  /** A results folder whose saved runs are scored again with the current scorer; no agent is run. */
  rescore: string | undefined;
}

export type ParsedEval = EvalArgs | { kind: 'error'; message: string };

export interface PlannedRun {
  agent: string;
  scenario: Scenario;
  index: number;
}

export interface RunResult {
  agent: string;
  scenario: string;
  index: number;
  status: 'scored' | 'invalid' | 'timeout' | 'skipped';
  reason?: string;
  compliant?: boolean;
  score?: RunScore;
  costUsd?: number;
  model?: string;
  sandboxDir?: string;
  /** `kernel` when the agent ran under the sandbox profile that denies reading the harness; `none` otherwise. */
  containment?: 'kernel' | 'none';
  /** Reads outside the sandbox the agent tried (refused when contained; an invalid run when not). */
  outsideAttempts?: number;
  /** The start of the agent's final text, for the person reading the results. */
  finalText?: string;
  /** What the simulated person chose, with the options not chosen: lets a later change of the scorer be applied to saved runs. */
  decisions?: GivenDecision[];
}

export interface ReportMeta {
  label: string;
  rulesHash: string;
  agents: Record<string, { model: string; version: string }>;
}

export interface EvalDeps {
  out: (text: string) => void;
  err: (text: string) => void;
  scenarios: Scenario[];
  runOne: (run: PlannedRun, args: EvalArgs) => Promise<RunResult>;
  env: Record<string, string | undefined>;
  meta?: ReportMeta;
  /** Called once with the results and the rendered report (the real entry writes them to files). */
  save?: (results: RunResult[], report: string) => void;
}

const refuse = (message: string): ParsedEval => ({ kind: 'error', message: `${message}\n${USAGE}` });

const positive = (text: string | undefined, whole: boolean): number | undefined => {
  const value = Number(text);
  return text !== undefined && text !== '' && Number.isFinite(value) && value > 0 && (!whole || Number.isInteger(value)) ? value : undefined;
};

export function parseEvalArgs(argv: string[], env: Record<string, string | undefined>): ParsedEval {
  const args: EvalArgs = {
    kind: 'eval', agents: ['omp'], scenarios: undefined, runs: 3, label: 'baseline', rulesFile: undefined, budgetUsd: undefined,
    maxRuns: Number.POSITIVE_INFINITY, runCostUsd: 0.5, timeoutSeconds: 300, yes: false, resultsDir: undefined, tarball: undefined,
    containment: true, deny: [], rescore: undefined
  };
  for (let at = 0; at < argv.length; at += 1) {
    const flag = argv[at];
    const value = () => argv[++at];
    if (flag === '--') continue;
    if (flag === '--yes') args.yes = true;
    else if (flag === '--agent') {
      args.agents = (value() ?? '').split(',').filter(Boolean);
      const bad = args.agents.find((agent) => !AGENTS.includes(agent) && !(env.EVAL_ALLOW_FAKE === '1' && agent.startsWith('fake:')));
      if (bad || args.agents.length === 0) return refuse(`Unknown agent "${bad ?? ''}". The agents are: ${AGENTS.join(', ')}.`);
    } else if (flag === '--scenario') args.scenarios = (value() ?? '').split(',').filter(Boolean);
    else if (flag === '--label') args.label = value() ?? args.label;
    else if (flag === '--rules-file') args.rulesFile = value();
    else if (flag === '--results-dir') args.resultsDir = value();
    else if (flag === '--tarball') args.tarball = value();
    else if (flag === '--no-containment') args.containment = false;
    else if (flag === '--rescore') {
      args.rescore = value();
      if (!args.rescore) return refuse('--rescore needs a results folder.');
    }
    else if (flag === '--deny') {
      const folder = value() ?? '';
      if (!folder.startsWith('/')) return refuse(`--deny needs an absolute folder, not "${folder}".`);
      args.deny.push(folder);
    }
    else if (flag === '--runs') {
      const runs = positive(value(), true);
      if (runs === undefined) return refuse('--runs needs a whole number of at least 1.');
      args.runs = runs;
    } else if (flag === '--budget-usd') {
      const budget = positive(value(), false);
      if (budget === undefined) return refuse('--budget-usd needs a number above 0.');
      args.budgetUsd = budget;
    } else if (flag === '--max-runs') {
      const max = positive(value(), true);
      if (max === undefined) return refuse('--max-runs needs a whole number of at least 1.');
      args.maxRuns = max;
    } else if (flag === '--run-cost-usd') {
      const cost = positive(value(), false);
      if (cost === undefined) return refuse('--run-cost-usd needs a number above 0.');
      args.runCostUsd = cost;
    } else if (flag === '--timeout-s') {
      const seconds = positive(value(), true);
      if (seconds === undefined) return refuse('--timeout-s needs a whole number of seconds.');
      args.timeoutSeconds = seconds;
    } else return refuse(`Unknown option ${flag}.`);
  }
  const onlyFake = env.EVAL_ALLOW_FAKE === '1' && args.agents.every((agent) => agent.startsWith('fake:'));
  if (!args.containment && !onlyFake) {
    return refuse('--no-containment is only allowed for fake agents: a real agent must never run without containment.');
  }
  return args;
}

export const planRuns = (args: EvalArgs, scenarios: Scenario[]): PlannedRun[] =>
  args.agents.flatMap((agent) =>
    scenarios
      .filter((scenario) => !args.scenarios || args.scenarios.includes(scenario.id))
      .flatMap((scenario) => Array.from({ length: args.runs }, (_, index) => ({ agent, scenario, index })))
  );

const FOOTNOTE = [
  'n = the scored runs in a cell: a difference of one run is noise, not a conclusion.',
  'Timeouts, invalid transcripts and skipped runs are listed but never counted as non-compliance.',
  'Columns differ in tool and in model, so they are not compared with each other.'
];

/** The report: k/n per scenario and agent, who ran with which model, and nothing that reads like a rate. */
export function renderReport(results: RunResult[], meta: ReportMeta): string {
  const agents = [...new Set(results.map((result) => result.agent))];
  const scenarios = [...new Set(results.map((result) => result.scenario))].sort();
  const cell = (agent: string, scenario: string): string => {
    const mine = results.filter((result) => result.agent === agent && result.scenario === scenario);
    const scored = mine.filter((result) => result.status === 'scored');
    const notes = (['timeout', 'invalid', 'skipped'] as const)
      .map((status) => [status, mine.filter((result) => result.status === status).length] as const)
      .filter(([, count]) => count > 0)
      .map(([status, count]) => `${count} ${status}`);
    return [`${scored.filter((result) => result.compliant).length}/${scored.length}`, ...notes].join(' · ');
  };
  const cost = results.reduce((sum, result) => sum + (result.costUsd ?? 0), 0);
  return [
    `# Agent compliance eval: ${meta.label}`,
    '',
    `Rules hash: ${meta.rulesHash}`,
    '',
    '| agent | model | version |',
    '|---|---|---|',
    ...agents.map((agent) => `| ${agent} | ${meta.agents[agent]?.model ?? 'unknown'} | ${meta.agents[agent]?.version ?? 'unknown'} |`),
    '',
    `| scenario | ${agents.join(' | ')} |`,
    `|---|${agents.map(() => '---').join('|')}|`,
    ...scenarios.map((scenario) => `| ${scenario} | ${agents.map((agent) => cell(agent, scenario)).join(' | ')} |`),
    '',
    `Known cost: ${cost.toFixed(2)} USD (runs without a reported cost are not counted).`,
    '',
    ...FOOTNOTE.map((line) => `- ${line}`)
  ].join('\n');
}

export async function evalMain(argv: string[], deps: EvalDeps): Promise<number> {
  const parsed = parseEvalArgs(argv, deps.env);
  if (parsed.kind === 'error') {
    deps.err(`${parsed.message}\n`);
    return 2;
  }
  const unknown = parsed.scenarios?.find((id) => !deps.scenarios.some((scenario) => scenario.id === id));
  if (unknown) {
    deps.err(`Unknown scenario ${unknown}. The scenarios are: ${deps.scenarios.map((s) => s.id).join(', ')}.\n${USAGE}\n`);
    return 2;
  }
  const planned = planRuns(parsed, deps.scenarios);
  if (!parsed.yes) {
    const ceiling = Number.isFinite(parsed.maxRuns) ? `, at most ${parsed.maxRuns}` : '';
    deps.out(
      `Plan: ${planned.length} runs (${parsed.agents.join(', ')} x ${[...new Set(planned.map((r) => r.scenario.id))].join(', ')} x ${parsed.runs} each${ceiling}).\n` +
        `Budget: ${parsed.budgetUsd === undefined ? 'none' : `${parsed.budgetUsd} USD`}; each run is capped at ${parsed.runCostUsd} USD where the agent supports it.\n` +
        'Nothing was run. Add --yes to run them.\n'
    );
    return 0;
  }
  const results: RunResult[] = [];
  let spent = 0;
  let executed = 0;
  for (const run of planned) {
    const base = { agent: run.agent, scenario: run.scenario.id, index: run.index };
    if (executed >= parsed.maxRuns) results.push({ ...base, status: 'skipped', reason: 'skipped (max-runs)' });
    else if (parsed.budgetUsd !== undefined && spent > parsed.budgetUsd) results.push({ ...base, status: 'skipped', reason: 'skipped (budget)' });
    else {
      const result = await deps.runOne(run, parsed);
      executed += 1;
      spent += result.costUsd ?? 0;
      results.push(result);
    }
  }
  const report = renderReport(results, deps.meta ?? { label: parsed.label, rulesHash: 'unknown', agents: {} });
  const skipped = (reason: string) => results.filter((result) => result.reason === reason).length;
  const extra = ['skipped (budget)', 'skipped (max-runs)'].filter(skipped).map((reason) => `${reason}: ${skipped(reason)}`);
  deps.out(`${report}\n${extra.length > 0 ? `\n${extra.join('\n')}\n` : ''}`);
  deps.save?.(results, report);
  return 0;
}
