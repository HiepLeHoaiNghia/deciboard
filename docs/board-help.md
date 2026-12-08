# The how-to and the floating round menu

<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc for the feature. -->
A round's `how` text can be long (a real one was 1,175 characters). Shown in full at the top of the sidebar it pushed the first question below the fold: at 1440x900 the first card started at y = 730.

Now:

- **`how` is one line** with a **Show help** button. The full text is in the page the whole time; only the display is cut to a line. The button becomes **Hide help**; keyboard focus stays on it. The choice is remembered per browser, in the same `localStorage` entry as the sidebar width (an entry saved before this existed reads as folded).
- **The explanation of the divider is part of the help.** The line under the width buttons ("Drag the divider, or focus it and press the arrows, Home or End") shows only when the help is open.
- **Clear highlights, Load answers from a file, Clear answers and the text size** are a small **floating menu** (a toolbar of icons, each named when the pointer or the keyboard is on it) at the right edge of the page under review, beside the sidebar, under the row of tabs of the stage. They are always in sight: no menu to open first. Clear highlights and Clear answers are off when there is nothing to clear; Clear answers still asks for a second press. On a narrow window the menu floats at the bottom right corner, in a row. The text size opens its three sizes beside its button.
- **Pressing the chosen option again takes the decision back.** A radio cannot be unchecked by the browser, so the card does it: the answer of that item is cleared, the item is open again.
- **The highlight stays on its element.** The outline drawn on the page is looked at every frame while there is one (`src/page/outline-follow.ts`): when the window is resized, the layout reflows or the page moves the element by itself (a CSS animation, a menu that opens) the outline moves the same frame; its label is placed again once the element has been still for 40 ms. `pnpm run build` then `node e2e/follow-smoke.mjs` measures it in a real browser: the outline was 114 px off after a resize and 180 px off while the page slid the element, before; it is now within 1 px.

With a 1,175-character `how`, the first card now starts at 35% of the viewport height at 1440x900 and 34% at 820x1000 (`pnpm run test:how` checks that it is below 40% at both sizes, and that the help state survives a reload). Answers, the answers file and the export are not touched.
