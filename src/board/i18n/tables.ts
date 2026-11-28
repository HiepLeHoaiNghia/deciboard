import { type Language, LANGUAGES } from '../../core/round-schema';

import { en, type Messages } from './messages-en';
import { vi } from './messages-vi';

export { type Language, LANGUAGES, type Messages };

const TABLES: Record<Language, Messages> = { en, vi };

/** The table of a language; English for a language that has none, or none given. */
export function messagesFor(language?: string): Messages {
  return (LANGUAGES as readonly string[]).includes(language ?? '') ? TABLES[language as Language] : en;
}
