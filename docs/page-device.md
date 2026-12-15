<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc of the device list above the page under review. -->
# The device the page under review is shown as

A UI decision is judged on the person's own page, in a frame next to the sidebar. A page often looks different on a phone, so the frame has a **Device** list above it. The page itself is not touched: only the box around it changes.

## The list

| Entry | The page sees a screen of |
|---|---|
| **Fit the stage** (default) | the width and height of the stage, as the board always did |
| iPhone SE | 375 × 667 |
| iPhone 13 | 390 × 664 |
| Pixel 7 | 412 × 839 |
| iPad | 810 × 1080 |
| Laptop | 1280 × 720 |
| **Responsive** | a size the person sets, below |

The page gets the device's own width **and height**, so a page that uses `100vh` sees the screen's height. It is drawn scaled down to the width of the stage (never up), inside an 8 px edge like the body of the device, and the stage scrolls when the device is taller than it. Choosing a device never loads the page again, and an option that was chosen keeps its effect.

Next to the list, while a device is on:

- **↻ Rotate** holds a listed device sideways (iPad 810 × 1080 becomes 1080 × 810); on Responsive it swaps the width and the height.
- **Shown at 72%** is the scale the page is drawn at, so the person knows the text is smaller than real.
- **ⓘ About** opens a note that only the screen size changes. It is closed at first and works by tap.

## Responsive

Choosing **Responsive** starts from the screen that was on (iPad, then Responsive: 810 × 1080), and the size is set in two ways:

- **Two number boxes**, width × height, from 120 to 2560. What is typed is kept as typed until it is a whole number inside the limits, so `320` can be typed through `3` and `32`; leaving a box puts the real value back.
- **Drag the right edge, the bottom edge or the corner** of the device. A move of the pointer is that many pixels on screen divided by the scale, so the edge follows the pointer; the scale of the moment the drag began is kept during it, because a page wider than the stage is fitted again as its size changes and the edge would run ahead of the pointer.

The device and the size last from item to item and are not saved: a new visit starts at "Fit the stage".

## What it does not do

Only the **size** changes. The page still sees the touch support, pixel density and user agent of the screen it is on (measured on the same page: `maxTouchPoints` 0, pixel ratio 1 and a Mac user agent in the frame, against 1, 3 and an iPhone agent in an iPhone 13 emulation of a browser). A page that styles for touch (`@media (hover: none)`), reads the user agent, serves images by pixel ratio or uses safe-area insets will not show that here. For an answer that needs it exact, open the link on a real phone, or take pictures as a device shows the page (below). <!-- living-docs-exempt — this is the living doc itself -->

## Pictures as a device shows the page: `deciboard shoot`

```sh
npx deciboard shoot round.json --target http://localhost:3000 --device "iPhone 13" --write
```

For every option of every `ui` item that has `ops`, it loads the page under review in a headless browser **as that Playwright device** (engine, user agent, pixel ratio, touch, `isMobile`), does the item's `steps`, applies the option's `ops`, and saves a PNG in `round.shots/` (`UI-1--short.png`). With `--write` it also sets `preview.image` of each option to `/__rb/shots/<file>` in the round file (only that field; the rest of the file is as it was; a `preview.url` or `state` already there stays). The board then shows the picture while that option is chosen. Without `--write` you only get the files and a JSON list.

- **Playwright is yours, not Deciboard's.** It looks for `playwright`, `@playwright/test` or `playwright-core` from the folder you run it in. If none is there it says `npm i -D playwright` and `npx playwright install webkit chromium` and stops: it never installs or downloads anything. iPhone and iPad presets use WebKit, Android ones Chromium.
- **The device names are Playwright's** (`"iPhone 13"`, `"Pixel 5"`, `"iPad Pro 11"`); an unknown name is refused with names that exist.
- **The pictures are still**: no tapping, no scrolling inside the page, one screen from the top. Not the real Safari or Chrome either: a real phone stays the exact check.
- A page behind a login takes `--cookie "sid=<dev session>"` and `--header "Authorization: Bearer <dev token>"` as for `ask`. Use a dev session, never a real person's.
- The pictures are kept next to the round and served from there, by the board of that round only; the offline page of `share --answerable` has no host, so it does not show them. Run `shoot` again when the round or the page changes: it overwrites the files.

## Where it is

`src/board/stage/page-frame.tsx` (the list, the box maths in `pageBox`, the bar), `responsive-size.tsx` (the number boxes, the grips and `resized`), `page-frame.css`. The stage keeps the choice (`stage.tsx`) and passes one object to both frames, so the frame is the same element whatever the device.

Checked by `page-frame.spec.tsx` and `responsive-size.spec.tsx` (the box maths, sideways, the list, Rotate, About, the number boxes, the drag arithmetic) and `pnpm run test:device`, which in a real browser at 1400 px and 390 px checks the size the page sees for each device, the scaling, the scrolling of a tall device, the edge, the scale readout, no reload, typing a size, and a real mouse drag on each of the three grips (also while the page is scaled down).
