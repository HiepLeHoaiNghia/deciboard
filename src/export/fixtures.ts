import type { Answers, Round } from '../core/round-types';

const QUEUE = 'flow [LR]\nApp -> Queue: send\nQueue -> *Worker: consume';

/** Two groups, three items. One label holds a script tag and a double quote, on purpose. */
export const fixtureRound: Round = {
  id: 'export-fixture',
  title: 'Pick the platform',
  how: 'Choose one option for each question.',
  noPreference: 'No preference',
  groups: [
    { id: 'infra', label: 'Infrastructure', how: 'The parts that run in the background.' },
    { id: 'app', label: 'Application', how: 'The parts people see.' }
  ],
  conflicts: [],
  meta: { project: 'acme', branch: 'feat/login', agent: 'claude', ticket: 'GH-12', createdAt: '2026-11-09T10:00:00.000Z' },
  items: [
    {
      id: 'Q-1',
      group: 'infra',
      question: 'Which queue carries the retries?',
      why: 'Retries must survive a restart.',
      where: 'In the backend',
      example: 'A failed email is tried again.',
      onScreen: 'Nothing on the screen changes.',
      diagram: QUEUE,
      options: [
        { value: 'kafka', label: 'Kafka cluster', recommended: true },
        { value: 'sqs', label: 'Amazon SQS', diagram: 'flow [LR]\nApp -> SQS: send\nSQS -> Worker: poll' }
      ]
    },
    {
      id: 'Q-2',
      group: 'infra',
      question: 'Where do sessions live?',
      where: 'In the backend',
      example: 'A person stays signed in.',
      onScreen: 'Nothing on the screen changes.',
      options: [
        { value: 'redis', label: 'Redis' },
        { value: 'jwt', label: 'Stateless <script>alert("x")</script> tokens' }
      ]
    },
    {
      id: 'Q-3',
      group: 'app',
      question: 'Name the module?',
      where: 'In the app',
      example: 'The folder is called after it.',
      onScreen: 'Nothing on the screen changes.',
      options: [
        { value: 'x', label: 'Xylophone' },
        { value: 'y', label: 'Yak' }
      ]
    }
  ]
};

/** Q-1 and Q-2 answered, Q-3 not. */
export const fixtureAnswers: Answers = {
  'Q-1': { answer: 'sqs', note: 'Ops already runs the pager', timestamp: '2026-11-10T09:00:00.000Z' },
  'Q-2': { answer: 'jwt', note: 'Needs "care" with *stars* and _underscores_', timestamp: '2026-11-10T09:05:00.000Z' }
};

/** Every item answered, for a record that is complete. */
export const fixtureComplete: Answers = {
  ...fixtureAnswers,
  'Q-3': { answer: 'y', note: '', timestamp: '2026-11-10T09:10:00.000Z' }
};
