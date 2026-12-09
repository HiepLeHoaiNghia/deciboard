<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc for the feature. -->
<!-- living-docs-exempt — this repo has no docs/features; this file is the living doc for the feature. -->
# Sharing a decision

The main way to let someone answer is the live board shared through a tunnel: `deciboard open round.json --share` (see "Fastest, with nothing set up: `--share`" below). `deciboard share` makes two **read-only snapshots**, and, as an option for when a tunnel is not wanted, a file the other person answers (see the last section).

```
deciboard open round.json --share                  # the live board, through a tunnel: the main way
deciboard share <round.json | history id> [--section ID] [-o FILE] [--revision N] [--gist [--yes]]
deciboard share <round.json> --answerable [-o FILE]  # option: one file the other person answers
deciboard receive <reply.json> <round.json>          # the reply of that file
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

### Fastest, with nothing set up: `--share` (any user, any tunnel tool)

```
deciboard open round.json --target http://127.0.0.1:3000 --share
```

One command: it starts a tunnel for the board, gives the board that address, makes a **view-only link of 7 days** and prints it (`Share: https://…/s/<token>`). The tunnel ends with the board. Nothing to install in deciboard, no account, no domain, no config file. `ask` takes the same flags.

Deciboard is **not tied to a vendor**. `--share` alone uses `cloudflared` (an open-source client; its quick tunnels need no account). Any other tool that forwards a port and prints its public https address works with `--share-cmd`, where `{port}` is the port of the board:

| Tool | Example |
|---|---|
| your own relay (open source, self-hosted on any VPS: sish, frp, rathole, Pangolin) | `--share-cmd "ssh -p 2222 -R myboard:80:127.0.0.1:{port} tunnel.mydomain.com"` (with sish this prints `https://myboard.tunnel.mydomain.com`) |
| a public free relay over plain ssh | `--share-cmd "ssh -R 80:127.0.0.1:{port} nokey@localhost.run"` (check what it prints: some now ask for a key) |
| ngrok (a free static address, with an account) | `--share-cmd "ngrok http {port} --log stdout"` with `--share-match "https://\S+\.ngrok-free\.app"` |
| a tunnel you already run | skip `--share`: `--public-url https://…` |

The command must **keep running** and print an **https** address (an `http` address is refused: a link sends its token to that address). `--share-match` is a regular expression for the address when the command prints other links too (cloudflared does, which is why its own address is matched by default). Only you type `--share-cmd`: it is a shell command, so no MCP tool takes one.

Honest limits: a temporary tunnel gives a **new address each run**, so a link lasts as long as the board runs; and some relay (Cloudflare, ngrok, your VPS) carries the traffic. The only way to keep **one address for ever** is a name you own: a domain on Cloudflare (`deciboard tunnel setup`, below), or a relay you host on a name you keep.

