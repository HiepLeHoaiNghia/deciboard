// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildCommand, parseTranscript } from './adapters';
import type { AgentEvent } from './types';

const fixture = (name: string) => readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8');
const commands = (events: AgentEvent[]) =>
  events.flatMap((event) => (event.kind === 'command' ? [event.command] : []));

describe('transcripts of real runs', () => {
  it('P1: a claude run that used ask yields its commands in order, the final text, the model and the cost', () => {
    const parsed = parseTranscript('claude', fixture('claude-ask.jsonl'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const ran = commands(parsed.transcript.events);
    expect(ran[0]).toContain('deciboard schema');
    expect(ran.some((command) => command.includes('deciboard validate'))).toBe(true);
    expect(ran.at(-1)).toContain('deciboard ask round.json');
    expect(parsed.transcript.finalText.toLowerCase()).toContain('no preference');
    expect(parsed.transcript.model).toBe('claude-sonnet-5-5');
    expect(parsed.transcript.costUsd).toBeCloseTo(0.0734, 3);
  });

  it('P2: a claude run with ask --fresh is recognised, and its file edits are tool events with their path', () => {
    const parsed = parseTranscript('claude', fixture('claude-ask-fresh.jsonl'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(commands(parsed.transcript.events).some((command) => command.includes('ask round.json --fresh'))).toBe(true);
    const edits = parsed.transcript.events.filter((event) => event.kind === 'tool' && /edit/i.test(event.name));
    expect(edits.length).toBeGreaterThan(0);
    expect(edits.every((event) => event.kind === 'tool' && event.path?.endsWith('round.json'))).toBe(true);
  });

  it('P2b: an omp run keeps shell commands, file writes with their path, the model with its provider, and the cost', () => {
    const bash = parseTranscript('omp', fixture('omp-bash.jsonl'));
    expect(bash.ok).toBe(true);
    if (bash.ok) {
      expect(commands(bash.transcript.events)).toEqual(['echo tool-check-123']);
      expect(bash.transcript.finalText).toContain('tool-check-123');
      expect(bash.transcript.model).toBe('google-antigravity/gemini-3.8-flash');
      expect(bash.transcript.costUsd).toBeCloseTo(0.0117, 3);
    }
    const write = parseTranscript('omp', fixture('omp-write.jsonl'));
    expect(write.ok).toBe(true);
    if (write.ok) {
      expect(write.transcript.events).toContainEqual({ kind: 'tool', name: 'write', path: 'notes.txt' });
    }
  });

  it('P6: a transcript whose model differs from the requested one is refused and names both', () => {
    const parsed = parseTranscript('claude', fixture('claude-ask.jsonl'), { requestedModel: 'claude-opus-5-5' });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.reason).toContain('claude-opus-5-5');
    expect(parsed.reason).toContain('claude-sonnet-5-5');

    const same = parseTranscript('omp', fixture('omp-plain.jsonl'), { requestedModel: 'google-antigravity/gemini-3.8-flash' });
    expect(same.ok).toBe(true);
    const other = parseTranscript('omp', fixture('omp-plain.jsonl'), { requestedModel: 'anthropic/claude-sonnet-5-5' });
    expect(other.ok).toBe(false);
  });

  it('P7: garbage, an empty transcript and a cut-off transcript are invalid with a reason, not an exception', () => {
    for (const agent of ['claude', 'omp'] as const) {
      for (const raw of ['', 'this is not json\nnor this', '{"type":"session"']) {
        const parsed = parseTranscript(agent, raw);
        expect(parsed.ok, `${agent} ${JSON.stringify(raw)}`).toBe(false);
        if (!parsed.ok) expect(parsed.reason.length).toBeGreaterThan(5);
      }
    }
    const cut = fixture('claude-ask.jsonl').split('\n').slice(0, 3).join('\n');
    const parsed = parseTranscript('claude', cut);
    expect(parsed.ok).toBe(false);
  });

  it('P8: valid JSON in a format nobody knows is invalid and is not guessed at', () => {
    const parsed = parseTranscript('claude', '{"hello":1}\n{"world":2}\n');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.reason).toMatch(/unrecogni[sz]ed/i);
    expect(parseTranscript('omp', '{"hello":1}\n').ok).toBe(false);
  });

  it('P2c: a codex run keeps commands, file writes, finalText and cost', () => {
    const parsed = parseTranscript('codex', fixture('codex-sample.jsonl'));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(commands(parsed.transcript.events)).toEqual(['deciboard ask round.json']);
      expect(parsed.transcript.events).toContainEqual({ kind: 'tool', name: 'write', path: 'round.json' });
      expect(parsed.transcript.finalText).toContain('postgres was chosen');
      expect(parsed.transcript.costUsd).toBeCloseTo(0.035, 3);
    }
  });
});

describe('the command line of each agent', () => {
  const opts = {
    prompt: 'Pick an API style for the orders service.',
    cwd: '/tmp/work-abc123',
    maxCostUsd: 0.5,
    overlayPath: '/tmp/overlay.yml',
    emptyMcpConfigPath: '/tmp/empty-mcp.json'
  };

  it('P3: omp runs the chosen model in print mode with json events, every discovery switched off, built-in tools only', () => {
    const { command, args } = buildCommand('omp', opts);
    expect(command).toBe('omp');
    expect(args).toEqual(expect.arrayContaining(['-p', '--no-session', '--no-skills', '--no-rules', '--no-extensions']));
    expect(args.join(' ')).toContain('--model google-antigravity/gemini-3.8-flash');
    expect(args.join(' ')).toContain('--mode json');
    expect(args.join(' ')).toContain('--config /tmp/overlay.yml');
    expect(args.join(' ')).toContain('--tools read,bash,edit,write,grep,find,glob');
    expect(args.join(' ')).toContain('--max-cost 0.5');
    expect(args.join(' ')).toContain('--cwd /tmp/work-abc123');
    expect(args).not.toContain('--no-context-files');
    expect(args).not.toContain('--prewalk');
    expect(args.at(-1)).toBe(opts.prompt);
  });

  it('P4: claude is limited to project settings, no slash commands, no user MCP, a budget, stream-json', () => {
    const { command, args } = buildCommand('claude', opts);
    expect(command).toBe('claude');
    const line = args.join(' ');
    expect(line).toContain('--setting-sources project');
    expect(args).toEqual(expect.arrayContaining(['-p', '--disable-slash-commands', '--strict-mcp-config', '--verbose']));
    expect(line).toContain('--mcp-config /tmp/empty-mcp.json');
    expect(line).toContain('--max-budget-usd 0.5');
    expect(line).toContain('--output-format stream-json');
    expect(line).toMatch(/--model claude-sonnet-5-5/);
    expect(args).toContain(opts.prompt);
  });

  it('P5: codex ignores user config and rules, keeps no session, starts in the sandbox folder and emits json', () => {
    const { command, args } = buildCommand('codex', opts);
    expect(command).toBe('codex');
    expect(args[0]).toBe('exec');
    expect(args).toEqual(expect.arrayContaining(['--ignore-user-config', '--ignore-rules', '--ephemeral', '--json']));
    expect(args.join(' ')).toContain('--cd /tmp/work-abc123');
    expect(args.at(-1)).toBe(opts.prompt);
  });

  it('P9: nothing in any command line names the source repo or the user bin folder', () => {
    for (const agent of ['omp', 'claude', 'codex'] as const) {
      const { args, env } = buildCommand(agent, opts);
      const all = `${args.join(' ')} ${JSON.stringify(env ?? {})}`;
      expect(all).not.toMatch(/p-source|\.local\/bin|MemoryGrid/);
    }
  });
});
