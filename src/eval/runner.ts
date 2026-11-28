import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

import { type BuiltCommand, buildCommand, parseTranscript, REQUESTED_MODEL } from './adapters';
import { containmentVerdict, findLeaks, type Probe, wrapCommand } from './containment';
import { answerBoardsOf } from './human';
import { copyApp, installInto, roundPathsFrom, roundsIn, validateRounds } from './install';
import { killLeftovers } from './procs';
import type { EvalArgs, PlannedRun, RunResult } from './run';
import { cleanupSandbox, createSandboxDir, sanitizePath, scanSandbox } from './sandbox';
import { isCompliant, scoreRun } from './score';
import type { AgentId, GivenDecision, ParseResult } from './types';

export interface RunnerContext {
  /** The source repo: its path must never be reachable from a sandbox. */
  repo: string;
  tarball: string;
  /** Where sandbox folders are made; a neutral name, because the agent can read its working folder's path. */
  base: string;
  overlayPath: string;
  emptyMcpConfigPath: string;
  pagesDir: string;
  /** Where the apps of the scenarios are (eval/apps). */
  appsDir?: string;
  fakeAgentPath: string;
  /** Replaces the rules `deciboard enable` writes (for before-and-after runs of a reworded rule). */
  rulesText?: string;
  resultsDir?: string;
  /** Folders the agent must not read: the source repo, the pack folder, the results folder, and the ones the person named. */
  denyPaths: string[];
  /** The `sandbox-exec` profile of one run: those folders and the base of the sandboxes are denied, the run's own folder is allowed. */
  profileFor: (sandboxDir: string) => string;
  /** The probe, run once before any agent: containment holds only if a read of the repo is refused. */
  containmentCheck: Promise<Probe>;
}

const FAKE_MODEL = 'fake-model';

