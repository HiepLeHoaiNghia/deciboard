# One line to decide from: `summary`

A decision card used to show all of its text at once: the question, a `why` of up to 977 characters, where it applies, an example and what changes on screen (about 1,946 characters on average in a real round). Now a card shows its question and **one line**, and keeps the rest behind **Details** and **Show more**.

## The summary line

- An item may carry `"summary": "..."`, one line of at most 160 characters. `deciboard validate` warns (`summary-too-long`, exit code unchanged) above 160; the board still shows what you wrote.
- Without a `summary`, the board shows the **first sentence of `why`** (up to a full stop, question mark or exclamation mark followed by a space), cut at 160 characters at a space with an ellipsis. A **Show more** button shows the whole `why`; **Show less** takes it back. Until then the text is clamped to three lines. No word of `why` is lost.
- A card with neither has no summary line.

## Details

A `Details` block, closed at first, holds labelled blocks:

| Block | When |
|---|---|
| Why | only when the item has its own `summary` (the whole `why`) |
| Where | the line that used to sit beside Show me |
| Example | the item's `example` |
| What changes on screen | the item's `onScreen` |

**Show me** stays outside Details: it is an action, not a piece of text.

Answers, the answers file and the export are not touched.
