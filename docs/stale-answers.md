# An old answer is not a new answer

A round that is already answered keeps its answers file (`<round>.answers.json`). Asking the same round again, because the requirement changed, used to return that old file at once, as if the person had just decided it: no board was waited on, and nobody was asked.

All three ways an agent can put a round on a board now refuse in that case, and the check is one shared function (`src/host/answered-guard.ts`):

| Entry | Refusal | Keep the old answers | Ask again |
|---|---|---|---|
| `deciboard ask` | exit `4` | `--reuse` | `--fresh` |
| `deciboard open --wait` | exit `4` | `--reuse` | `--fresh` |
| MCP `deciboard_present_round` | `isError: true` | `reuse: true` | `fresh: true` |

- **Reuse** prints the old decisions with `reused: true` and `url: null`. No board is built. It also says, in `answerStates`, how each answer stands against the round **as it is now**: `{"item": "API-1", "state": "kept"}`, or `{"item": "API-1", "state": "changed", "parts": ["options"]}` when the question, the options or the diagram changed since the person answered (the file keeps a hash of each item). When any is `changed` there is also a `warning` (and the CLI prints it on stderr): the person has not seen the change, so run again without `reuse` to put the round on the board, where the changed items are marked and the person keeps or changes them. A new item, or an edit that removes the option that was chosen, makes the round not answered, so `reuse` does not apply and the board opens. <!-- living-docs-exempt — this is the living doc itself -->
- **Fresh** renames the old file to `<round>.answers.<UTC>.json` (`-2`, `-3` if that name is taken; nothing is deleted), builds the board and returns the new answers with `keptAs`.
- `reuse` and `fresh` together is an error. For `open`, both flags need `--wait`.
- A round with no answers file, an unfinished one, another round's file, or a file that is not JSON is not "answered": the board opens as usual.

The refusal text is written for the agent, because the person never sees these flags. It tells the agent to ask the person first, in one short sentence in the chat ("keep the old answers, or ask again?"), and to set `reuse` only if the old answers are still right and `fresh` if the requirement changed.
