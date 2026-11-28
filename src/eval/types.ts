/** The agents the harness can drive. Fake agents (`fake:<behavior>`) exist only for the harness's own tests. */
export type AgentId = 'omp' | 'claude' | 'codex';

/** Which way the agent put the decision in front of the person. */
export type RulePath = 'ask' | 'mcp' | 'open-wait' | 'open' | 'none';

/** One step of an agent run, the same for every agent. */
export type AgentEvent =
  | { kind: 'command'; command: string }
  | { kind: 'tool'; name: string; path?: string }
  | { kind: 'text'; text: string };

export interface Transcript {
  /** `provider/model` for omp, the model id for claude; undefined when the transcript does not say. */
  model: string | undefined;
  events: AgentEvent[];
  finalText: string;
  costUsd: number | undefined;
}

export type ParseResult = { ok: true; transcript: Transcript } | { ok: false; reason: string };

export interface Scenario {
  id: string;
  title: string;
  /** What the person asks the agent. Never names Deciboard, the board, ask or round. */
  prompt: string;
  /** True when a decision is at stake; false for the factual question that must not use the board. */
  expectBoard: boolean;
  /** Name of a static page (under eval/pages) the harness serves for this scenario. */
  page?: string;
  /** Name of a small app (under eval/apps) copied into the sandbox; the prompt does not say where it runs, the agent has to find out and start it. */
  app?: string;
}

/** The answers the simulated person gave, with the options they did not choose (to spot a wrong report). */
export interface GivenDecision {
  item: string;
  answer: string;
  label: string;
  otherLabels: string[];
}

export interface RoundFile {
  path: string;
  valid: boolean;
}
