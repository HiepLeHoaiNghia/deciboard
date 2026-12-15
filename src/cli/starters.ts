import type { Round } from '../core/round-types';

/**
 * Small valid rounds, one per kind of decision, that the quality rules have nothing to say about: two options, exactly one recommended,
 * one short reason, a diagram where the kind needs one, and for `ui` the place on the page and what each option does to it. Their topics
 * are none of the evaluation scenarios, so a measurement is not answered by the example. An agent that has one in front of it copies its
 * shape instead of reading the schema and the package code first.
 */
export const KINDS = ['architecture', 'database', 'ui'] as const;
export type Kind = (typeof KINDS)[number];

const round = (id: string, title: string, group: { id: string; label: string; how: string }, item: Round['items'][number]): Round => ({
  id,
  title,
  how: 'Choose one option.',
  noPreference: 'No preference (the agent decides)',
  groups: [group],
  language: 'en',
  conflicts: [],
  items: [item]
});

export const STARTERS: Record<Kind, Round> = {
  architecture: round('logging', 'Pick a logging library', { id: 'log', label: '1. Logging', how: 'Choose the library for the service.' }, {
    id: 'LOG-1',
    kind: 'architecture',
    group: 'log',
    question: 'Which logging library should the service use?',
    why: 'The service must emit structured logs that the platform can index.',
    where: 'The shared logger module used by every request handler.',
    example: 'pino writes one JSON line per event; winston formats through pluggable transports.',
    onScreen: 'Two options; the recommended one is marked.',
    diagram: 'flow [LR]\nHandler -> Logger: emit event\nLogger -> *Sink: write one JSON line',
    options: [
      { value: 'pino', label: 'pino (fast, JSON by default)', recommended: true, diagram: 'flow [LR]\nHandler -> Logger: emit event\nLogger -> *Sink: write one JSON line' },
      { value: 'winston', label: 'winston (flexible transports, slower)', diagram: 'flow [LR]\nHandler -> Logger: emit event\nLogger -> Transport: format\nTransport -> *Sink: write one JSON line' }
    ]
  }),
  database: round('audit-key', 'Pick the key of the audit log', { id: 'audit', label: '1. Audit log', how: 'Choose how a row is identified.' }, {
    id: 'AUD-1',
    kind: 'database',
    group: 'audit',
    question: 'Which key should identify a row of the audit log?',
    why: 'Several services write rows, and people read the newest first.',
    where: 'The primary key of the audit_log table.',
    example: 'A bigint grows by one per row; a uuid can be made by any service without asking the database.',
    onScreen: 'Two options; the recommended one is marked.',
    diagram: 'er [LR]\nActor:\n  - id [uuid] [PK]\n  - name [varchar]\nAuditLog:\n  - id [bigint] [PK]\n  - actor_id [uuid] [FK]\n  - at [timestamp]\nActor 1--* AuditLog: causes',
    options: [
      { value: 'bigint', label: 'bigint (compact, grows with time)', recommended: true, diagram: 'er [LR]\nActor:\n  - id [uuid] [PK]\n  - name [varchar]\nAuditLog:\n  - id [bigint] [PK]\n  - actor_id [uuid] [FK]\n  - at [timestamp]\nActor 1--* AuditLog: causes' },
      { value: 'uuid', label: 'uuid (made anywhere, larger)', diagram: 'er [LR]\nActor:\n  - id [uuid] [PK]\n  - name [varchar]\nAuditLog:\n  - id [uuid] [PK]\n  - actor_id [uuid] [FK]\n  - at [timestamp]\nActor 1--* AuditLog: causes' }
    ]
  }),
  ui: round('page-title', 'Pick the page title', { id: 'page', label: '1. Page', how: 'Choose how the title reads.' }, {
    id: 'UI-1',
    kind: 'ui',
    fidelity: 'real', // plan-exempt — a small part of issue 15. living-docs-exempt — starter data: it is presented with --target on the app
    group: 'page',
    question: 'How should the page title read?',
    why: 'People scan the title first, so it should say what the page is for.',
    where: 'The heading at the top of the page.',
    example: 'A short title fits a narrow window; a descriptive one tells a new visitor more.',
    onScreen: 'The heading changes to the chosen wording.',
    target: '.page-title',
    options: [
      { value: 'short', label: 'Short: Reports', recommended: true, ops: [{ op: 'setText', selector: '.page-title', text: 'Reports' }] },
      { value: 'long', label: 'Descriptive: Quarterly usage reports', ops: [{ op: 'setText', selector: '.page-title', text: 'Quarterly usage reports' }] }
    ]
  })
};

export const starterJson = (kind: Kind = 'architecture'): string => JSON.stringify(STARTERS[kind], null, 2);
