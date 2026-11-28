#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { AGENTS_RULE, CLAUDE_RULE, CURSOR_MDC } from '../cli/enable';
import { REQUESTED_MODEL } from './adapters';
import { denyProfile, probeContainment } from './containment';
import { packRepo } from './install';
import { discoverTraces } from './traces';
import { rescoreRun } from './rescore';
import { type EvalDeps, evalMain, parseEvalArgs, renderReport, type ReportMeta, type RunResult } from './run';
import { type RunnerContext, runScenario } from './runner';
import { loadScenarios } from './scenarios';
import type { AgentId } from './types';

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const parsed = parseEvalArgs(argv, process.env);

const versionOf = async (agent: string): Promise<string> => {
  if (agent.startsWith('fake:')) return 'fake';
  try {
    return (await run(agent, ['--version'])).stdout.trim().split('\n')[0];
  } catch {
    return 'unknown';
  }
};

if (parsed.kind === 'error') {
  process.stderr.write(`${parsed.message}\n`);
  process.exit(2);
}

if (parsed.rescore) {
  // no agent is run: the saved transcripts and decisions are scored again with the current scorer
  const folder = parsed.rescore;
  const scenarios = loadScenarios(join(root, 'eval/scenarios'));
  const saved: RunResult[] = JSON.parse(readFileSync(join(folder, 'results.json'), 'utf8'));
  const again = saved.map((result) => {
    const raw = join(folder, 'runs', `${result.agent.replace(/\W+/g, '-')}-${result.scenario}-${result.index}`, 'transcript.jsonl');
    const scenario = scenarios.find((candidate) => candidate.id === result.scenario);
    return scenario && existsSync(raw) ? rescoreRun(result, readFileSync(raw, 'utf8'), scenario) : result;
  });
  const previous = existsSync(join(folder, 'report.md')) ? readFileSync(join(folder, 'report.md'), 'utf8') : '';
  const agents: ReportMeta['agents'] = {};
  for (const result of again) agents[result.agent] ??= { model: result.model ?? 'unknown', version: 'see report.md' };
  const report = renderReport(again, {
    label: `${parsed.label} (rescored)`,
    rulesHash: /Rules hash: (\w+)/.exec(previous)?.[1] ?? 'unknown',
    agents
  });
  writeFileSync(join(folder, 'results-rescored.json'), `${JSON.stringify(again, null, 2)}\n`);
  writeFileSync(join(folder, 'report-rescored.md'), `${report}\n`);
  process.stdout.write(`${report}\n`);
  process.exit(0);
}

const base = join(tmpdir(), 'w');
const rulesText = parsed.rulesFile ? readFileSync(parsed.rulesFile, 'utf8') : undefined;
const resultsDir = parsed.resultsDir ?? join(root, 'eval/results', `${parsed.label}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
let context: Promise<RunnerContext> | undefined;

const meta: ReportMeta = {
  label: parsed.label,
  rulesHash: createHash('sha1')
    .update(rulesText ?? [CLAUDE_RULE, AGENTS_RULE, CURSOR_MDC].join('\n'))
    .digest('hex')
    .slice(0, 12),
  agents: {}
};
if (parsed.yes) {
  for (const agent of parsed.agents) {
    meta.agents[agent] = { model: agent.startsWith('fake:') ? 'fake-model' : (REQUESTED_MODEL[agent as AgentId] ?? 'agent default'), version: await versionOf(agent) };
  }
}

const deps: EvalDeps = {
  out: (text) => void process.stdout.write(text),
  err: (text) => void process.stderr.write(text),
  scenarios: loadScenarios(join(root, 'eval/scenarios')),
  env: process.env,
  meta,
  runOne: async (planned, args) => {
    // built once, on the first run: the pack, the folders denied to the agent, the profile that denies them and its probe
    context ??= (async (): Promise<RunnerContext> => {
      mkdirSync(base, { recursive: true });
      mkdirSync(resultsDir, { recursive: true });
      // the harness keeps its own files apart from the sandbox base: an agent that lists the parent of its folder sees only sandboxes
      const harness = mkdtempSync(join(tmpdir(), 'h-'));
      const emptyMcpConfigPath = join(harness, 'mcp-empty.json');
      writeFileSync(emptyMcpConfigPath, '{"mcpServers":{}}\n');
      copyFileSync(join(root, 'eval/overlay.yml'), join(harness, 'overlay.yml'));
      if (args.agents.some((agent) => agent.startsWith('fake:'))) {
        // a contained fake agent cannot read the denied repo, so its script and fixture are copied out; real agents get nothing of this
        copyFileSync(join(root, 'eval/fake-agent.mjs'), join(harness, 'fake-agent.mjs'));
        copyFileSync(join(root, 'e2e/fixtures/api-style.round.json'), join(harness, 'api-style.round.json'));
      }
      const packDir = args.tarball ? undefined : mkdtempSync(join(harness, 'pack-'));
      const tarball = args.tarball ?? (await packRepo(root, packDir as string));
      const given = [root, packDir ?? tarball, resultsDir, ...args.deny];
      const traces = args.containment ? await discoverTraces(homedir(), given) : [];
      const asGiven = [...given, ...traces];
      const real = [...new Set(asGiven.map((path) => (existsSync(path) ? realpathSync(path) : path)))];
      const hidden = [realpathSync(base)];
      const profile = denyProfile(real, { hide: hidden });
      return {
        repo: root,
        tarball,
        base,
        overlayPath: join(harness, 'overlay.yml'),
        emptyMcpConfigPath,
        pagesDir: join(root, 'eval/pages'),
        appsDir: join(root, 'eval/apps'),
        fakeAgentPath: join(harness, 'fake-agent.mjs'),
        rulesText,
        resultsDir,
        denyPaths: [...new Set([...asGiven, ...real, base, ...hidden])],
        profileFor: (sandboxDir) => denyProfile(real, { hide: hidden, allowed: [sandboxDir] }),
        containmentCheck: args.containment ? probeContainment(profile, join(root, 'package.json')) : Promise.resolve({ ok: true as const })
      };
    })();
    return runScenario(planned, args, await context);
  },
  save: (results, report) => {
    mkdirSync(resultsDir, { recursive: true });
    writeFileSync(join(resultsDir, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
    writeFileSync(join(resultsDir, 'report.md'), `${report}\n`);
  }
};

process.exitCode = await evalMain(argv, deps);