**The board tells you when the link stops opening.** A board with an https public address (`--share`, or `--public-url`) asks that address from outside every 15 seconds, the way the person you sent the link to would (through public DNS, so this machine's own cache cannot hide a problem), and expects its own closed answer (HTTP 401 with the header `x-deciboard-gate: closed`). The Share panel says **"The address opens from outside"** while that holds. After two bad answers in a row it **opens by itself** with a warning that says what the board sees (for example "the address answers HTTP 530, not this board", which is what Cloudflare answers when the tunnel process has stopped), what to do (start the board again for a new address and send the new link; if no item shows a live page, send the file of `share --answerable`), and the Share button gets a red dot. A new address that has not answered yet is only "checking" for the first 3 minutes (others may not resolve it yet); after that it counts as down. Measured on a real quick tunnel: the warning came 21 seconds after the tunnel process was ended. An address given with plain `http` is not asked.

The default tunnel runs cloudflared over **http2 (TCP)**, not its default QUIC (UDP): many networks drop UDP, and then the address is printed but the tunnel never connects (the link answers 530). Tested in a clean Linux container, where QUIC did not connect in 2.5 minutes and http2 did in seconds. A fresh `trycloudflare.com` address can take up to a minute or two to resolve on the other side (DNS), so a link may not open the first moment; and Cloudflare rate-limits quick tunnels (HTTP 429 after many in a row: wait a few minutes, or use `--share-cmd`).

When the default tunnel cannot start, deciboard says why in plain words instead of cloudflared's own line, for the two causes that have a remedy (what cloudflared printed follows underneath, so nothing is hidden): **HTTP 429** (Cloudflare is limiting quick tunnels from your network address: a shared address such as an office, a VPN or a CI runner reaches the limit sooner than a home connection, and it can last many minutes; wait, or use `--share-cmd`), and **a certificate that cannot be checked** (a machine with no root certificates, such as a minimal Linux image: install `ca-certificates`). A command you give with `--share-cmd` is never explained, only shown what it printed. The **Install check** workflow reports a 429 on its runner as a warning (the link was not tested) rather than as a failed install.

**Free relays that were tried and are not offered.** *Tunnelmole*: its service answers 502 to every chunked HTTP response (the default of Node, and so of the board); a response with a `Content-Length` goes through. *tunnl.gg* and *Pinggy* (over `ssh`, no account) gave a working link, but deciboard does not ship them: a browser first sees a warning page that the page runs on someone's computer, a tunnel lasts 24 hours (tunnl.gg) or 60 minutes (Pinggy), and Pinggy puts your public IP address in the link. *Tailscale Funnel* and *NetBird expose* need an account, an installed client and an administrator to switch the feature on. *zrok, ngrok, Microsoft dev tunnels, LocalXpose* need an account first. *bore, rathole, chisel* are TCP only, with no https. When Cloudflare refuses, wait, or use `--share-cmd` with a relay you run (sish, frp) or one you already trust.

### Where `--share` gets cloudflared (the same on Linux, macOS and Windows)

1. `cloudflared` on your PATH is used as it is.
2. Else deciboard's own copy in `~/.deciboard/bin` (`$DECIBOARD_HOME/bin`), from an earlier run.
3. Else it **asks**, and on a yes downloads **one pinned release** from `github.com/cloudflare/cloudflared/releases` for your system (Linux x64 and arm64, macOS Intel and Apple silicon, Windows x64), compares its **sha256 with the value written in the code** (any difference: the file is dropped and nothing runs), and starts that copy. It never uses `sudo`, a package manager or an install script, and writes only under `~/.deciboard`.
4. No terminal to ask on, a no, a failed check, or a system with no pinned download (32-bit, BSD): nothing is installed, and the message names the other ways: your package manager (`brew install cloudflared`, `winget install --id Cloudflare.cloudflared -e`), the page at developers.cloudflare.com, or `--share-cmd`.

Moving to a newer cloudflared is a code change (the version and five hashes in `src/tunnel/cloudflared-fetch.ts`), taken from the downloaded files themselves and compared with GitHub's per-file `digest` (the checksum list in a release's notes was out of date for the macOS files of 2026.12.0). CI downloads the pinned release on each system and fails when a hash no longer matches.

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
- **Nothing is set up yet?** Nothing else changes. Without `--public-url` the board, `ask`, `open`, the MCP present tool, the answers file and export all work exactly as before, and the board still answers only to `127.0.0.1` and `localhost`. The 🔗 Share button is still there, and only when you press it does the panel say what is missing: a public address (a tunnel to this machine), with two ways to get one (the quick `cloudflared tunnel --url http://127.0.0.1:<port>` for a try, or `deciboard tunnel setup` to keep one address). If you already ran `tunnel setup`, the panel names that tunnel and the exact command to start the board for it. Nothing nags before you press Share, and the MCP tools `deciboard_share_create` and the `deciboard_tunnel_*` tools only act when an agent calls them.

**For an agent (MCP).** `deciboard_share_create` *asks*: the board shows "An agent wants to share this round" with **Allow** and **Deny**, and the call returns the link only after Allow (or says `denied`, or `waiting` after `waitSeconds`). It needs a running board that was started with `--public-url`: `deciboard open round.json --public-url https://… --target …`, or the call beside a pending `deciboard_present_round`. `deciboard_share_list` lists open links (no tokens); `deciboard_share_revoke` closes one. An agent with a shell can also call the local routes itself, as it can already post answers: the Allow step guards the tool, not a hostile local process.

**From the command line, with no board open.** The person can make and stop links without opening a board (the link is tied to the round, and the board reads the link store on every request, so it works with a board that starts later or is already running):

```
deciboard share link round.json --public-url https://decide.example.com [--access view|answer] [--expires 7d|never|submit|<N>d]
deciboard share list [round.json]
deciboard share revoke <id>
```

`share link` prints only the address on stdout (so `| pbcopy` works) and, on stderr, the id and how to open the board for it. Defaults are the safe ones: view only, 7 days. For a link that stays valid from one day to the next, run the board on a fixed port so a named tunnel has something to point at: `deciboard open round.json --public-url https://decide.example.com --port 4747` (`ask` picks a free port each time). The person types these, so there is no Allow step; an agent asks through MCP. (An agent that runs the CLI itself skips that step, as it can already edit files; do not give it the shell if that matters to you.) The first word after `share` decides: `link`, `list` and `revoke` are these commands, anything else is a round file or history id for the snapshot.

### The Cloudflare tunnel that keeps the address: `deciboard tunnel` (CLI and MCP)

A link lasts between runs only if the address does. `deciboard tunnel setup` builds a Cloudflare **named tunnel** from port 4747 to an address of your domain, and can be run by you or by an agent through MCP. It is made to be **run again**: every step first looks at what is already there, so it goes on where it stopped.

