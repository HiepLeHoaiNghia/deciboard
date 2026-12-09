<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc of the export. -->
# The decision record: Markdown and HTML

`review.json` is for an agent: ids, answers, labels, notes. It has no question text, no reason, no option that was not chosen and no diagram. The **decision record** is for a person: something to paste into a pull request or a ticket, or to send as one file.

## From the board

The **Export** button of the floating menu (the arrow pointing down) opens a dialog in the middle of the window, with the `review.json` box and these buttons (it used to be a section at the foot of the sidebar, far below a long round; it is one press away now, and whole at any window width):

- **Copy Markdown**: the record as Markdown, on the clipboard.
- **Download HTML**: one self-contained file, `decision-record.html`, made on the page (nothing is sent anywhere).

Both work for a round that is not finished (the record says so); `review.json` is still refused while two answers conflict or a note is missing.

## From the command line

```
deciboard export <round.json | history id> --format md|html [--section ID] [-o FILE] [--revision N]
```

- A **round file** is read with its `<round>.answers.json`; with no answers file every item is "not answered".
- A **history id** (`project/2026-11-10-round-id`, see [history.md](history.md)) exports the latest revision, or `--revision N`.
- `--section ID` keeps one group (its `id` in the round). An unknown id is an error that lists the groups.
- Without `-o` the document goes to stdout.

## What is in it

- **Header**: title, project, branch, agent, ticket, creation time (the `meta` of the round), the section if any, the status and how many items are answered.
- An **Incomplete** banner when the exported items still have unanswered ones, or answers that conflict or lack a required note, or a revision was asked for. The banner follows the *section*: a finished group of an unfinished round is not marked Incomplete. Unanswered items are listed in the banner and in the body.
- **Per item**: the question, the reason (`why`), **every** option with the chosen one marked `(chosen)` and the recommended one `(recommended)` (words, never colour alone), the note, when it was answered, and the diagram: inline SVG in HTML, a fenced block with its source in Markdown. The diagram is the one of the chosen option, else the one of the item.
- The words of the document follow `round.language` (`en`, `vi`).

## Safe to open and to send

- **HTML**: no `<script>`, no `<link>`, no `<iframe>`, no event handler, no `url(...)` except references to its own SVG markers, no web address (the SVG's namespace address is left out), no `fetch`. All the text of the round is escaped (`& < > " '`). Tests check each of these, and `test:export` opens the file in a real browser and counts the requests it makes (only its own file).
- **Markdown**: `& < >` become entities, so no raw tag survives; `\ ` * _ [ ] |` are backslash-escaped, so a note cannot make a link, emphasis or a table; a label of several lines is one line; a note of several lines is a quotation; the fence of a diagram is longer than any run of backticks in it.
- The escaping is written in `src/export/escape.ts`, not taken from `host/http-util.ts`: the board builds the same record in the browser and must not import host code.

## Limits

- The diagram in the HTML is the board's drawing at its natural size, in a box that scrolls sideways if it is wide. When several diagrams are in one file their marker ids repeat (they are the same definitions, so the drawing is unaffected, but the file is not valid HTML5 about duplicate ids).
- `deciboard history show` still prints its own plain Markdown record; `export` is the richer one.
