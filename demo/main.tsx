import { useCallback, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';

import type { Feedback } from '../src/core/feedback';
import type { Answers } from '../src/core/round-types';
import { ReviewBoard } from '../src/board/review-board';
import type { SaveStatus } from '../src/board/sidebar';

import '../src/board/board.css';
import './demo.css';
import { DEMO_PRESETS, type DemoPresetId } from './demo-rounds';

const INITIAL_PARAMS = new URLSearchParams(window.location.search);

function readInitialPreset(): DemoPresetId {
  return INITIAL_PARAMS.get('preset') === 'arch' ? 'arch' : 'full';
}

function readInitialTheme(): 'light' | 'dark' {
  const param = INITIAL_PARAMS.get('theme');
  if (param === 'dark' || param === 'light') {
    return param;
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function buildAgentPayload(
  roundId: string,
  status: 'submitted' | 'revision-requested',
  answers: Answers,
  feedback: Feedback[]
) {
  return {
    status,
    round: roundId,
    submittedAt: new Date().toISOString(),
    answers,
    ...(feedback.length > 0 ? { feedback } : {})
  };
}

function DemoApp() {
  const [presetId, setPresetId] = useState<DemoPresetId>(readInitialPreset);
  const [theme, setTheme] = useState<'light' | 'dark'>(readInitialTheme);
  const [resetKey, setResetKey] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [payloadOpen, setPayloadOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const preset = DEMO_PRESETS[presetId];

  const switchPreset = useCallback((next: DemoPresetId) => {
    setPresetId(next);
    setAnswers({});
    setFeedback([]);
    setSubmitted(false);
    setPayloadOpen(false);
    setResetKey((n) => n + 1);
  }, []);

  const resetDemo = useCallback(() => {
    setAnswers({});
    setFeedback([]);
    setSubmitted(false);
    setPayloadOpen(false);
    setResetKey((n) => n + 1);
  }, []);

  const payload = useMemo(() => {
    const status = feedback.length > 0 ? 'revision-requested' : 'submitted';
    return buildAgentPayload(preset.round.id, status, answers, feedback);
  }, [answers, feedback, preset.round.id]);

  const payloadJson = useMemo(() => JSON.stringify(payload, null, 2), [payload]);

  const saveStatus: SaveStatus = useMemo(() => {
    if (submitted) {
      return { state: 'saved', text: 'Sandbox submitted (in-memory)' };
    }
    const answeredCount = Object.keys(answers).length;
    if (answeredCount > 0 || feedback.length > 0) {
      return { state: 'saved', text: 'Sandbox draft (in-memory)' };
    }
    return { state: 'idle', text: 'Browser sandbox · no install needed' };
  }, [answers, feedback.length, submitted]);

  const copyPayload = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(payloadJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, [payloadJson]);

  return (
    <div className="rb-root demo-shell" data-theme={theme}>
      <header className="demo-topbar">
        <div className="demo-brand">
          <img className="demo-brand-logo" src="./favicon.svg" width={22} height={22} alt="" aria-hidden="true" />
          <span>Deciboard</span>
          <span className="demo-badge">Live Interactive Sandbox</span>
        </div>

        <nav className="demo-controls" aria-label="Demo presets and controls">
          {(Object.keys(DEMO_PRESETS) as DemoPresetId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={`demo-btn${presetId === id ? ' is-active' : ''}`}
              onClick={() => switchPreset(id)}
            >
              {DEMO_PRESETS[id].label}
            </button>
          ))}

          <button type="button" className="demo-btn" onClick={() => setPayloadOpen(true)}>
            View Agent JSON
          </button>

          <button type="button" className="demo-btn" onClick={resetDemo}>
            Reset
          </button>

          <button
            type="button"
            className="demo-btn"
            onClick={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>

          <a
            className="demo-btn"
            href="https://github.com/HiepLeHoaiNghia/deciboard"
            target="_blank"
            rel="noreferrer"
          >
            GitHub
          </a>
        </nav>
      </header>

      <main className="demo-stage">
        <ReviewBoard
          key={`${presetId}-${resetKey}`}
          round={preset.round}
          target={preset.target}
          initialAnswers={{}}
          initialFeedback={[]}
          initialRevised={[]}
          submitted={submitted}
          theme={theme}
          layoutStorage={null}
          saveStatus={saveStatus}
          onAnswers={(next) => {
            setAnswers(next);
            setSubmitted(false);
          }}
          onFeedback={(nextFeedback) => {
            setFeedback(nextFeedback);
            if (nextFeedback.length > 0) {
              setPayloadOpen(true);
            }
          }}
          onSubmit={() => {
            setSubmitted(true);
            setPayloadOpen(true);
          }}
        />
      </main>

      {payloadOpen && (
        <div
          className="demo-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-json-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setPayloadOpen(false);
            }
          }}
        >
          <div className="demo-modal">
            <div className="demo-modal-head">
              <h2 id="demo-json-title">
                JSON returned to your AI agent ({payload.status})
              </h2>
              <div className="demo-controls">
                <button type="button" className="demo-btn" onClick={() => void copyPayload()}>
                  {copied ? 'Copied' : 'Copy JSON'}
                </button>
                <button type="button" className="demo-btn" onClick={() => setPayloadOpen(false)}>
                  Close
                </button>
              </div>
            </div>
            <p className="demo-modal-note">
              In real usage, <code>npx deciboard ask</code> or MCP <code>deciboard_present_round</code> prints this exact JSON to stdout so Claude Code, Cursor, or Codex continues implementing immediately.
            </p>
            <pre className="demo-json">{payloadJson}</pre>
          </div>
        </div>
      )}
    </div>
  );
}

const mount = document.getElementById('demo-root');
if (mount) {
  createRoot(mount).render(<DemoApp />);
}
