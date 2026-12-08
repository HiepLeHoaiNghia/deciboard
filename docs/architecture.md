<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc for the feature. -->
# How the board is built

The board (`src/board/`) is a set of **units**. A unit is a folder with an `index.ts`; the `index.ts` is the only door. `src/board/components.spec.ts` fails when this stops being true.

| Unit | Draws | Owns |
|---|---|---|
| `stage/` | the diagram, the picture, the page frame or a hint, and the footer under them | `StageModel`; `stageModelOf` decides what is shown |
| `item-card/` | one decision: question, options, note, flags | nothing: props in, callbacks out |
| `item-actions/` | on a card: the verdict bar (Decided, Decided + note, Request change), reasons as chips, **Copy for agent**, and the badge of each decision; the Revised mark | nothing (the board keeps the requests: `use-feedback.ts`) |
| `sidebar/` | the title, `meta` line, progress, width control, groups of cards, export | wiring the cards' callbacks to the store |
| `overview-rail/` | the collapsed sidebar (a thin rail of buttons) and the **item rail**: every item with a status, the count, the filter and `j`/`k` | `useItemRail`: which item is current |
| `round-actions/` | clear highlights, load answers, clear answers | nothing (calls the store) |
| `export-panel/` | the `review.json` box and its buttons | nothing |
| `layout/` | the splitter, the width and collapsed state, scroll memory, focus after collapse | what is remembered in `localStorage` |
| `i18n/` | nothing: the table of words per language (`messages-en.ts`, `messages-vi.ts`) and `useMessages()` | the language of the round, see [responsive-language.md](responsive-language.md) |
| `shared/` | icons and the classes two or more units use (buttons, `rb-muted`, `rb-row`, ...) | nothing |

`review-board.tsx` (at most 120 lines) draws `board-view.tsx` inside the words of the round; `board-view.tsx` composes the units. State lives outside them: `use-board.ts` (the store, the frame, the page report), `sync.ts` (saving answers), `wire.ts` (messages to the page).

## Who may import whom

```
review-board ──► stage, sidebar, overview-rail, layout
sidebar      ──► item-card, item-actions, round-actions, export-panel, layout
every unit   ──► shared, i18n
```

- Only through the other unit's `index.ts` (`'../item-card'`, never `'../item-card/item-card'`).
- No unit imports `review-board` or `use-board`.
- `item-card` does not import the store or the stage; `stage` does not import `item-card`.

## Styles

Each unit has its own stylesheet, imported by `board.css` (which also holds the root rules). A rule may name only:

- classes that the unit's own markup uses,
- classes in `shared/shared.css`,
- `.rb-root`, the board root (for states such as `.rb-root[data-dragging] .rb-frame`).

A class that two units use must be styled in `shared/shared.css`. Classes are not renamed per unit: `rb-item`, `rb-sidebar` and the rest are the names the end-to-end tests and the page script already use.

## Adding a component

1. Make `src/board/<name>/` with `<name>.tsx`, `<name>.css`, `index.ts` and a `<name>.spec.tsx` that renders it alone with fake props (`fake-store.ts` has a fake store).
2. Add the unit and the units it may import to `DEPENDS` in `components.spec.ts`.
3. Import its stylesheet in `board.css`.
4. Keep the component presentational: data in through props, changes out through callbacks. Put the decision of *what* to show in a pure function beside it (see `stage/stage-model.ts`) and test that function without React.
