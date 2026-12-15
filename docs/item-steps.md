# Item steps: put a single-page app into a state

Some states of a single-page app have no address: the result of a search, a tab opened by a click. `state` cannot reach them. An item can carry `steps`, which the page does for you before the operations of that item apply, so a round needs no driver server of its own.

```json
{
  "id": "UI-1",
  "kind": "ui",
  "target": "#list",
  "steps": [
    { "type": "input[type=text]", "text": "giao hang" },
    { "click": "aside button:nth-of-type(2)" }
  ],
  "options": [{ "value": "a", "label": "Marked", "ops": [{ "op": "setText", "selector": ".row:first-child", "text": "MARKED" }] }]
}
```

## The rules

- A step is `{ "click": selector }` or `{ "type": selector, "text": "..." }`. At most 10 steps, at most 500 characters of text.
- Both act on the **first** element the selector finds. `type` puts the text in a text field or a textarea the way typing does: through the native setter (so React and Vue see it), then `input` and `change`. A password field, a file field and a checkbox are not typed into.
- The page does them in order, one every 80 ms, so a single-page app can draw what each one changed.
- **Once per page load, per item**: when the person chooses an option of the item that has `ops`, or presses Show me on it, whichever comes first. A reload of the page does them again. The operations, the outline of Show me and the selector probe wait until the steps are done.
- A selector that finds nothing does nothing and stops nothing. It is reported with the others: `unmatched` has `{ "item": "UI-1", "selector": "aside button:nth-of-type(2)", "kind": "step" }`.
- Elements of the board's own layer are skipped.

## What it does not do

- It does not wait for the network or for a condition. If the app needs more than 80 ms after a step, put a harmless step in between, or open the state with `state` when it has an address.
- It runs on the page under review, the one given with `--target`. It does not run in the offline page of `share --answerable`, which has no page.
- It acts as a person would, on **your** app: a click can submit a form or delete a row. Present on a dev server with dev data, never on one with real data. `validate` cannot know what a selector does.
