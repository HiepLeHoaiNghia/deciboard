# Narrow windows, text size and the language of the board

## Below 900 px

At `max-width: 899px` (the same limit in `layout/use-narrow.ts` and in the stylesheets) the board is a **column**: a toggle, the page, the sidebar.

- The page (or the diagram) is **behind a toggle that starts closed** (**Show page** / **Hide page**, the first Tab stop). Closed, the first card of the sidebar stays in view (a 1,175-character how-to still leaves it above 40% of the window: `test:how`). Open, the page is one block at the full width, **40% of the visible height** (`40dvh`, `40vh` where `dvh` is unknown) so the options below it stay in view, above the sidebar. The page can be shown as a device (a phone, a tablet, a size you drag): see [page-device.md](page-device.md). <!-- living-docs-exempt — this is the living doc itself -->
- **Show me** opens it by itself, since that is where Show me shows.
- The column of items (the item rail) and the splitter are left out; the sidebar lists every item. **The sidebar cannot be collapsed here**: it is the whole board, so a layout saved as collapsed (from a wide window, or tapped by mistake) is ignored, no rail is drawn, and the head with the width buttons and the collapse button is left out (`test:mobile` checks it at 390×844 by touch).
- Nothing scrolls sideways: measured at 820×1000, page closed and open, at each text size, in English and Vietnamese (`test:responsive`).
- **Heights follow the part of the screen that is visible.** On a phone `100vh` is the height with the browser's bars drawn away, so a box sized with it ends under them. The export dialog (80%) and the Share panel (70%) use `dvh` with `vh` as the fallback, as does the page the file board leaves above its bar. There is no `env(safe-area-inset-*)`: the board does not ask for `viewport-fit=cover`, so the browser already keeps it inside the safe area and the insets are 0. <!-- living-docs-exempt — this is the living doc itself -->
- **The offline page (`share --answerable`) has a bar at the foot** (what to do, and the download button). Its height is read again whenever it changes (a phone turned sideways, the text after Submit), the board ends above it, and the floating menu floats above it too (`--rbsa-h`). The bar takes the colours of the board (`theme.css` names it): it sits outside `.rb-root` and was transparent before. `standalone-smoke` checks it at 390×664 in Chromium and WebKit.

## Text size

The **Round** menu has **Small / Medium / Large**: 13, **14** (the default) and 16 px. It is remembered by the browser (`localStorage` key `deciboard.font`, not per round). A value that is not one of the three, or a browser that refuses storage, gives the default.

## Language of the board

A round may say `"language": "en"` or `"language": "vi"` (default `en`; anything else is refused by `validate`). The words of the interface (sidebar, cards, rails, stage, menus, export, the messages about loading and saving) come from a table per language: `src/board/i18n/messages-en.ts` is the source and `messages-vi.ts` has the same keys by type, so a missing translation does not build. `src/board/i18n/messages.spec.ts` also checks that no message is empty, that parameters are kept and that the Vietnamese is not a copy of the English. `no-literal-text.spec.ts` fails when a component writes a sentence instead of taking it from the table.

**Set `language` to match the round.** A round whose text is Vietnamese but has no `language` shows a board that mixes Vietnamese questions with English buttons. `validate`, `ask` and the MCP tool warn (`language-missing`, see [round-quality.md](round-quality.md)) when at least 5% of the letters of the round are Vietnamese-only letters and `language` is absent; `deciboard example` and the schema show the field.

**The status bar under the page** is always one line (the connection, what was just opened, the address); what does not fit ends in `…` and the whole text is in the tooltip, so the bar never takes height from the page.

**Copy for agent** writes the prompt in the language of the round. The paths, the item ids and the command `deciboard ask <round>` stay as they are; the reasons the agent receives are always the English values (only their labels on the board are translated).

**Not translated:** the text of the round (shown as written), text the page under review sends, the reason a save failed (it comes from the host), the problem sentences of the core (`conflicts with ...` in the export box), the messages of the CLI. The Vietnamese was written by the author of the code and has not been read by a native speaker.

To add a language: add a table with the keys of `messages-en.ts`, add its code to `LANGUAGES` in `src/core/round-schema.ts` and to `TABLES` in `src/board/i18n/tables.ts`, regenerate `schema/round.schema.json`.

## Focus

Every Tab stop, in the wide and in the narrow layout, is visible and has a ring of 2 px or more (`:focus-visible` of `.rb-root`): checked for 14 stops in each layout.
