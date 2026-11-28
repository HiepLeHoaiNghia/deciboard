# History of closed decisions

An agent may keep its round and the answers in a temporary folder (`/tmp/<name>/`), and `<round>.answers.json` is overwritten when a round is asked again. The history keeps what was decided, outside the round's folder.

## What is kept, and when

When a round **first becomes `answered`** (every item has an answer, none conflicts, every required note is written), the board's host copies three files to

```
$DECIBOARD_HOME/history/<project>/<YYYY-MM-DD>-<round id>/
    round.json     the round as it was asked (with its filled meta)
    answers.json   the answers file, with the status "answered"
    meta.json      id, project, round id, title, revision, answeredAt, a digest of the answers
```

`$DECIBOARD_HOME` is `~/.deciboard` when unset (the same place as the registry of running boards). This happens for `deciboard open`, `deciboard ask` and the MCP tool alike.

- **Never before `answered`**: a partial save, a conflict, a missing note or an open request to revise an item writes nothing, and does not even create the folder.
- **Once**: saving the same answers again writes nothing. The digest covers the item, the answer and the note, not the times.
- **Never edited.** If an answer changes afterwards, the answers are a new **revision**: `r2/`, `r3/`, ... each with the three files; revision 1 stays byte for byte as it was.
- **Which record**: the same project, round id and title. The date is the day of the first answer. The same id with another title is another record (`...-2` when the folder name is taken). Two different rounds with the same id *and* the same title in one project become revisions of one record: nothing is lost, but they are not told apart.
- **Project**: `meta.project`, else `meta.repo`, else the name of the checkout folder the round lies in, made safe as a folder name (`../x` cannot leave the history folder).
- A history that cannot be written (a full disk, a folder that is a file) prints one line on stderr; the answers are already saved in their own file.

## Commands

```
deciboard history [--project X] [--search TEXT] [--since YYYY-MM-DD]
deciboard history show <id> [--revision N]
deciboard history purge --older-than 90d [--yes]
```

- **list**: newest first, one line per record: id, day, number of revisions, title. `--search` looks, ignoring case, in the questions, the reasons (`why`), the option labels and the notes of the latest revision. `--since` keeps records answered on or after that day.
- **show**: the decision record as Markdown: every question with the answer chosen, the note, the reason and the options. The id is the first column of the list.
- **purge**: lists the records whose latest answer is older than that many days and asks `Delete? [y/N]`. Without a terminal and without `--yes` it refuses (exit 2). **Nothing is ever deleted automatically.** It removes only whole record folders under `history/`.

## Privacy

The history is local: nothing is sent anywhere. Notes can contain sensitive things (names, internal reasons). The folders are created with mode `0700`. Delete what you do not want kept with `history purge`.
