# Where a round comes from: `meta`

With several agents and projects running, a board titled "API style" does not say whose it is. A round can carry an optional `meta`:

```json
"meta": {
  "project": "acme",
  "agent": "claude",
  "repo": "acme",
  "branch": "feat/login",
  "ticket": "GH-12",
  "createdAt": "2026-11-09T10:00:00+07:00"
}
```

Every field is a non-empty string and optional; unknown fields are refused. `createdAt` is ISO 8601 with a zone. A round without `meta` is valid and behaves as before.

## What is filled in for you

When the board opens (`deciboard open`, `ask`, the MCP tool), three fields that the round does not already say are filled from the **working directory of the command**:

| Field | Value |
|---|---|
| `repo` | the folder name of the git root (not the remote URL, which can hold a token) |
| `branch` | the current branch; nothing on a detached head |
| `createdAt` | the moment the board opened |

`project`, `agent` and `ticket` are never guessed. Outside a git repository, or without `git`, `repo` and `branch` are simply left out.

The filled values exist **only in the copy the board serves** (`GET /__rb/round`). They are never written to the round file; a value written in the file always wins.

## Where it shows

The board header shows `project · branch · agent` under the title, only what is there (the repo stands in for a missing project). A long line is cut and its full text is the tooltip. The published JSON Schema (`deciboard schema`) includes `meta`.

`meta` can hold names you would not want in a screenshot: it is the text you wrote plus the repo folder name and branch.

## `supersedes`

`meta.supersedes` is the id of the round this one replaces. It changes nothing on the board; `deciboard history` marks the older round of the same project as superseded (see [audit-trail.md](audit-trail.md)).
