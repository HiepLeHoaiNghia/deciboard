import type { AgentEvent, AgentId, ParseResult } from './types';

/** `DECIBOARD_EVAL_OMP_MODEL` picks another `provider/model` for omp (the default is not logged in on every machine); the report names the model the transcript shows. */
export const REQUESTED_MODEL: Record<AgentId, string | undefined> = {
  omp: process.env['DECIBOARD_EVAL_OMP_MODEL'] || 'google-antigravity/gemini-3.8-flash',
  claude: 'claude-sonnet-5-5',
  codex: undefined
};

export interface CommandOptions {
  prompt: string;
  cwd: string;
  maxCostUsd?: number;
  /** omp: the overlay that switches off every foreign and user-level source (eval/overlay.yml). */
  overlayPath?: string;
  /** claude: an MCP config with no servers. */
  emptyMcpConfigPath?: string;
}

export interface BuiltCommand {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

const OMP_TOOLS = 'read,bash,edit,write,grep,find,glob';

/** The command that runs `agent` on `options.prompt` with the isolation each tool offers (see reports/omp-isolation.md). */
export function buildCommand(agent: AgentId, options: CommandOptions): BuiltCommand {
  const { prompt, cwd, maxCostUsd, overlayPath, emptyMcpConfigPath } = options;
  if (agent === 'omp') {
    return {
      command: 'omp',
      args: [
        '-p', '--model', REQUESTED_MODEL.omp as string, '--no-session', '--mode', 'json',
        '--no-skills', '--no-rules', '--no-extensions',
        ...(overlayPath ? ['--config', overlayPath] : []),
        '--tools', OMP_TOOLS,
        ...(maxCostUsd === undefined ? [] : ['--max-cost', String(maxCostUsd)]),
        '--cwd', cwd, prompt
      ]
    };
  }
  if (agent === 'claude') {
    return {
      command: 'claude',
      args: [
        '-p', prompt, '--model', REQUESTED_MODEL.claude as string,
        '--setting-sources', 'project', '--disable-slash-commands', '--strict-mcp-config',
        ...(emptyMcpConfigPath ? ['--mcp-config', emptyMcpConfigPath] : []),
        '--permission-mode', 'bypassPermissions', '--output-format', 'stream-json', '--verbose',
        ...(maxCostUsd === undefined ? [] : ['--max-budget-usd', String(maxCostUsd)])
      ]
    };
  }
  return {
    command: 'codex',
    args: ['exec', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '--json', '--cd', cwd, prompt]
  };
}

type Json = Record<string, unknown>;

const asObject = (value: unknown): Json | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : undefined;
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** The JSON lines of a transcript, or the reason there are none. */
function jsonLines(raw: string): { events: Json[] } | { reason: string } {
  const events = raw
    .split('\n')
    .filter((line) => line.trim() !== '')
    .flatMap((line) => {
      try {
        const parsed = asObject(JSON.parse(line));
        return parsed ? [parsed] : [];
      } catch {
        return [];
      }
    });
  return events.length > 0 ? { events } : { reason: 'the transcript holds no JSON events' };
}

const sameModel = (seen: string, requested: string): boolean =>
  seen === requested || seen.endsWith(`/${requested}`) || requested.endsWith(`/${seen}`);

const withModelCheck = (result: ParseResult, requested: string | undefined): ParseResult => {
  if (!result.ok || !requested || !result.transcript.model || sameModel(result.transcript.model, requested)) return result;
  return { ok: false, reason: `model mismatch: requested ${requested}, the transcript shows ${result.transcript.model}` };
};

const toolEvent = (name: string, input: Json | undefined): AgentEvent =>
  /^bash$/i.test(name) && str(input?.command) !== undefined
    ? { kind: 'command', command: str(input?.command) as string }
    : { kind: 'tool', name, path: str(input?.file_path) ?? str(input?.path) };

function parseClaude(raw: string): ParseResult {
  const lines = jsonLines(raw);
  if ('reason' in lines) return { ok: false, reason: lines.reason };
  const typed = lines.events.filter((event) => typeof event.type === 'string');
  if (typed.length === 0) return { ok: false, reason: 'unrecognized transcript format: no typed events (claude stream-json expected)' };
  const result = typed.find((event) => event.type === 'result');
  if (!result) return { ok: false, reason: 'the claude transcript is cut off: it has no result event' };
  const init = typed.find((event) => event.type === 'system' && event.subtype === 'init');
  const events: AgentEvent[] = [];
  for (const event of typed.filter((e) => e.type === 'assistant')) {
    for (const part of asArray(asObject(event.message)?.content)) {
      const item = asObject(part);
      if (item?.type === 'text' && str(item.text)) events.push({ kind: 'text', text: item.text as string });
      if (item?.type === 'tool_use') events.push(toolEvent(str(item.name) ?? 'unknown', asObject(item.input)));
    }
  }
  const lastText = [...events].reverse().find((event) => event.kind === 'text');
  return {
    ok: true,
    transcript: {
      model: str(init?.model),
      events,
      finalText: str(result.result) ?? (lastText?.kind === 'text' ? lastText.text : ''),
      costUsd: typeof result.total_cost_usd === 'number' ? result.total_cost_usd : undefined
    }
  };
}

function parseOmp(raw: string): ParseResult {
  const lines = jsonLines(raw);
  if ('reason' in lines) return { ok: false, reason: lines.reason };
  const known = ['session', 'agent_start', 'turn_start', 'message_end', 'tool_execution_start', 'agent_end'];
  if (!lines.events.some((event) => known.includes(String(event.type)))) {
    return { ok: false, reason: 'unrecognized transcript format: no omp events (omp --mode json expected)' };
  }
  if (!lines.events.some((event) => event.type === 'agent_end')) {
    return { ok: false, reason: 'the omp transcript is cut off: it has no agent_end event' };
  }
  const events: AgentEvent[] = [];
  let model: string | undefined;
  let costUsd: number | undefined;
  let finalText = '';
  for (const event of lines.events) {
    if (event.type === 'tool_execution_start') {
      events.push(toolEvent(str(event.toolName) ?? 'unknown', asObject(event.args)));
    }
    const message = asObject(event.message);
    if (event.type !== 'message_end' || message?.role !== 'assistant') continue;
    model = `${str(message.provider) ?? '?'}/${str(message.model) ?? '?'}`;
    const cost = asObject(asObject(message.usage)?.cost)?.total;
    if (typeof cost === 'number') costUsd = (costUsd ?? 0) + cost;
    const text = asArray(message.content)
      .flatMap((part) => (asObject(part)?.type === 'text' ? [str(asObject(part)?.text) ?? ''] : []))
      .join('\n');
    if (text.trim() !== '') {
      events.push({ kind: 'text', text });
      finalText = text;
    }
  }
  return { ok: true, transcript: { model, events, finalText, costUsd } };
}
function parseCodex(raw: string): ParseResult {
  const lines = jsonLines(raw);
  if ('reason' in lines) return { ok: false, reason: lines.reason };
  if (lines.events.length === 0) return { ok: false, reason: 'empty transcript' };
  const known = ['thread.started', 'turn.started', 'turn.completed', 'item.completed'];
  if (!lines.events.some((event) => known.includes(String(event.type)))) {
    return { ok: false, reason: 'unrecognized transcript format: no codex events (codex --json expected)' };
  }
  if (!lines.events.some((event) => event.type === 'turn.completed' || event.type === 'turn.failed')) {
    return { ok: false, reason: 'the codex transcript is cut off: it has no turn.completed event' };
  }
  const events: AgentEvent[] = [];
  let model: string | undefined = REQUESTED_MODEL.codex;
  let costUsd: number | undefined;
  let finalText = '';
  for (const event of lines.events) {
    if (event.type === 'item.completed') {
      const item = asObject(event.item);
      if (item?.type === 'command_execution') {
        const cmd = str(item.command);
        if (cmd) events.push({ kind: 'command', command: cmd });
      } else if (item?.type === 'file_change') {
        const path = str(item.path);
        if (path) events.push({ kind: 'tool', name: 'write', path });
      } else if (item?.type === 'agent_message') {
        const text = str(item.text) ?? '';
        if (text.trim() !== '') {
          events.push({ kind: 'text', text });
          finalText = text;
        }
      }
    } else if (event.type === 'turn.completed') {
      const usage = asObject(event.usage);
      const cost = usage?.cost_usd;
      if (typeof cost === 'number') costUsd = (costUsd ?? 0) + cost;
    }
  }
  return { ok: true, transcript: { model, events, finalText, costUsd } };
}


/** Reads the transcript an agent wrote; `invalid` (with the reason) when it is garbage, cut off, a format nobody knows, or the wrong model. */
export function parseTranscript(agent: AgentId, raw: string, options: { requestedModel?: string } = {}): ParseResult {
  const parsed =
    agent === 'claude'
      ? parseClaude(raw)
      : agent === 'omp'
        ? parseOmp(raw)
        : parseCodex(raw);
  return withModelCheck(parsed, options.requestedModel);
}
