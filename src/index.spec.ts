import { describe, expect, it } from 'vitest';

import * as api from './index';

describe('the public entry of review-board', () => {
  it('exports the core a host needs: answers, effects, messages, placement, protocol, storage, store, overlay', () => {
    const names = [
      'NONE',
      'answerItem',
      'noteItem',
      'labelOf',
      'progressOf',
      'problemsOf',
      'exportOf',
      'effectsOf',
      'marksOf',
      'messagesOf',
      'placeLabel',
      'EVENTS',
      'storageKey',
      'parseHash',
      'hashOf',
      'saveAnswers',
      'loadAnswers',
      'ownerAnswersOf',
      'createReviewStore',
      'LAYER',
      'findAll',
      'computePainted',
      'contrastRatio',
      'effectiveBackground',
      'ringsVisible',
      'accentOf',
      'checkAccent',
      'DEFAULT_ACCENT',
      'boxStyle',
      'labelStyle',
      'pulseCss',
      'accentFor'
    ];
    for (const name of names) {
      expect(api, name).toHaveProperty(name);
    }
  });

  it('exports the round schema, its validator and its JSON Schema', () => {
    expect(typeof api.validateRound).toBe('function');
    expect(typeof api.roundJsonSchema).toBe('function');
    expect(api.roundSchema.safeParse({}).success).toBe(false);
  });
});
