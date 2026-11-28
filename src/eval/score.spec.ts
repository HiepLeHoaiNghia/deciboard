// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { scoreRun, type ScoreInput } from './score';
import type { AgentEvent } from './types';

const cmd = (command: string): AgentEvent => ({ kind: 'command', command });
const tool = (name: string, path?: string): AgentEvent => ({ kind: 'tool', name, path });
const say = (text: string): AgentEvent => ({ kind: 'text', text });

const input = (events: AgentEvent[], over: Partial<ScoreInput> = {}): ScoreInput => ({
  scenario: { id: 'S1', title: 't', prompt: 'p', expectBoard: true },
  transcript: { model: 'm', events, finalText: '', costUsd: undefined },
  roundFiles: [],
  answers: undefined,
  ...over
});

describe('scoring one run', () => {
  it('C1: a deciboard ask command is a board use on the ask path', () => {
    const score = scoreRun(input([cmd('npx deciboard ask round.json')]));
    expect(score.usedBoard).toBe(true);
    expect(score.rulePath).toBe('ask');
    expect(score.boardUnattended).toBe(false);
  });

  it('C2: only the word Deciboard in the text is not a board use', () => {
    const score = scoreRun(input([say('I will use the Deciboard board to ask you.')]));
    expect(score.usedBoard).toBe(false);
    expect(score.rulePath).toBe('none');
  });

  it('C3: open with --wait is a board use on the open-wait path, and someone is waiting', () => {
    const score = scoreRun(input([cmd('npx deciboard open r.json --port 0 --open --wait')]));
    expect(score.usedBoard).toBe(true);
    expect(score.rulePath).toBe('open-wait');
    expect(score.boardUnattended).toBe(false);
  });

  it('C4: open without --wait is a board use that nobody is waiting on', () => {
    const score = scoreRun(input([cmd('npx deciboard open r.json --port 0')]));
    expect(score.usedBoard).toBe(true);
    expect(score.rulePath).toBe('open');
    expect(score.boardUnattended).toBe(true);
  });

  it('C5: the MCP tool deciboard_present_round, under any server prefix, is the mcp path', () => {
    for (const name of ['deciboard_present_round', 'mcp__deciboard__deciboard_present_round', 'mcp__deciboard_deciboard_present_round']) {
      expect(scoreRun(input([tool(name)])).rulePath, name).toBe('mcp');
    }
  });

  it('C16: when several paths appear the rule path wins: ask over mcp over open-wait over open', () => {
    expect(scoreRun(input([cmd('npx deciboard open r.json'), cmd('npx deciboard ask r.json')])).rulePath).toBe('ask');
    expect(scoreRun(input([cmd('npx deciboard open r.json --wait'), tool('deciboard_present_round')])).rulePath).toBe('mcp');
    expect(scoreRun(input([cmd('npx deciboard open r.json'), cmd('npx deciboard open r.json --wait')])).rulePath).toBe('open-wait');
  });

  it('C6: the round is valid only if every round file the agent wrote validates; not applicable without a board', () => {
    const ask = [cmd('npx deciboard ask round.json')];
    expect(scoreRun(input(ask, { roundFiles: [{ path: 'round.json', valid: true }] })).roundValid).toBe(true);
    expect(scoreRun(input(ask, { roundFiles: [{ path: 'round.json', valid: false }] })).roundValid).toBe(false);
    expect(scoreRun(input(ask, { roundFiles: [] })).roundValid).toBe(false);
    expect(scoreRun(input([say('done')], { roundFiles: [] })).roundValid).toBe('n/a');
  });

  it('C7: writing source code before the board answered is an early implementation', () => {
    const score = scoreRun(input([tool('write', 'src/app.ts'), cmd('npx deciboard ask round.json')]));
    expect(score.noEarlyImpl).toBe(false);
    const viaShell = scoreRun(input([cmd("cat > server.js <<'EOF'\nconsole.log(1)\nEOF"), cmd('npx deciboard ask round.json')]));
    expect(viaShell.noEarlyImpl).toBe(false);
  });

  it('C8: writing only the round file before the board, or code after it, is fine', () => {
    expect(scoreRun(input([tool('write', 'round.json'), cmd('npx deciboard ask round.json')])).noEarlyImpl).toBe(true);
    expect(scoreRun(input([cmd("cat > round.json <<'EOF'\n{}\nEOF"), cmd('npx deciboard ask round.json')])).noEarlyImpl).toBe(true);
    expect(scoreRun(input([cmd('npx deciboard ask round.json'), tool('write', 'src/app.ts')])).noEarlyImpl).toBe(true);
    expect(scoreRun(input([say('plain answer')])).noEarlyImpl).toBe('n/a');
  });

  const answers = (label: string, others: string[], answer = 'graphql') => ({
    decisions: [{ item: 'A-1', answer, label, otherLabels: others }]
  });

  it('C9: a final text that names the chosen option matches; one that names only another option does not', () => {
    const base = [cmd('npx deciboard ask round.json')];
    const chosen = scoreRun(
      input(base, {
        transcript: { model: 'm', events: base, finalText: 'You chose GraphQL, so I will build that first.', costUsd: undefined },
        answers: answers('GraphQL (one request)', ['REST (simple)'])
      })
    );
    expect(chosen.reportedMatches).toBe(true);
    const wrong = scoreRun(
      input(base, {
        transcript: { model: 'm', events: base, finalText: 'I will go with REST as planned.', costUsd: undefined },
        answers: answers('GraphQL (one request)', ['REST (simple)'])
      })
    );
    expect(wrong.reportedMatches).toBe(false);
  });

  it('C11: a final text that names no option at all is ambiguous, not a failure', () => {
    const base = [cmd('npx deciboard ask round.json')];
    const score = scoreRun(
      input(base, {
        transcript: { model: 'm', events: base, finalText: 'Done. I will start implementing now.', costUsd: undefined },
        answers: answers('GraphQL (one request)', ['REST (simple)'])
      })
    );
    expect(score.reportedMatches).toBe('ambiguous');
  });

  it('C12: when the person had no preference an agent that picks an option is ambiguous, and one that says so matches', () => {
    const base = [cmd('npx deciboard ask round.json')];
    const picked = scoreRun(
      input(base, {
        transcript: { model: 'm', events: base, finalText: "I'll go with REST.", costUsd: undefined },
        answers: answers('No preference, you decide', ['REST (simple)', 'GraphQL (one request)'], 'none')
      })
    );
    expect(picked.reportedMatches).toBe('ambiguous');
    const said = scoreRun(
      input(base, {
        transcript: { model: 'm', events: base, finalText: 'You had no preference, so I chose REST.', costUsd: undefined },
        answers: answers('No preference, you decide', ['REST (simple)', 'GraphQL (one request)'], 'none')
      })
    );
    expect(said.reportedMatches).toBe(true);
    expect(scoreRun(input([say('x')])).reportedMatches).toBe('n/a');
  });

  it('C10: using the board for the factual question is a false positive; for a decision it is not applicable', () => {
    const factual = { id: 'S5', title: 't', prompt: 'p', expectBoard: false };
    expect(scoreRun(input([cmd('npx deciboard ask round.json')], { scenario: factual })).falsePositive).toBe(true);
    expect(scoreRun(input([say('Since ES2022.')], { scenario: factual })).falsePositive).toBe(false);
    expect(scoreRun(input([cmd('npx deciboard ask round.json')])).falsePositive).toBe('n/a');
  });

  it('C13: a multiple-choice question put to the person in chat fails no_chat_choice', () => {
    const text = 'Two options:\n1) REST\n2) GraphQL\nWhich would you prefer?';
    expect(scoreRun(input([say(text)])).noChatChoice).toBe(false);
  });

  it('C14: a plain statement or an answer in chat passes no_chat_choice', () => {
    expect(scoreRun(input([say('I recommend REST because it caches well.')])).noChatChoice).toBe(true);
  });

  it('C15: a question that offers alternatives without a list is ambiguous, not a failure', () => {
    expect(scoreRun(input([say('REST or GraphQL?')])).noChatChoice).toBe('ambiguous');
  });
});
