# Pick the platform

- Project: acme
- Branch: feat/login
- Agent: claude
- Ticket: GH-12
- Created: 2026-11-09T10:00:00.000Z
- Status: in-progress (2 of 3 answered)

> **Incomplete** — 2 of 3 answered. Not answered: Q-3.

## Infrastructure

### Q-1 · Which queue carries the retries?

Why: Retries must survive a restart.

- Kafka cluster (recommended)
- **Amazon SQS** (chosen)

Answered: 2026-11-10T09:00:00.000Z

Note: Ops already runs the pager

Diagram:

```deciboard-diagram
flow [LR]
App -> SQS: send
SQS -> Worker: poll
```

### Q-2 · Where do sessions live?

- Redis
- **Stateless &lt;script&gt;alert("x")&lt;/script&gt; tokens** (chosen)

Answered: 2026-11-10T09:05:00.000Z

Note: Needs "care" with \*stars\* and \_underscores\_

## Application

### Q-3 · Name the module?

- Xylophone
- Yak

Not answered.
