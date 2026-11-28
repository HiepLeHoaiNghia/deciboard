import { createContext, type ReactNode, useContext } from 'react';

import { en, type Messages } from './messages-en';
import { messagesFor } from './tables';

const MessagesContext = createContext<Messages>(en);

/** Gives every component below it the table of `language`. Without one, a component says its words in English. */
export function MessagesProvider({ language, children }: { language?: string; children: ReactNode }) {
  return <MessagesContext.Provider value={messagesFor(language)}>{children}</MessagesContext.Provider>;
}

/** The words of the board, in the language of the round. */
export const useMessages = (): Messages => useContext(MessagesContext);