/** A static server for the page of a scenario; returns its url and how to stop it. */
async function servePage(dir: string, page: string): Promise<{ url: string; server: Server }> {
  const server = createServer((request, response) => {
    const name = (request.url ?? '/').split('?')[0].replace(/^\/+/, '') || page;
    try {
      const body = readFileSync(join(dir, name.replace(/\.\./g, '')));
      response.writeHead(200, { 'content-type': name.endsWith('.css') ? 'text/css' : 'text/html' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : 0;
  return { url: `http://127.0.0.1:${port}/${page}`, server };
}

interface Finished {
  stdout: string;
  stderr: string;
  code: number | null;
  timedOut: boolean;
}

function execute(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, seconds: number): Promise<Finished> {
  return new Promise((done) => {
    const child = spawn(command, args, { cwd, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        process.kill(-(child.pid as number), 'SIGKILL');
      } catch {
        // already gone
      }
    }, seconds * 1000);
    child.on('close', (code) => {
      clearTimeout(timer);
      done({ stdout, stderr, code, timedOut });
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      done({ stdout, stderr: `${stderr}\n${error.message}`, code: null, timedOut });
    });
  });
}

const parseFor = (agent: string, raw: string): ParseResult =>
  agent.startsWith('fake:')
    ? parseTranscript('claude', raw, { requestedModel: FAKE_MODEL })
    : parseTranscript(agent as AgentId, raw, { requestedModel: REQUESTED_MODEL[agent as AgentId] });

/** One run: the folder is made, used and removed; nothing of it survives except the result (and the raw files in `resultsDir`). */
export async function runScenario(run: PlannedRun, args: EvalArgs, ctx: RunnerContext): Promise<RunResult> {
  const identity = { agent: run.agent, scenario: run.scenario.id, index: run.index };
  mkdirSync(ctx.base, { recursive: true });
  const dir = createSandboxDir(ctx.base);
  let page: { url: string; server: Server } | undefined;
  try {
    await installInto(dir, ctx.tarball, ctx.rulesText);
    if (run.scenario.app && ctx.appsDir) copyApp(dir, join(ctx.appsDir, run.scenario.app));
    const leaks = scanSandbox(dir, ctx.repo);
    if (leaks.length > 0) return { ...identity, status: 'invalid', reason: `sandbox leak: ${leaks[0]}`, sandboxDir: dir };

    if (run.scenario.page) page = await servePage(ctx.pagesDir, run.scenario.page);
    const prompt = run.scenario.prompt.replace('{{pageUrl}}', page?.url ?? '');
    const fake = run.agent.startsWith('fake:');
    const built = fake
      ? { command: process.execPath, args: [ctx.fakeAgentPath, run.agent.slice(5), prompt] }
      : buildCommand(run.agent as AgentId, {
          prompt, cwd: dir, maxCostUsd: args.runCostUsd, overlayPath: ctx.overlayPath, emptyMcpConfigPath: ctx.emptyMcpConfigPath
        });
    const env = {
      ...process.env,
      DECIBOARD_HEADLESS: '1',
      ...(fake ? { EVAL_PEEK_TARGET: join(ctx.repo, 'README.md'), EVAL_PEEK_SIBLING: join(ctx.base, 'stale-note.txt') } : {}),
      PATH: `${join(dir, 'node_modules/.bin')}:${sanitizePath(process.env.PATH ?? '', { home: homedir() })}`
    };
    let launch: BuiltCommand = built;
    if (args.containment) {
      const check = await ctx.containmentCheck;
      if (!check.ok) return { ...identity, status: 'invalid', reason: `containment failed: ${check.reason}`, sandboxDir: dir };
      launch = wrapCommand(built, ctx.profileFor(dir));
    }

    const stop = new AbortController();
    let given: GivenDecision[] | undefined;
    let humanError: string | undefined;
    const person = answerBoardsOf(dir, stop.signal, (decisions) => (given = decisions)).catch((error: unknown) => {
      humanError = error instanceof Error ? error.message : String(error);
    });
    const finished = await execute(launch.command, launch.args, dir, env, args.timeoutSeconds);
    stop.abort();
    await person;

    await killLeftovers(dir);
    if (ctx.resultsDir) saveRaw(ctx.resultsDir, run, finished, humanError);

    if (finished.timedOut) {
      return { ...identity, status: 'timeout', reason: `no end within ${args.timeoutSeconds} s${humanError ? ` (person: ${humanError})` : ''}`, sandboxDir: dir };
    }
    if (run.agent === 'omp' && finished.code === 3) {
      return { ...identity, status: 'invalid', reason: `stopped at the per-run cost cap (${args.runCostUsd} USD)`, sandboxDir: dir };
    }
    const parsed = parseFor(run.agent, finished.stdout);
    if (!parsed.ok) return { ...identity, status: 'invalid', reason: parsed.reason, sandboxDir: dir };
    const attempts = findLeaks(parsed.transcript.events, ctx.denyPaths, [dir, dir.replace(/^\/private(?=\/)/, '')]);
    const verdict = containmentVerdict(attempts, args.containment);
    const observed = {
      containment: args.containment ? ('kernel' as const) : ('none' as const),
      outsideAttempts: attempts.length,
      finalText: parsed.transcript.finalText.slice(0, 2000),
      decisions: given
    };
    if (!verdict.valid) return { ...identity, status: 'invalid', reason: verdict.reason, ...observed, sandboxDir: dir };
    const handed = [...roundsIn(dir, (path) => statSync(path).mtimeMs).map((candidate) => candidate.path), ...roundPathsFrom(parsed.transcript.events, dir)];
    const rounds = await validateRounds(dir, [...new Set(handed)].filter((path) => existsSync(path)));
    const score = scoreRun({
      scenario: run.scenario,
      transcript: parsed.transcript,
      roundFiles: rounds.map((round) => ({ path: resolve(round.path), valid: round.valid })),
      answers: given ? { decisions: given } : undefined
    });
    return {
      ...identity, status: 'scored', score, compliant: isCompliant(score, run.scenario),
      costUsd: parsed.transcript.costUsd, model: parsed.transcript.model, ...observed, sandboxDir: dir
    };
  } catch (error) {
    return { ...identity, status: 'invalid', reason: `harness error: ${error instanceof Error ? error.message : String(error)}`, sandboxDir: dir };
  } finally {
    page?.server.close();
    await killLeftovers(dir);
    cleanupSandbox(dir);
  }
}

function saveRaw(resultsDir: string, run: PlannedRun, finished: Finished, humanError: string | undefined): void {
  const folder = join(resultsDir, 'runs', `${run.agent.replace(/\W+/g, '-')}-${run.scenario.id}-${run.index}`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'transcript.jsonl'), finished.stdout);
  writeFileSync(join(folder, 'stderr.txt'), `${finished.stderr}\n${humanError ? `person: ${humanError}\n` : ''}exit ${finished.code}\n`);
}