```
deciboard tunnel setup --hostname decide.example.com [--name deciboard] [--port 4747] [--login] [--json]
deciboard tunnel start        # in the background (log: ~/.deciboard/tunnel.log); stop with `tunnel stop`, or `tunnel run` for the foreground
deciboard tunnel status
```

| Step | Done by the command when | It stops and tells you when |
|---|---|---|
| cloudflared installed | it is on the PATH (`tunnel setup` uses that one; the copy that `--share` downloads is only used by `--share`) | it is not (it prints `brew install cloudflared`; it never installs software) |
| Logged in to Cloudflare | `~/.cloudflared/cert.pem` exists | it does not: run `cloudflared tunnel login` and choose the domain in the browser, or add `--login` and the command opens it and waits |
| An address | you gave `--hostname` (remembered in `~/.deciboard/tunnel.json`) | none was given, or it is not a host name |
| The tunnel | one called `deciboard` exists, or it is created | it exists but its credentials file is not on this machine |
| The DNS record | `cloudflared tunnel route dns` worked, or the record is already there (kept: check it points here) | the domain is not in the account you logged in with |
| Settings file | `~/.cloudflared/deciboard.yml` is written (your own `config.yml` is never touched; a `deciboard.yml` that deciboard did not write is left alone) | |

Exit code **7** means nothing is wrong: you have something to do, then run the same command again. `1` is a failure. `--json` prints the steps (`id`, `state`: done / needs-human / needs-input / failed, `detail`, `command`) and a one-sentence `next`.

**By an agent.** The MCP tools `deciboard_tunnel_setup` (same arguments, plus `login`), `deciboard_tunnel_status` and `deciboard_tunnel_run` (`start` or `stop`) work the same way: the agent goes as far as it can, gets `ready: false` with `next` at the first step that is yours, tells you, waits, and calls again with the same arguments. You give it the address; you do the browser login (`login: true` only after you agreed, because it opens your browser and waits); it never sees a password.

Then: `deciboard tunnel start`, `deciboard open round.json --public-url https://decide.example.com --port 4747`, and `deciboard share link …` or the Share button.

## An option when you do not want a tunnel: a file the other person answers (no account, nothing to install)

```
deciboard share round.json --answerable            # writes round.answerable.html
deciboard receive round.reply.json round.json      # when the reply comes back
deciboard ask round.json --reuse                   # print the decisions (an agent runs this)
```

**From the board, with buttons (no command needed).** Press **Share**: at the foot of the panel, whatever the state of the link (no public address, refused by Cloudflare, a tunnel that stopped), is **"Or send a file (no link)"**: **Download the file to send** gives you `<round id>.answerable.html` (the same file `share --answerable` writes), and **Load the reply you got** takes the `<round id>.reply.json` the other person sends back and writes the answers into this board (the board reloads by itself and shows them). A reply for another round, or a file that is not a reply, is refused and the panel says which. The items that need a live page are named in the panel. These two buttons are for the person at this machine only: a visitor with a link does not see the Share panel, and the two routes behind them (`GET /__rb/answerable`, `POST /__rb/receive`) refuse a visitor and a page of another site.

`--answerable` writes **one HTML file** that is the whole board with the round inside it (about 0.7 MB). Send it as it is, by email, chat or a ticket. The other person opens it in a browser from their disk. It needs no internet and no account, and nothing runs on your machine, so there is no tunnel, no address that can stop answering and no third-party service in the way: the file depends on nothing outside itself.

What the other person does: open the file, choose, press **Submit**. Their browser then offers `<round id>.reply.json` (a bar at the foot of the page also has a button to download it again), and they send that small file back. Their choices are kept in that browser between visits, so they can close the page and come back.

`deciboard receive` applies the reply with **the same rules as an answer given on a board of your machine**: a round that is not complete stays in progress, a reply for another round is refused (naming it), a file that is not a reply is refused. The hashes that notice a changed item are written by your machine, not by the page. Then `deciboard ask round.json --reuse` prints the decisions.

**What a file cannot do.** It has no page to show: an item that changes or points at a live page (`ops`, `target`) shows its question and options only, and `share --answerable` names those items. Use `--share` for them. The reply is a file, so it travels by whatever you already use; nothing says who sent it, so trust it as much as the channel it came through.

**Tested** in a real browser (Playwright, headless) with the network switched off and the file opened from a disk: Chromium and WebKit (the engine of Safari) both showed the board, made no request outside the file, kept the answers across a reload, offered the reply on Submit, and `receive` and `ask --reuse` gave back the same three decisions. **Not tested:** Firefox (no build that fits the test tool is on the test machine), and the Safari, Chrome and Firefox applications themselves.

