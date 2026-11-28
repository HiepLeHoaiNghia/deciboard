import { parseTranscript, REQUESTED_MODEL } from './adapters';
import type { RunResult } from './run';
import { isCompliant, scoreRun } from './score';
import type { AgentId, Scenario } from './types';

/**
 * Scores a saved run again with the current scorer, from its raw transcript and the decisions the simulated person made.
 * The round files are not saved, only their verdict: it is carried over (`roundValid`), not recomputed.
 */
export function rescoreRun(result: RunResult, raw: string, scenario: Scenario): RunResult {
  if (result.status !== 'scored') return result;
  const fake = result.agent.startsWith('fake:');
  const parsed = fake
    ? parseTranscript('claude', raw, { requestedModel: 'fake-model' })
    : parseTranscript(result.agent as AgentId, raw, { requestedModel: REQUESTED_MODEL[result.agent as AgentId] });
  if (!parsed.ok) return { ...result, status: 'invalid', reason: `rescoring failed: ${parsed.reason}`, score: undefined, compliant: undefined };
  const verdict = result.score?.roundValid;
  const score = scoreRun({
    scenario,
    transcript: parsed.transcript,
    roundFiles: typeof verdict === 'boolean' ? [{ path: 'round.json', valid: verdict }] : [],
    answers: result.decisions ? { decisions: result.decisions } : undefined
  });
  return { ...result, score, compliant: isCompliant(score, scenario) };
}
