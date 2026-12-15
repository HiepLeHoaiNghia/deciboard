// living-docs-exempt — this repo has no docs/features; docs/responsive-language.md describes how the language of the board is chosen.
import { type Language, LANGUAGES } from '../../core/round-schema';

/** One key for the whole browser: the language of the words of the board is the person's choice, not the round's. */
export const LANGUAGE_KEY = 'deciboard.language';

/** What each language calls itself: shown as it is, never translated, so a person who cannot read the board can still find theirs. */
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', vi: 'Tiếng Việt' };

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const isLanguage = (value: unknown): value is Language => typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value);

/** The language the browser remembers; `null` when there is none, it is not one the board has, or the store refuses. */
export function readLanguage(storage: Store | null): Language | null {
  try {
    const value = storage?.getItem(LANGUAGE_KEY);
    return isLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

/** Remembers the language; a store that refuses is not an error (the choice still applies until the page closes). */
export function saveLanguage(storage: Store | null, language: Language): void {
  try {
    storage?.setItem(LANGUAGE_KEY, language);
  } catch {
    // the choice is kept for this visit only
  }
}

/** The first of the browser's languages (`vi-VN`, `en-GB`, in the order the person prefers them) that the board has words for. */
export function browserLanguage(preferred: readonly string[]): Language | null {
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (isLanguage(base)) return base;
  }
  return null;
}

/**
 * The language of the words of the board: what the person chose, else what the round says (its text is in that language), else the
 * first language of the browser that the board has, else English.
 */
export function languageOf({ chosen, round, browser }: { chosen: Language | null; round: string | undefined; browser: readonly string[] }): Language {
  if (chosen) return chosen;
  if (isLanguage(round)) return round;
  return browserLanguage(browser) ?? 'en';
}
