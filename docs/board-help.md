# The how-to and the Round menu

A round's `how` text can be long (a real one was 1,175 characters). Shown in full at the top of the sidebar it pushed the first question below the fold: at 1440x900 the first card started at y = 730.

Now:

- **`how` is one line** with a **Show help** button. The full text is in the page the whole time; only the display is cut to a line. The button becomes **Hide help**; keyboard focus stays on it. The choice is remembered per browser, in the same `localStorage` entry as the sidebar width (an entry saved before this existed reads as folded).
- **The explanations are part of the help.** The line under the width buttons ("Drag the divider, or focus it and press the arrows, Home or End") and the explanation of the round actions show only when the help is open.
- **Clear highlights, Load answers from a file and Clear answers** are in a **Round** menu (a `<details>`) that starts closed and is not remembered.

With a 1,175-character `how`, the first card now starts at 35% of the viewport height at 1440x900 and 34% at 820x1000 (`pnpm run test:how` checks that it is below 40% at both sizes, and that the help state survives a reload). Answers, the answers file and the export are not touched.
