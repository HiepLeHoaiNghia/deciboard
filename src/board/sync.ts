import type { ProbeReport } from '../core/probe';
import type { Feedback } from '../core/feedback';
import type { Answers } from '../core/round-types';

import { en, type Messages } from './i18n/messages-en';
import type { Changed } from '../core/trail';
import type { SaveStatus } from './sidebar';

const ANSWERS = '/__rb/answers';

/** The two calls the board makes to the host's answers file. */
export function answersClient(fetcher: typeof fetch = (...args) => fetch(...args)) {
  return {
    async send(answers: Answers, extra?: { feedback?: Feedback[]; revised?: string[]; changed?: Changed[]; submit?: boolean; unsend?: boolean }): Promise<unknown> {
      const reply = await fetcher(ANSWERS, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answers, ...extra })
      });
      if (!reply.ok) {
        const said = (await reply.json().catch(() => ({}))) as { error?: string };
        throw new Error(said.error ?? `the host answered ${reply.status}`);
      }
      return reply.json().catch(() => undefined);
    },
    async read(): Promise<unknown> {
      const reply = await fetcher(ANSWERS);
      if (!reply.ok) {
        throw new Error(`the host answered ${reply.status}`);
      }
      return reply.json();
    },
    /** Tells the host which selectors of the round found nothing on the page; a failure is not worth a message (the agent just hears nothing). */
    async probe(report: ProbeReport): Promise<void> {
      // The body is read (and dropped): a response nobody reads keeps its connection busy in the browser.
      await fetcher('/__rb/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(report) }).then((reply) => reply.text()).catch(() => undefined);
    }
  };
}

/**
 * Saves the answers every time they change. Writes never overlap; of the changes that come while one is running only the latest is
 * written (it holds all the earlier ones). A failure is said in the status and the next change tries again.
 */
export function createSaver(
  send: (answers: Answers) => Promise<unknown>,
  onStatus: (status: SaveStatus) => void,
  file: string,
  m: Messages = en,
  onSaved?: (file: unknown) => void
) {
  let pending: Answers | null = null;
  let running: Promise<void> | null = null;
  const drain = async () => {
    while (pending) {
      const answers = pending;
      pending = null;
      onStatus({ state: 'saving', text: m.saving });
      try {
        const saved = await send(answers);
        onSaved?.(saved);
        onStatus({ state: 'saved', text: m.savedTo(file) });
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        onStatus({
          state: 'failed',
          text: m.notSaved(why)
        });
      }
    }
    running = null;
  };
  return {
    save: (answers: Answers) => {
      pending = answers;
      running ??= drain();
    },
    /** Resolves when nothing is being written. */
    idle: async () => {
      await running;
    }
  };
}
