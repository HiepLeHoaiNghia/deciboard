# Round quality rules

A round can be valid for the schema and still be a bad round: a `why` of 900 characters, two options with the same label, three options all marked "Recommended". A reminder in a prompt does not stop an agent from writing it again. A check does.

```
deciboard validate round.json            # schema first, then the quality findings
deciboard validate round.json --strict   # exit 1 when there is any finding
deciboard validate --list-rules          # the rules and their level
```

`deciboard ask` and the MCP tool `deciboard_present_round` run the same rules before they build a board.

`ask` and the MCP tool also warn `rules-outdated` when a rule file of the project folder (`CLAUDE.md`, `AGENTS.md`, `.cursor/rules/deciboard.mdc`) holds a Deciboard rule that differs from the one this package writes: an agent that follows the old text does not know what the newer rule asks. The fix is `npx deciboard enable` in that project; it replaces only the managed block. A file with no managed block is never listed, and the global files (`~/.claude/CLAUDE.md`) are not checked.

## Levels

- **Warning** (every rule today): printed with its fix; it never changes an exit code, except under `validate --strict`. `ask` prints `Warning:` lines on stderr; the MCP tool writes them to the log. The result JSON does not change.
- **Error**: a rule is promoted to an error only after it has caught the same mistake **at least twice** (record both cases below). Then `ask` exits `1` and the MCP tool returns `isError`, both listing **every** violation with its fix, and no board is built. The list is `PROMOTED_RULES` in `src/core/lint-promoted.ts`; it is empty.
- `open` and `open --wait` do not enforce the rules; `validate` shows them.

## The rules

| Id | Fires when | Fix |
|---|---|---|
| `why-too-long` | `why` has more than 600 characters (`String.length`) | keep the one reason that decides the choice; the rest goes in a preview or a diagram |
| `summary-too-long` | `summary` has more than 160 characters | shorten it to one sentence; move detail into `why` or `example` (see [item-summary.md](item-summary.md)) |
| `no-diagram` | an `architecture` or `database` item has no `diagram` | add a flow or ER diagram of what the choice changes |
| `option-without-diagram` | an `architecture` or `database` item has 2 or more options and fewer than 2 of them have a `diagram` | give every option its own `diagram` (the picture after choosing it); the board's **Compare options** then marks what differs. See [diagram-compare.md](diagram-compare.md) |
| `option-label-too-long` | an option `label` has more than 70 characters | keep the name and the one fact that sets it apart (`GraphQL (client picks fields per query)`); move the rest into `example` or a preview |
| `edge-label-too-long` | a label on a diagram edge (`A -> B: label`) has more than 30 characters, on the item diagram or on an option diagram | name the edge in a few words (`query with full fields`); a long label widens the whole diagram |
| `duplicate-option-label` | two options of one item have the same label (case and edge spaces ignored) | give each option its own label |
| `many-recommended` | more than one option of an item has `recommended: true` | recommend one, or none |
| `single-option` | an item has fewer than 2 options | add the alternative, or decide it yourself and leave it out |
| `too-many-items` | the round has more than 12 items | split the round |
| `language-missing` | `language` is not set and at least 5% of the letters of the round are Vietnamese-only letters (`đ`, `ơ`, `ư`, tone marks) | add `"language": "vi"`; without it the buttons and labels of the board stay English beside Vietnamese questions |
| `ui-without-mock` | a `ui` item has no option with `ops` or a `preview` | give each option `ops` on selectors of the real page and present with `--target <the running app>`; a diagram is not a mock of a page |
| `same-ops` | two options of an item have the same `ops` and the same `preview` (the keys of an operation in another order are the same operation); options that change nothing are not compared, that is `ui-without-mock` | give each option its own `ops` or `preview`, or merge the two options; otherwise choosing between them shows the person no difference. One finding per item, for the first repeat. <!-- living-docs-exempt — this is the living doc itself --> |
| `dropped-html` | the `html` of an `insert` or `replaceWith` has an element the page removes with what is inside it: `script`, `style`, `iframe`, `link`, `meta`, `object`, `embed`, `base`, `template`, `video`, `audio`, `canvas`, `use`, `image`... (the list is `src/core/ops-html.ts`, the same one the page uses) | keep to elements that show something; to restyle, switch a class the app has with `addClass` / `removeClass`, or `setAttr` on `style`. One finding per op, naming the elements. A `setText` that mentions `<style>` as text is not touched. <!-- living-docs-exempt — this is the living doc itself --> |
| `fidelity-missing` | a `ui` item (not `"target": "none"`) has no `fidelity`, and the round has none either | set `"fidelity": "real"` on the item or the round when you present it with `--target` on the running app, or `"sketch"` when the picture is an approximation (markup you made up, a mock page). The board shows a line "A sketch, not the real app: the final look can differ." on every item whose fidelity is `sketch` (the item says first, then the round); `real` shows nothing. A `sketch` is not told `[no-target]` when there is no `--target`, because it does not claim to be the app. A warning only, never a refusal. <!-- living-docs-exempt — this is the living doc itself --> |

Not a rule of `validate` (it does not know the page): `ask`, `open` and the MCP tool also warn `[no-target]` when a `ui` item names a selector (and is not `"target": "none"`), or an option has `preview.url` or `preview.state`, and the round is presented with no `--target`. The `ui` case comes first and says to start the dev server and run with `--target <address of the running app>`.

Not built yet: an exception for an item that is only a confirmation (no field marks one yet, and no round in the repo has a one-option item).

The thresholds are starting points. Measured on a real 10-item round: `why` 468 to 977 characters, so `why-too-long` fires on it. Every round in the repo passes all rules except two 17-item fixtures (`examples/r3-tier1.json`, `src/core/fixtures/r3.json`), which are large on purpose and carry only `too-many-items`.

## Cases caught (needed before a rule becomes an error)

| Rule | Case 1 | Case 2 |
|---|---|---|
| all | none recorded yet | none recorded yet |

## Starter rounds: the rounds an agent copies obey the rules

Agents copy what they find, so every round we ship is a template. `deciboard example [architecture|database|ui]` prints a small round for that kind that the quality checks have **nothing to say about**: two options, exactly one recommended, one short `why`, a diagram where the kind needs one, and for `ui` the place on the page (`target`) and what each option does to it (`ops`). The rule files that `deciboard enable` writes say: start from `deciboard example <kind>`, edit it, check it with `validate --strict`, then `deciboard ask`.

- Tests: each starter is valid and finding-free (`starters.spec.ts`); `ask` accepts each one end to end (`pnpm run test:starters`); no starter is about the topic of an evaluation scenario, so a measurement is not answered by the example.
- **Every round in `examples/` and `e2e/fixtures/` must pass `validate --strict`**, and a test scans both folders so a new one cannot slip in (`examples-rules.spec.ts`). The 17-item `examples/r3-tier1.json`, which could not, was removed; the fixture `src/core/fixtures/r3.json` stays as the one large round of the test suite (it carries exactly the `too-many-items` finding on purpose).
- The numbers of the compliance measurement (`docs/agent-eval.md`) were taken before the rule text of #9 and of this change; they have not been repeated.
