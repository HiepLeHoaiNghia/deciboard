<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc for the feature. -->
# Sharing a decision

For sharing a finished decision with someone who does not run Deciboard, `deciboard share` offers **two read-only snapshot options** below (for opt-in live-board sharing behind your own tunnel or reverse proxy, see the section at the end).

```
deciboard share <round.json | history id> [--section ID] [-o FILE] [--revision N] [--gist [--yes]]
```

## 1. Send the file

`deciboard share round.json` writes `decision-record.html` (or the file after `-o`) and says where. It is the HTML record of [export.md](export.md): one file, no script, no web address, no way to reach the host. It carries `<meta name="deciboard-snapshot" content="read-only">` and a line at the foot that says it is a copy and cannot change the decisions. Attach it to a ticket, an email or a chat.

## 2. A secret gist

`deciboard share round.json --gist` makes the same file, then asks:

> Publish decision-record.html as a SECRET gist on github.com for the account "octo"? Anyone who has the link can read it, and the notes in the file may be sensitive: read the file before you publish it. Proceed? [y/N]

Only `y` or `yes` publishes. It runs `gh gist create <file> --desc ...` with **no** `--public` (a gist from `gh` is secret by default), so the GitHub CLI must be installed and logged in (`gh auth login`); the account name comes from `gh api user`.

- Nothing is published without `--gist`.
- Without a terminal (a script, an agent) `--gist` refuses unless you add `--yes`; it does not even call `gh` then.
- `--yes` only answers that question and is an error without `--gist`.
- **A secret gist is not private.** Anyone who gets the link can read it; GitHub does not ask them to sign in. Do not publish notes you would not post as a link.

## Sharing the live board behind a tunnel or reverse proxy (opt-in)

The live board is a local server bound strictly to `127.0.0.1` (never `0.0.0.0`). It **accepts answers** (`POST /__rb/answers`) and writes the answers file of your project, and by default it answers only to the `Host` and `Origin` of `127.0.0.1` and `localhost` and refuses everything else with 403 (checked in `host/server.spec.ts`). Deciboard has no built-in login or user identity: anyone who can reach a tunneled live board can change your decisions.

When you intentionally put a tunnel or authenticated reverse proxy you control in front of it (such as `cloudflared`, `ngrok`, Tailscale, or nginx), you can opt in with:

- `--public-url <origin>` (standalone, or single-tunnel single-origin mode with `--target`, where one tunnel serves both `/__rb/*` and the proxied page).
- `--public-url <origin> --public-frame-url <origin>` (dual-tunnel mode with `--target`, keeping the separate proxy port and preserving two-origin isolation between the board and the page under review).

The server still binds only to `127.0.0.1` and adds only the configured origin(s) to its `Host`/`Origin` allowlist. Read [SECURITY.md](../SECURITY.md) before opting in (especially the single-origin trade-off and the need to protect the tunnel URL). For read-only sharing, always prefer `deciboard share`; for collaborative decisions without a public tunnel, run `deciboard ask` over a VPN or exchange the round and answers files.

### Sharing the UI under review (`--target`) so a PM sees it, and fast

<!-- living-docs-exempt — this repo has no docs/features. -->
- **Use one tunnel**: `deciboard ask round.json --target http://127.0.0.1:3000 --public-url https://<name>.trycloudflare.com`, with the tunnel pointing at the **board** port, and no `--public-frame-url`. The board and the page then share one origin. Without it the frame points at `http://127.0.0.1:<proxy port>`, which on the PM's machine is the PM's own machine: a blank frame under a working decision form.
- **Two tunnels** only when you need the two-origin isolation: the second tunnel must point at the port printed on the `Proxy:` line, and its address goes in `--public-frame-url`.
- **Point `--target` at a production build** (`next build && next start`, `vite build && vite preview`), not a dev server: a dev server compiles on demand and ships unminified bundles plus a reload socket.
- The proxy asks the target for uncompressed pages (it rewrites them), then compresses text answers (HTML, JS, CSS, JSON, SVG) with brotli or gzip on the way to the browser, so a tunnel carries far fewer bytes for the same page. Images, streams (`text/event-stream`), ranges, bodies under 1 KB and answers marked `Cache-Control: no-transform` go through untouched.

### Share links: give someone a link, and take it back (`Share` button, MCP)

<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc for the feature. -->
With `--public-url <origin>` and no `--public-frame-url`, the public address is **closed** until you make a link. Press **🔗 Share** beside the final button on the board:

- **Create link** gives `https://<your host>/s/<token>`. Choose **Access** (*Can answer and submit* or *View only*) and **Expires** (*Never*, *In 7 days*, *After Submit*). Copy it and send it. Several links can stand at once (one per person), each with its own settings.
- Whoever opens it gets a cookie and the board (with the page under review, when there is a `--target`). A **view only** link reads but cannot save an answer. A link *after Submit* stops working once the round was submitted through it.
- **Stop sharing** closes a link at once, also for a visitor who is on the board now. **Regenerate link** closes the old one and makes a new one with the same settings. Both are also in `deciboard_share_revoke`.
- The host keeps only a **hash** of each token (`~/.deciboard/shares.json`, owner-only). So a link can be shown only when it is made: this tab keeps the ones it made until it is closed; for another, press Regenerate.
- The link is permanent only as far as the address is: a Cloudflare **named tunnel** on your own domain keeps `https://decide.example.com` the same from one run to the next (a quick `trycloudflare.com` tunnel gets a new address each run, so an old link would point nowhere). The link opens **only while the board runs on your machine**.
- The person at this machine is whoever reaches the board with a local `Host` and no forwarding header (`X-Forwarded-For`, `CF-Connecting-IP`, `Via`, ...). Only they make, change or stop links; a visitor, and a page of another site, get 403. This stays true if a tunnel is set to send `Host: 127.0.0.1`.
- A visitor never sees where the round file is, and the cookie of the link is not passed to the page under review.
- With two tunnels (`--public-frame-url`) there are no links: the board says so, and the public address behaves as before (see [SECURITY.md](../SECURITY.md)).

**For an agent (MCP).** `deciboard_share_create` *asks*: the board shows "An agent wants to share this round" with **Allow** and **Deny**, and the call returns the link only after Allow (or says `denied`, or `waiting` after `waitSeconds`). It needs a running board that was started with `--public-url`: `deciboard open round.json --public-url https://… --target …`, or the call beside a pending `deciboard_present_round`. `deciboard_share_list` lists open links (no tokens); `deciboard_share_revoke` closes one. An agent with a shell can also call the local routes itself, as it can already post answers: the Allow step guards the tool, not a hostile local process.

**From the command line, with no board open.** The person can make and stop links without opening a board (the link is tied to the round, and the board reads the link store on every request, so it works with a board that starts later or is already running):

```
deciboard share link round.json --public-url https://decide.example.com [--access view|answer] [--expires 7d|never|submit|<N>d]
deciboard share list [round.json]
deciboard share revoke <id>
```

`share link` prints only the address on stdout (so `| pbcopy` works) and, on stderr, the id and how to open the board for it. Defaults are the safe ones: view only, 7 days. For a link that stays valid from one day to the next, run the board on a fixed port so a named tunnel has something to point at: `deciboard open round.json --public-url https://decide.example.com --port 4747` (`ask` picks a free port each time). The person types these, so there is no Allow step; an agent asks through MCP. (An agent that runs the CLI itself skips that step, as it can already edit files; do not give it the shell if that matters to you.) The first word after `share` decides: `link`, `list` and `revoke` are these commands, anything else is a round file or history id for the snapshot.
