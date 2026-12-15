---
name: deciboard
description: Use when the person asks to decide between options, to compare approaches, or to mock a UI change, or names Deciboard. A task needs a choice between two or more technical options (system architecture, database schema, UI variants), or the person wants to see a UI change on their own page before it is built. Puts the options on a visual decision board and blocks until they answer, instead of asking multiple-choice questions in chat.
---

# Deciboard: decisions on a board, not in chat

## When to use it

Use it when there are **two or more real options** and the choice is the person's: an architecture trade-off, a database schema, a UI wording or layout.

Do not use it for facts you can look up, for choices you can reasonably make yourself, or for a yes/no confirmation of an action.

## The rules

- **Never ask a multiple-choice question in chat.** Put the options on the board.
- Present the round with the MCP tool `deciboard_present_round` when it is available: it blocks until the person answers and returns the decisions.
- Otherwise run **one blocking command**, `npx deciboard ask round.json` (below). It opens the board, waits, and prints the decisions as one JSON document on stdout.
- Do not continue implementing anything that depends on the decision until the decisions are back.
- Tell the person the board address (the `Board:` line on stderr, or the `url` in the result) in case no browser opened.

## If Deciboard is not set up

If `deciboard` / `npx deciboard` is missing or the MCP tool is not registered, Deciboard is not set up on this machine. Follow the **`deciboard-setup` skill** (installed next to this one): it installs Deciboard (from npm or GitHub source), checks, tells the person what it will write, asks once, applies, and reports; it never changes what they already have. Do not turn the decision into a chat question meanwhile: tell the person in one sentence what is missing.

## The flow: example, edit, ask

```sh
npx deciboard example architecture > round.json   # or: database, ui
```

Edit `round.json` for your decision: your question, your options, your diagram. Then check it. Fix every finding; there must be no warning:

```sh
npx deciboard validate round.json --strict
npx deciboard ask round.json
```

The three starters are real rounds that the quality checks accept: copy their shape and change the content.

| Kind | Use it for | Needs |
|---|---|---|
| `architecture` | components, libraries, protocols | a `diagram` (`flow`) |
| `database` | tables, keys, relations | a `diagram` (`er`) |
| `ui` | wording, layout, colour, a component on a page | the real page (`ask --target`), a `target` selector and `ops` per option |

## A UI decision goes on the real page

When the choice is about how a **page** looks or reads, show it on the person's own app, and do it **without being asked**. A diagram or a page you made up is not a mock: the person chooses between things that do not look like their product.

1. Find the address of the running app (the dev server in `package.json`, the README, or a process that is already listening). Start it if it is not running. If you cannot, say so to the person in one sentence; do not draw a diagram instead.
2. Read the component in the app source and take the **real** selectors from it (class, id, `data-testid`). A selector you guessed matches nothing and the option shows no change.
3. Give every option `ops` on those selectors: `setText`, `setAttr`, `addClass`, `removeClass`, `hide`, `show`. To add something the page does not have yet (a banner, a button), use `insert`: `{ "op": "insert", "selector": ".product-list", "where": "before", "html": "<div class=\"promo\">Free shipping</div>" }` (`where` is `before`, `after`, `prepend` or `append`). `replaceWith` swaps a real element for HTML you wrote, so it is the least faithful of them: prefer the others.
4. Present it with the address of the app (the MCP tool takes `target`):

```sh
npx deciboard ask round.json --target http://localhost:5173
```

