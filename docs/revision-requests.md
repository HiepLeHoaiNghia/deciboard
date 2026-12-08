<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc for the feature. -->
# Telling an agent what you mean by each decision

Every card has a **verdict bar** with three states. The state is shown on the card as a badge (and a mark in the item rail), so you see at a glance which decisions are final, which carry a note and which wait for a revision:

| Verdict | Badge | What the agent does |
|---|---|---|
| `✓ Decided` | `✓ Decided` | Builds on it. |
| `✎ Decided + note` | `✓ Decided · note` | Builds on it **and applies the note** (the note is binding, not advice). An option that needs a note opens this box by itself. |
| `↻ Request change` | `↻ Change · 2 reasons` or `↻ Change · no reason` | Revises only this item, builds nothing, presents the round again. |

A change request can give **reasons** (chips, any number: Unclear wording, Diagram not understandable, Options do not fit, Missing an option, Needs an example, Other) and a free note, or give neither. An item with no answer can also be sent back.

**What can be pressed when.** The state is one of the three, never two at once:

- **No option chosen yet:** `✓ Decided` and `✎ Decided + note` are greyed out (with a line that says why), and none of the three is lit. Choosing an option is what makes a decision: only then do they open. `↻ Request change` is always available.
- **An option chosen:** `✓ Decided` lights up by itself; `✎ Decided + note` adds the note box.
- **A change requested:** the options are **locked** (greyed, with a line that says so): the answer given is kept in the file but is not the decision now. The card has **Withdraw the request**, and `✓ Decided` does the same when there is an answer. Nothing else can be changed on that item until then.

## When is it final?

A change request is a **draft** until you press the one button under the progress bar. Its label says what will happen:

- no change request: **Confirm all: the agent will build** (the answers file says `answered`);
- one or more: **Send N change requests: the agent will NOT build** (the answers file says `revision-requested`).

**Confirm all** is available when every item has an answer, nothing conflicts or lacks a required note, and no item waits to be looked at again. **Sending change requests needs none of that**: one request is enough, and the other items may still be unanswered (the agent revises, shows the round again, and the rest is decided then). A summary line under the button counts what stands (`2 decided · 1 with note · 2 change requests (1 without reason)`). Changing an answer, a note or a request after pressing the button takes the Submit back: press it again.

### Send now, and the lock while the agent revises

A card with a change request has its own button, **Send to the agent now**: it does the same as the button under the progress bar, at once, from the card where you wrote the request.

Once the requests are sent the board is **locked** until the agent presents the round again: the button says *Sent: waiting for the agent to revise*, no option, verdict or request can be changed, and there is no Confirm all. The host keeps the same rule for any board that is still open: while the file says `revision-requested` and was submitted, a save changes nothing (the requests cannot be withdrawn and the round cannot be confirmed under the agent). Presenting the round again (the agent's `deciboard ask`) writes the file as not submitted, which opens the board again.

**Undo send** is the way out when the agent is slow or gone: it opens the board again, the requests stay as drafts (change or withdraw them, then send again or confirm), and the file goes back to `in-progress`. The host honours it only for a round whose requests were sent. It cannot recall what an agent already read: an agent that has the requests may still be revising, and presents the round again as usual.

**Copy for agent** (inside a change request) puts a ready prompt on the clipboard for an agent that is not waiting: the round and its title, the answers file, the item and its question, what the person answered, the reasons and the note, and the instruction *"Revise ONLY item X. Keep every other item and every item id unchanged. Write the revised round to <round file>, then present it again with `deciboard ask <round file>`. Reply in the language of the round."* If the browser refuses the clipboard, the text is shown, selected, with a message to copy it by hand.

## What an agent sees

The answers file gets a status `revision-requested` (besides `answered` and `in-progress`) once the final button was pressed with a request standing, and a `feedback` list. Before that, the requests are in the file as a draft and the status stays `in-progress`:

```json
{
  "status": "revision-requested",
  "feedback": [
    { "item": "API-1", "kind": "revision", "reasons": ["Unclear wording"], "note": "say which database", "timestamp": "2026-11-09T10:00:00.000Z", "itemHash": "9f2c4e1a7b3d5c60" }
  ]
}
```

- A round with a request is **never** reported as `answered`, even when every item has an answer.
- `deciboard ask`, `deciboard open --wait` and the MCP tool `deciboard_present_round` return as soon as the status is `revision-requested`, with JSON `{ "status": "revision-requested", "feedback": [...], "decisions": [...], ... }`. `ask` and `open --wait` exit with code **6** (not 0: nothing was answered); the MCP tool returns it as a normal result, not an error.
- `itemHash` is written by the host when the request arrives: a fingerprint of the item as the person saw it. Consumers that ignore `feedback` and `itemHash` keep working.

## Presenting the round again

The agent revises only the items named in `feedback` and presents the round again.

- An item that **changed** (its hash no longer fits): its request is cleared, the card shows a **Revised** badge, and its old answer is cleared too (it answered the old question); the other answers stay. The badge goes when the person answers the item again. The file lists these items in `revised`.
- A request whose item is **unchanged**: the command refuses (`ask` and `open --wait` exit 4, the MCP tool returns an error naming the item). Presenting it unchanged would only return the same request. `--fresh` keeps the old file and starts over.

`deciboard enable` writes a short paragraph about this into the agent rules. Every decision in the result carries an `intent`: `decided`, `decided-with-note` or `change-requested`. (The agent-compliance baselines in `docs/agent-eval.md` were measured before that paragraph existed and were not re-measured.)
