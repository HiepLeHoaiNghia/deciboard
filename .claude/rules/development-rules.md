---
id: review-board-development-rules
type: convention
status: active
tags: [rules, development, conventions, agent-workstation]
---

# Development Rules — Review Board

## 1. Coding Principles
- **Surgical Edits:** Only edit files and lines required for the current task. Never reformat, reorder, or restyle untouched legacy code.
- **Pure Core Isolation:** Code inside `src/core/` must remain pure TypeScript. Never import React, DOM, or Node.js runtime APIs into `src/core/`.
- **Zero Heavy Backend:** Do not add express/fastify or external database daemons. Always use native `node:http` for the ephemeral host.

## 2. Commit & PR Standards
- Follow Conventional Commits: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`.
- Scope commits atomicity: 1 logical intent per commit.
- Every PR must verify:
  1. `pnpm run typecheck`
  2. `pnpm run test`
  3. `pnpm run build`

## 3. Human Approval Gate
- Never execute destructive actions (`git push --force`, deleting branches) without explicit user authorization.