A page behind a login shows its login page to the board. Give the board a dev session or token (never a real person's): `--cookie "sid=<dev session>"` (server-side only, safe for HttpOnly SSR sessions) and `--header "Authorization: Bearer <dev token>"` (the MCP tool takes `cookie` and `headers`). For a client-side SPA that reads auth cookies from `document.cookie`, use opt-in `--inject-cookie "jwt=<dev token>"` (MCP `injectCookie`), which emits `Set-Cookie` on proxied HTML responses and forwards upstream; prefer `--cookie` for HttpOnly sessions. None of these are written to the answers or the history. A secret on the command line shows in the process list, so use a short-lived one. If the screen also needs a state you cannot reach by an address (a modal that is open), tell the person in one sentence which screen the mock is on.

Architecture and database decisions keep their diagram. `ask` warns `[no-target]` when a `ui` item has no `--target`, and `validate --strict` warns `ui-without-mock` when no option of a `ui` item changes the page. After the person answers, the result lists `unmatched`: the selectors of your round that found no element on the real page, with their item and option (see below).

Say how faithful the picture is: `"fidelity": "real"` (on the item, or on the round for all of them) when you present on the running app with `--target`; `"sketch"` when it is an approximation you drew (the board then tells the person it is not the app, and `ask` does not warn `[no-target]` for it). `validate` warns `fidelity-missing` for a `ui` item that says neither. <!-- living-docs-exempt — this is the living doc itself -->

A state of a single-page app with no address (the result of a search, a tab opened by a click) cannot be reached by `state`: give the item `steps`, `[{"type": "input[type=text]", "text": "giao hang"}, {"click": "aside button:nth-of-type(2)"}]` (at most 10; each acts on the first match; done once per page load, before the item's `ops` apply). They act on the app like a person, so present on a dev server with dev data. A step selector that finds nothing comes back in `unmatched` with `"kind": "step"`. See `docs/item-steps.md`. <!-- plan-exempt — a small part of issue 15. living-docs-exempt — this is the living doc itself -->

### Three things are called "target": do not mix them

| Where | What it is | Example |
|---|---|---|
| `--target <url>` on the command (MCP tool: `target`) | the **address of the running app**, given once for the whole round | `--target http://localhost:5173` |
| `target` on an **item** | a **CSS selector** on that page: the place Show me outlines. A `ui` item needs it | `"target": ".product-list"` |
| `state` on an item, `preview.state` on an option, `preview.url` on an option | **another state of the same page**: a route or a query (`state`, `preview.state`), or another address (`preview.url`). Not a selector | `"state": "?tab=orders"` |

A selector goes in the item `target`, an address only in `--target`. A selector given to `--target` is refused at once ("is not a URL"). An address written in the item `target` is **not** refused: `validate` says the round is valid, although an address is not a selector and cannot match an element. So check the item `target` yourself: it must be a selector, never a URL.

**A `ui` round is on the real page even when another skill or habit says "wireframe first".** A drawing you made of the page is not the page: the person would choose between things that do not look like their product, and the board does not mark the difference. If the app cannot be reached, tell the person in one sentence and stop; do not draw a stand-in. A wireframe is for a decision about structure before there is any page, and then the item is `architecture`, not `ui`.

## A good round

- At most **12 items** in a round; split a longer one or decide the small ones yourself.
- **Two or more options** per item, **exactly one** marked `recommended`, with different labels.
- A short `why` (under about 600 characters) and a one-line `summary` (up to 160). Put the long reasoning in `example` or `where`, not in `why`.
- A `diagram` on every `architecture` and `database` item: a person decides faster from a picture.
- **A `diagram` on every option too** (the picture after choosing it; the item `diagram` is the shared or current picture). Then the board offers **Compare options**, which marks what differs: for a logging choice, the `winston` option adds a `Transport` node that `pino` lacks, and the board shows `+ Transport`. `validate --strict` warns `option-without-diagram` when fewer than 2 options have one. `npx deciboard example architecture` shows it.
- **Short labels:** an option `label` up to 70 characters (the name and the one fact that sets it apart), an edge label in a diagram up to 30 (`query with full fields`, not a sentence). `validate --strict` warns `option-label-too-long` and `edge-label-too-long`.
- Write the round in the language of the person: `"language": "en"` or `"vi"` sets the words of the board.
- The shape of a round: `npx deciboard schema`.

## Reading the result

`ask` prints `status`, `url`, `roundId`, `title`, `decisions`, `answered` and `total` on stdout. When the board loaded the page under review it also prints `selectorsChecked` and `unmatched`, the selectors that found no element (`{ "item": "UI-1", "option": "b", "selector": ".btn-primary", "kind": "op" }`; `kind` is `op` for an operation of an option, `target` for the `target` of the item). An empty `unmatched` says every selector matched; no `unmatched` at all says the board never saw the page. **If `unmatched` is not empty, that option changed nothing on the page: fix those selectors from the app source and present the round again before implementing.** Exit codes:

- 0 answered. Use the decisions.
- 1 the round was refused or could not be read: read the message, fix the file.
- 2 bad arguments.
- 3 timed out: the decisions made so far are in the JSON.
- 4 the round is already answered, or a request to revise nothing has acted on. Ask the person in one short sentence: keep the old answers (`--reuse`) or ask again (`--fresh`, which keeps the old file under a new name). Never assume.
- 5 another `ask` is already waiting on this round.
- 6 the person sent change requests (`status: "revision-requested"`): build NOTHING yet, even for items marked `decided`. Change only the items in `feedback` (reasons and note may be empty), keep every other item and item id, and present the round again. Each decision has an `intent`: `decided` (build on it), `decided-with-note` (build on it and apply its `note`, which is binding), `change-requested`.

```sh
npx deciboard ask round.json --reuse
npx deciboard ask round.json --fresh
```

An `insert` adds its html to **every** element its selector matches. When one matched more than one, the result also has `multiple`: `{ "item": "UI-2", "option": "c", "selector": ".row", "matched": 3 }`, so the person saw 3 copies. Narrow the selector (`.row:first-child`, an id) when you meant one, then present again; if every match really should get a copy, ignore it. No `multiple` says no insert matched many. <!-- plan-exempt — a small part of issue 15. living-docs-exempt — this is the living doc itself -->

## Other commands

```sh
npx deciboard open round.json --target http://127.0.0.1:3000/page.html   # a page under review beside the board
npx deciboard history --search "queue"          # decisions kept when a round was answered
npx deciboard export round.json --format md     # a decision record to read (md or html)
npx deciboard share round.json                  # a read-only HTML snapshot to send as a file
npx deciboard enable                            # write these rules into CLAUDE.md, AGENTS.md and .cursor/rules
```

`share` makes a file. It publishes nothing unless you add `--gist` and the person confirms. Never expose the live board on your own: it accepts answers. Only pass `--public-url` / `--public-frame-url` (MCP: `publicUrl` / `publicFrameUrl`) when the person explicitly asks to share through a tunnel or reverse proxy they control.

`shoot` takes pictures of each `ui` option as a device shows the page: `npx deciboard shoot round.json --target <url> --device "iPhone 13" --write` (then `ask` as usual). Only when the person asks for the phone view and Playwright is already in their project; it never installs it, and the pictures are still ones, not a phone. See `docs/page-device.md`. <!-- plan-exempt — issue 39. living-docs-exempt — the living doc itself -->

## Sharing with someone outside this machine (a PM)

Only when the person asks. Pick by what the round holds, and tell the person which one you chose and why:

1. **The round has a live page under review** (an item with `ops` or `target`, board opened with `--target`): `npx deciboard ask round.json --target <url> --share`. It starts a tunnel and prints a `Share:` link (view only, 7 days) for the person to send.
2. **`--share` ends with "Cloudflare is limiting quick tunnels … (HTTP 429)"**: Cloudflare limits how many tunnels one network address may open. It is not a bug and a retry at once does not help. Tell the person; then either wait a few minutes and run it once more, or, **if no item shows a live page**, use the next one.
3. **No live page, or no tunnel wanted**: `npx deciboard share round.json --answerable` writes one HTML file (`round.answerable.html`). The person sends that file to the other person, who opens it from their disk (no internet, no account), presses Submit and sends back `<round id>.reply.json`. Then run `npx deciboard receive <reply.json> round.json` and read the decisions with `npx deciboard ask round.json --reuse`. Do not run `ask` for that round while you wait for the reply: it would open a board nobody answers.

`share --answerable` names the items that need a live page: for those the file shows only the question and options, so use option 1 for them. Never start a tunnel without being asked.

## Install this skill

```sh
npx deciboard skill install
```

This writes `SKILL.md` into `.claude/skills/deciboard/` and `.agents/skills/deciboard/` of the current folder (`--global` for your home folder). Cursor and Aider do not read skills: use `npx deciboard enable` for them.

<!-- plan-exempt — wording of one skill section, no code. living-docs-exempt — this file is its own doc. -->
