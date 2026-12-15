# Changed answers: the trail, reopening and superseding

After a round is answered, a person may change their mind and an agent may present the round again with an item changed. This is what the answers file and the board say then.

## The life of a round

`lifecycle` in `<round>.answers.json`:

| Value | Meaning |
|---|---|
| `open` | not answered yet, and never was |
| `answered` | every item answered, nothing conflicts, nothing waits for a look |
| `reopened` | it was answered and no longer is: an answer was taken away, an item changed under an answer, or a revision was requested |

`status` is unchanged (`answered`, `in-progress`, `revision-requested`): an agent still waits for `status: "answered"`.

**Superseded** is not written into the older file (a round does not know the round that replaces it). A newer round says `"meta": { "supersedes": "<older round id>" }`; `deciboard history` then lists the older record of the same project as `(superseded by <id>)` and the newer one as `(supersedes <id>)`. Without the history there is no such mark.

## The trail: `history[]`

Every time an answer changes, the host appends `{ "item", "from", "to", "at" }` to `history` in the answers file:

- `from` and `to` are option values; `to` is `null` when the answer was taken away (cleared, or the option is no longer in the round).
- `at` is the time of the host that saved it. A board cannot write the trail: the host works it out from the answers it had and the answers it was sent. The same answers saved again add nothing; a first answer and a changed note are not changes.
- The card shows the **latest** entry of its item as one row: the option it was (grey, struck through), an arrow, the option it is now (accent) or a dashed `no answer` chip when the answer was taken away, and the time (`11-10 09:05`) on the right. A long option is cut by the row; its tooltip has the whole text, and a screen reader reads the whole sentence (`Changed from "A" to "B" at 2026-11-10 09:05 UTC`). The earlier entries are the same rows, folded under `N earlier changes` (closed, newest first). An item that was answered and taken back many times no longer fills the card; the file keeps every entry in `history[]`.

## A round presented again

The file keeps, for every answered item, a hash of its **question**, its **options** (without their diagrams) and its **diagrams** (`fingerprints`). When the same round id is presented again (`open`, `ask`, the MCP tool), each answered item is compared with its hash:

- **Nothing differs** (reason, example or where may change): the file is untouched.
- **Something differs**: the item goes into `changed: [{ "item", "parts": ["question", ...] }]`; its answer **stays** if the option still exists; if the option is gone, the answer goes too, with a trail entry `to: null`.
- While any item is in `changed`, the round is `in-progress` and `reopened`. `ask` is not refused with exit 4 for this (it is a reopening); `--fresh` still archives the old file and asks again; `--reuse` still returns the old decisions on purpose.
- The card says `Changed since you answered: question, options` and offers **Keep my answer**. Pressing it saves without that mark; the host only lets a mark be taken away, never added. With nothing left in `changed` the round is `answered` again.
- **The final button says why it is shut.** While any item is in `changed` the button stays off even though every item shows as answered ("3 of 3 answered"), and the card that holds the reason can be far down the sidebar. A line under the progress row now names the items: `Confirm all is waiting for: API-A. Each changed since you answered: press "Keep my answer" on its card, or choose again.` It goes away with the last Keep. `sidebar.spec.tsx` (W1, W2) and a real board checked it. <!-- living-docs-exempt — this is the living doc itself -->
- Items with a request to revise (see [revision-requests.md](revision-requests.md)) keep the rule of that feature: the old answer is cleared and the item is marked *Revised*. The answer is not kept there.
- A file written before this version has no hashes, so nothing is marked changed (the host does not guess).

## History (#13)

A change after `answered` is a new **revision** in the history (`r2/`, ...) as before; its `answers.json` carries the `history[]` of that moment. See [history.md](history.md).
