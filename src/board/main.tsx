// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
import { useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { Feedback } from '../core/feedback';
import type { Answers, Round } from '../core/round-types';
import type { Changed, TrailEntry } from '../core/trail';
import { needsPage } from '../core/round-live';

import { ShareControl, shareClient } from './share';

import { answersOfFile, changedOfFile, feedbackOfFile, revisedOfFile, sentOfFile, submittedOfFile, trailOfFile } from './answers-file';
import { eventSourceChanges } from './frame-reload';
import { languageOf, type Language, messagesFor, readLanguage, saveLanguage } from './i18n'; // living-docs-exempt — docs/responsive-language.md
import { defaultStorage } from './layout';
import { ReviewBoard } from './review-board';
import type { SaveStatus } from './sidebar';
import { answersClient, createSaver } from './sync';
import { installStandalone } from './standalone/install';

import './board.css';
import './host.css';

type Config = { round: string; frame: string; answersFile: string; roundPath?: string; answersPath?: string; mode: 'inject' | 'frame'; watch: boolean; share?: { available: boolean; reason: string } };
type Start = { answers: Answers; feedback: Feedback[]; revised: string[]; history: TrailEntry[]; changed: Changed[]; submitted: boolean; sent: boolean };

function App({ config, round, initial }: { config: Config; round: Round; initial: Start }) {
  const shareApi = useMemo(() => (config.share ? shareClient() : undefined), [config.share]);
  // The words of the board: what the person chose (kept by this browser, like the text size), else the round's language, else the browser's, else English.
  const storage = useMemo(() => defaultStorage(), []);
  const [chosen, setChosen] = useState<Language | null>(() => readLanguage(storage));
  const language = languageOf({ chosen, round: round.language, browser: navigator.languages?.length ? navigator.languages : [navigator.language] });
  const languageRef = useRef(language);
  languageRef.current = language;
  const chooseLanguage = (next: Language) => {
    setChosen(next);
    saveLanguage(storage, next);
  };
  const [status, setStatus] = useState<SaveStatus>({ state: 'idle', text: '' });
  const [audit, setAudit] = useState({ history: initial.history, changed: initial.changed });
  // The person pressed Submit and the host kept it; any change of an answer takes it back (the host does the same).
  const [submitted, setSubmitted] = useState(initial.submitted);
  // The change requests were sent: the agent revises, and the board stays locked until it presents the round again.
  const [sent, setSent] = useState(initial.sent);
  const wantsSubmit = useRef(false);
  const wantsUnsend = useRef(false);
  // The latest of everything the host keeps in the answers file: a save always sends all of it.
  const latest = useRef<Start>(initial);
  const client = useMemo(() => answersClient(), []);
  const saver = useMemo(
    () =>
      createSaver(
        (answers) => {
          const submit = wantsSubmit.current;
          const unsend = wantsUnsend.current;
          wantsSubmit.current = false;
          wantsUnsend.current = false;
          return client.send(answers, { feedback: latest.current.feedback, revised: latest.current.revised, changed: latest.current.changed, ...(submit ? { submit: true } : {}), ...(unsend ? { unsend: true } : {}) });
        },
        setStatus,
        config.answersFile,
        () => messagesFor(languageRef.current),
        (file) => {
          const next = { history: trailOfFile(round, file), changed: changedOfFile(round, file) };
          latest.current = { ...latest.current, ...next };
          setAudit(next);
          setSubmitted(submittedOfFile(file));
          setSent(sentOfFile(file));
        }
      ),
    [client, config.answersFile, round]
  );
  const changes = useMemo(() => (config.watch ? eventSourceChanges() : undefined), [config.watch]);
  const theme = new URLSearchParams(window.location.search).get('theme');
  return (
    <ReviewBoard
      round={round}
      language={language}
      onLanguage={chooseLanguage}
      share={shareApi ? <ShareControl api={shareApi} file={{ live: needsPage(round) }} /> : undefined}
      target={config.frame}
      initialAnswers={initial.answers}
      initialFeedback={initial.feedback}
      initialRevised={initial.revised}
      submitted={submitted}
      onProbe={(report) => void client.probe(report)}
      revisionSent={sent}
      onSubmit={() => {
        wantsSubmit.current = true;
        saver.save(latest.current.answers);
      }}
      onUnsend={() => {
        wantsUnsend.current = true;
        saver.save(latest.current.answers);
      }}
      paths={config.roundPath && config.answersPath ? { round: config.roundPath, answers: config.answersPath } : undefined}
      onAnswers={(answers) => {
        latest.current = { ...latest.current, answers };
        wantsSubmit.current = false;
        setSubmitted(false);
        saver.save(answers);
      }}
      onFeedback={(feedback, revised) => {
        latest.current = { ...latest.current, feedback, revised };
        saver.save(latest.current.answers);
      }}
      saveStatus={status}
      theme={theme === 'light' || theme === 'dark' ? theme : undefined}
      changes={changes}
      history={audit.history}
      changed={audit.changed}
      onKeep={(item) => {
        latest.current = { ...latest.current, changed: latest.current.changed.filter((mark) => mark.item !== item) };
        setAudit((now) => ({ ...now, changed: latest.current.changed }));
        saver.save(latest.current.answers);
      }}
    />
  );
}

async function start() {
  const root = document.getElementById('rb-app');
  if (!root) {
    return;
  }
  try {
    installStandalone();
    const get = async (path: string) => (await fetch(path)).json() as Promise<unknown>;
    const [config, round, file] = (await Promise.all([
      get('/__rb/config'),
      get('/__rb/round'),
      answersClient().read()
    ])) as [Config, Round, unknown];
    const initial = { answers: answersOfFile(round, file), feedback: feedbackOfFile(round, file), revised: revisedOfFile(round, file), history: trailOfFile(round, file), changed: changedOfFile(round, file), submitted: submittedOfFile(file), sent: sentOfFile(file) };
    createRoot(root).render(<App config={config} round={round} initial={initial} />);
  } catch (error) {
    root.className = 'rb-fallback';
    root.textContent = `The review board could not start: ${error instanceof Error ? error.message : String(error)}`;
  }
}

void start();
