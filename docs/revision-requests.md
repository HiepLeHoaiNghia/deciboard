# Asking an agent to revise one decision

When one decision is unclear (the wording, the diagram, the options), the person can tell the agent **"improve only this item"** without leaving the board. Every card has an **Ask for a change** block (closed at first):

- **Reasons** (chips, any number): Unclear wording, Diagram not understandable, Options do not fit, Missing an option, Needs an example, Other. A free note is optional.
- **Copy for agent** puts a ready prompt on the clipboard for any agent: the round and its title, the answers file, the item and its question, what the person answered, the reasons and the note, and the instruction *"Revise ONLY item X. Keep every other item and every item id unchanged. Write the revised round to <round file>, then present it again with `deciboard ask <round file>`. Reply in the language of the round."* If the browser refuses the clipboard, the text is shown, selected, with a message to copy it by hand.
- **Request revision** records the request in the answers file and **releases an agent that is waiting**.

The answer already given to the item is kept. The item shows **Needs revision** with the reasons (and in the item rail as `✎ needs revision`); **Withdraw request** takes it back.

## What an agent sees

The answers file gets a status `revision-requested` (besides `answered` and `in-progress`) and a `feedback` list:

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

`deciboard enable` writes a short paragraph about this into the agent rules. (The agent-compliance baselines in `docs/agent-eval.md` were measured before that paragraph existed and were not re-measured.)
