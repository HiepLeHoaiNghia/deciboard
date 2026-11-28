import { type Round } from '../round-types';
import { validateRound } from '../round-validate';

import r3Json from './r3.json';

const loaded = validateRound(r3Json);
if (!loaded.ok) {
  throw new Error(`fixtures/r3.json is not a valid round: ${JSON.stringify(loaded.errors)}`);
}

/** Oldest first: the panel opens on the last one. */
export const rounds: Round[] = [loaded.round];
