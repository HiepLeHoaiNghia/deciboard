import { z } from 'zod';

import { type Answers, NONE, type Round } from './round-types';

type Reader = Pick<Storage, 'getItem'>;
type Writer = Pick<Storage, 'setItem'>;

const nowIso = () => new Date().toISOString();

/** One key per round, so a new round starts empty and an old one comes back as it was left. */
export const storageKey = (round: Round) => `gh-review-${round.id}`;

// What storage holds is a persisted blob: parsed once here, then kept only as far as the round knows it.
const storedSchema = z.record(
  z.string(),
  z.object({ answer: z.string(), note: z.string().optional(), timestamp: z.string().optional() })
);

const validValue = (round: Round, id: string, value: string | null): value is string =>
  value !== null &&
  (value === NONE ||
    Boolean(round.items.find((item) => item.id === id)?.options.some((option) => option.value === value)));

/** Keeps only what the round knows: its items, and for each an option of its own (or "no preference"). */
function sanitize(round: Round, raw: unknown): Answers {
  const parsed = storedSchema.safeParse(raw);
  const kept: Answers = {};
  if (!parsed.success) {
    return kept;
  }
  for (const item of round.items) {
    const entry = parsed.data[item.id];
    if (entry && validValue(round, item.id, entry.answer)) {
      kept[item.id] = { answer: entry.answer, note: entry.note ?? '', timestamp: entry.timestamp ?? nowIso() };
    }
  }
  return kept;
}

/** The answers a link carries: `#round=r3&O-1=wait`. Only the round it names, and only valid answers; notes are not in it. */
export function parseHash(round: Round, hash: string, now: () => string = nowIso): Answers {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.get('round') !== round.id) {
    return {};
  }
  const found: Answers = {};
  for (const item of round.items) {
    const value = params.get(item.id);
    if (validValue(round, item.id, value)) {
      found[item.id] = { answer: value, note: '', timestamp: now() };
    }
  }
  return found;
}

export function hashOf(round: Round, answers: Answers): string {
  const given = round.items.filter((item) => answers[item.id]);
  if (given.length === 0) {
    return '';
  }
  const pairs = given.map((item): [string, string] => [item.id, answers[item.id].answer]);
  return `#${new URLSearchParams([['round', round.id], ...pairs])}`;
}

export function saveAnswers(round: Round, storage: Writer | null, answers: Answers): void {
  try {
    storage?.setItem(storageKey(round), JSON.stringify(answers));
  } catch (error) {
    // eslint-disable-next-line no-console -- a blocked storage is worth one line in the developer console
    console.warn('review: storage blocked, the answers stay in the URL only', error);
  }
}

/** What storage kept for the round, then what the hash says (the link wins, and keeps the stored note and time). */
export function loadAnswers(round: Round, storage: Reader | null, hash: string, now: () => string = nowIso): Answers {
  let saved: Answers = {};
  try {
    saved = sanitize(round, JSON.parse(storage?.getItem(storageKey(round)) ?? 'null'));
  } catch {
    saved = {};
  }
  const merged = { ...saved };
  for (const [id, entry] of Object.entries(parseHash(round, hash, now))) {
    merged[id] = { ...entry, note: saved[id]?.note ?? '', timestamp: saved[id]?.timestamp ?? entry.timestamp };
  }
  return merged;
}

/** The file of the owner's answers for a round (`owner-r3.json`, the export the owner pasted back). */
export type OwnerFile = { round: string; answers: { item: string; answer: string; timestamp: string }[] };

/** The owner's answers as the panel holds them, notes empty. Another round's file gives nothing. */
export function ownerAnswersOf(round: Round, file: OwnerFile | undefined): Answers {
  if (file?.round !== round.id) {
    return {};
  }
  const entries = file.answers.map((entry) => [
    entry.item,
    { answer: entry.answer, note: '', timestamp: entry.timestamp }
  ]);
  return sanitize(round, Object.fromEntries(entries));
}
