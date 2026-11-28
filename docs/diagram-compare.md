# Diagrams: fitting the stage, and comparing two options

## Fit

A diagram is drawn at its natural size (`width` and `height` in px, no `max-width`) and then **enlarged to fill the stage**: the scale is
the tighter of `frame width / diagram width` and `frame height / diagram height`, from 1 to 3 (`src/render/fit.ts`, `fitScale`).

- It is **never drawn below 1:1** in the stage, except in Compare (below). Every text in the SVG is 11 units or more, so every label is 11 px or more on screen. A diagram that does
  not fit is panned (drag) or zoomed (`+`, `-`, reset); zooming out stops at 1:1.
- The frame is measured with a `ResizeObserver`; until it is measured the scale is 1.
- A **tall** diagram (a flow top to bottom) fills the height: 82% of a 900 px stage in the smoke test. A **wide** one (the 904-unit-wide
  `ARCH-1` of the dogfood round, left to right) is limited by the width of the stage, so at 1440×900 it is 256 px high (28%) and is panned
  sideways. That is the price of never shrinking a label; it is not hidden by the check.
- The stage no longer repeats the question above the diagram (the sidebar already shows it); the line `Live Architecture & Data Flow · <id>` stays.

## Compare

When two or more options of an item have a `diagram`, a **Compare options** button shows next to that line. It opens two diagrams side by side,
one choice box for each (the first two options that have a diagram are chosen at first), a summary line (`2 added, 0 removed, 2 changed` or
`No difference`) and a legend.

**Fit in Compare.** Two diagrams must fit one stage, so a diagram there may be shrunk to **75%** (`COMPARE_MIN_FIT`; the smallest label is then about 8 px instead of 11 px) and is centred when it is narrower than its pane. **While a diagram Compare is open the sidebar narrows** to the share of the "wide page" preset (22% of the window, at least 320 px; `compareWidth`), so the stage gets about 1000 px at a window of 1440: a flow of four nodes fits whole. The width the person chose is not changed: it is back when Compare closes, and the sidebar is never made wider than the person has it. When the stage is under 1500 px wide the two diagrams **stack** (A above B) so each gets the whole width; wider, they stay side by side. A diagram still wider than its pane after that is panned. The mock compare (two pages) is neither stacked nor narrows the sidebar: a page needs its width.

**How to get it.** Give every option its own `diagram`: the picture after choosing it. The item `diagram` is the shared or current picture; it does not take part in the comparison. `deciboard example architecture` and `example database` show it, and `validate --strict` warns `option-without-diagram` when fewer than 2 options of an `architecture` or `database` item have one.

| Mark | Meaning (B compared with A) | Where |
| --- | --- | --- |
| `+` green | only in B | on the node, or under the edge label, in B |
| `−` red | only in A | in A |
| `~` amber | in both, but different | in both |

Colour is never the only signal: each mark is a badge with its symbol and a `<title>` with the word.

**What counts as the same.** Nodes by `id`; edges by `from->to`. A node is *changed* when its label, sublabel, type tag or shape differs; an
edge when its label, its dashed style or its accent differs. The order of the lines does not matter (`src/render/compare.ts`, `compareDiagrams`).
If a diagram does not parse, the summary says which side and why.

## Accent edge (`=>`)

`A => B: label` draws that edge in the accent colour and animates it (the Trace Motion), whether or not a node is selected; `A -> B` is a plain edge and `A --> B` a dashed one. An edge touching the selected node is animated too. `=>` works with fan-out (`A => B & C`) and in an `er` diagram. A `=>` after the first arrow of a line (for example inside a label) is only text. Nothing else about the DSL changes: a diagram that never uses `=>` is drawn as before.

## The page as a second view (Mock tab)

An item can have a `diagram` **and** a page to look at (the board was opened with `--target`, and options may carry `preview.url`). The stage then shows two tabs, **Diagram** and **Mock**; the diagram is the first view and the tab last chosen is kept from item to item. The Mock tab is the page under review in its frame, with its footer, and it follows the chosen option (`preview.url`) as before. Without `--target` there is no Mock tab.

**Compare options** works on whichever tab is open. On the Mock tab it needs two options with `preview.url` and puts those two pages side by side, each under the label of its option, with a choice box for each side. The pages are shown as they are (no page script runs in them).

**The stage follows the item you are working on.** Choosing an option of an item, pressing Show me on it, or stepping to it in the item rail (or with `j`/`k`) moves the stage to that item. Before, only Show me did, so the stage could show item 1 while you answered item 2.

`deciboard ask`, `open` and the MCP tool print `Warning: [no-target] …` when an option has `preview.url` or `preview.state` and there is no `--target`: the board would have no page to show it on.

## Check

`pnpm test` (K1–K7 `compare.spec.ts`, F1 `fit.spec.ts`, G1/G2 `editorial-layout.spec.ts`, D1 `diagram-component.spec.tsx`,
S1/S2 `stage.spec.tsx`, S2/S3/V2 `compare-view.spec.tsx`) and `pnpm run test:diagram` (a browser at 1440×900: height, smallest label, no repeated
question, two diagrams and marks).
