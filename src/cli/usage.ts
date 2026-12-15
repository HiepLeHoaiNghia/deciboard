// living-docs-exempt — this repo has no docs/features; docs/sharing.md is updated in the same change.
export const DEFAULT_PORT = 4747;

export const USAGE = `Usage:
  deciboard open <round.json> [--target <url>] [--port N] [--no-inject] [--public-url <origin> | --share [--share-cmd <command with {port}> [--share-match <regex>]]] [--public-frame-url <origin>] [--open] [--watch] [--wait]
      Serve the board (standalone, or beside --target); answers are written to <round>.answers.json.
      --port N      port on 127.0.0.1 (default ${DEFAULT_PORT}; 0 picks a free one)
      --no-inject   frame <url> itself (for a page that already includes the page script)
      --public-url O        public origin of a tunnel or reverse proxy pointing to this board (e.g. https://board.trycloudflare.com); with --target and without --public-frame-url, runs opt-in single-origin mode on the board port
      --public-frame-url O  second public origin pointing to the local proxy port (requires --public-url and --target), keeping two-origin isolation between board and frame
      --share       start a tunnel for this board and print a view-only link (7 days): cloudflared quick tunnel, no account, no domain; the address changes every run. Not with --public-url. The tunnel ends with the board.
      --share-cmd C start the tunnel with your own command instead (C must contain {port}, keep running, and print its https address): bore, frp, sish, ssh -R, ngrok, your own relay. A shell command typed by you; nothing starts it for an agent.
      --share-match R  with --share-cmd: a regular expression for the address in what C prints (default: the first https address)
      --header H    with --target: send the header "Name: value" to the page on every request (repeatable), for a page behind a login
      --cookie C    with --target: send the cookie "a=b" to the page on every request (repeatable, server-side only); a secret on the command line shows in the process list
      --inject-cookie C  with --target: set the cookie "a=b" in the browser via Set-Cookie on proxied HTML responses and forward it upstream (repeatable; semicolon-separated pairs allowed), for client-side SPAs reading document.cookie; use a short-lived dev session only and prefer --cookie for HttpOnly SSR sessions
      --open        open the board in the default browser
      --watch       poll <url> once a second; when the page changes, reload only the frame (scroll and answers stay)
      --wait        keep running until every item is decided and the person presses Submit, then print the decisions as JSON and exit 0
                    (an agent runs this as one blocking command, like the MCP tool deciboard_present_round)
      --reuse       with --wait, the round is already answered: print those decisions and exit 0, without a board
      --fresh       with --wait, the round is already answered: keep the old file as <round>.answers.<UTC>.json and ask again
                    (a round that is already answered is otherwise refused with exit 4)
  deciboard ask <round.json> [--target <url>] [--no-inject] [--public-url <origin> | --share [--share-cmd <command with {port}> [--share-match <regex>]]] [--public-frame-url <origin>] [--no-open] [--timeout 30s|5m|2h|0] [--reuse | --fresh]
      Put the decisions on a board and block until the person answers and presses Submit: the one command an agent runs instead of asking in chat.
      stdout is one JSON document (status, url, roundId, title, decisions, answered, total); progress goes to stderr, whose first line is "Board: <url>".
      A free port is always used, so there is no --port.
      --no-open     do not open the browser (the address is still printed)
      --public-url O, --public-frame-url O   as for open: share a local board through one tunnel (single-origin) or two tunnels (two-origin isolation)
      --share, --share-cmd C, --share-match R   as for open: start the tunnel yourself and print a link, with nothing set up first
      --header H, --cookie C, --inject-cookie C   as for open: headers, server-side cookies, and browser-injected SPA cookies for a --target page behind a login (they need the proxy: not with --no-inject)
      --timeout T   give up after T (30s, 5m, 2h; default 8h; 0 never): exit 3 with the decisions made so far
      --reuse       the round is already answered: print those decisions and exit 0, without a board
      --fresh       the round is already answered: keep the old file as <round>.answers.<UTC>.json and ask again
      Exit codes: 0 answered, 1 round refused or unreadable, 2 bad arguments, 3 timed out,
                  4 already answered (use --reuse or --fresh) or a revision request nothing acted on, 5 another ask is waiting on this round,
                  6 the person asked for an item to be revised (JSON status "revision-requested"; also for open --wait), 130 SIGINT, 143 SIGTERM.
  deciboard validate <round.json> [--strict]
      Check a round file and print what to fix, then its quality warnings. --strict exits 1 on any warning.
  deciboard validate --list-rules
      List the quality rules and whether each is a warning or an error.
  deciboard shoot <round.json> --target <url> --device "iPhone 13" [--write] [--header "Name: value"] [--cookie "a=b"]
      Take a picture of every option of every ui item that has ops, as a Playwright device shows the page (its browser engine, user agent, pixel ratio, touch), and save them in <round>.shots/. --write sets preview.image of each option to its picture, so the board shows it. Needs Playwright in your project (npm i -D playwright, npx playwright install webkit chromium): Deciboard never installs it. The pictures are still: no tapping, no scrolling.
  deciboard schema
      Print the JSON Schema of a round file.
  deciboard example [architecture|database|ui]
      Print a small valid round of that kind (default architecture) that the quality checks accept: copy it, edit it, then \`deciboard ask\`. The architecture one is what \`deciboard enable\` puts in the rule files.
  deciboard hub [--port N] [--open] [--notify]
      Serve one fixed local page (default 127.0.0.1:4700) that lists every running board by project, waiting first. Each board keeps its own port.
      --notify      show a desktop notification when a new board starts waiting (off by default)
  deciboard ps
      List the running boards: id, project, status, age, and a "stale" mark for a forgotten one.
  deciboard stop <board id> | --stale [--older-than 12h]
      Stop one board by the id \`ps\` shows, or every stale one. Only boards in the registry are touched.
  deciboard history [--project X] [--search TEXT] [--since YYYY-MM-DD]
      List the decisions kept when a round was answered (under $DECIBOARD_HOME/history, default ~/.deciboard), newest first.
      --search looks in questions, reasons, option labels and notes, ignoring case. Local only; notes may be sensitive.
  deciboard history show <id> [--revision N]
      Print one decision record: every question, the answer chosen, the note and the reason.
  deciboard history purge --older-than 90d [--yes]
      Delete the records older than that, after listing them and asking. Nothing is ever deleted on its own.
  deciboard export <round.json | history id> --format md|html [--section ID] [-o FILE] [--revision N]
      Write the decision record that reads: header, every question with all its options, the one chosen, the note, the diagram.
      Markdown, or one self-contained HTML file (no script, no network). --section ID keeps one group; without -o it goes to stdout.
  deciboard share <round.json | history id> [--section ID] [-o FILE] [--revision N] [--gist [--yes]]
      Write a read-only HTML snapshot of the decisions (decision-record.html) to send as a file; it has no script and no way back to the board.
      --gist        also publish it as a SECRET gist through gh, after asking and naming the account; anyone with the link can read it
      --yes         answer that question for a script (only with --gist)
  deciboard share <round.json> --answerable [-o FILE]
      Write ONE HTML file that is the whole board with the round inside (<round>.answerable.html): the other person opens it from their disk, with no
      internet, no account and nothing to install, answers, presses Submit and sends back the file it offers (<round id>.reply.json). Nothing runs on your
      machine and nothing is shared through a third party. Items that change or point at a live page cannot be shown in a file (it says which).
  deciboard receive <reply.json> <round.json>
      Take the file the other person sent back and write the round's answers file by the same rules as a board of this machine (a round that is not
      complete stays in progress). Then read the decisions with: deciboard ask <round.json> --reuse
  deciboard share link <round.json> --public-url <origin> [--access view|answer] [--expires 7d|never|submit|<N>d]
      Make a link to a board without opening one and print it (only its hash is kept, so it is shown once). It opens the board whenever one of that
      round runs with the same --public-url. Defaults: view only, 7 days. The tunnel must point at the Board port; only the person types this (an agent asks through MCP).
  deciboard share list [<round.json>]
      The links that are open: id, round, access, expiry, how often opened.
  deciboard share revoke <id>
      Stop a link at once, also for someone who is on the board.
  deciboard tunnel setup [--hostname <address>] [--name <tunnel>] [--port N] [--login] [--json]
      Set up a Cloudflare named tunnel from this machine's port (default 4747) to an address of your domain, so share links last. It looks at what is
      already there and does the rest: cloudflared installed, logged in, the tunnel, the DNS record, and its own settings file (~/.cloudflared/deciboard.yml,
      your config.yml is never touched). It stops at what only you can do (install, the browser login, choosing the address), says what, and exits 7:
      do it, then run the same command again. --login opens the browser step and waits for it. --json prints the steps for a program.
  deciboard tunnel status | start | stop | run
      Is it set up and running; start or stop it in the background (log in ~/.deciboard/tunnel.log); run it in the foreground.
  deciboard doctor [--json]
      Check what you need (Node 22+, the built board, your AI agents set up, cloudflared for --share) and print, for anything missing, the one command that fixes it. Changes nothing; exit 1 when something is missing.
  deciboard skill install [--global] [--force]
      Write the Deciboard skill (SKILL.md) into .claude/skills/deciboard and .agents/skills/deciboard of this folder (--global: your home folder).
      A file that is there and is not this skill is left alone unless you add --force. Cursor and Aider do not read skills: use \`deciboard enable\`.
  deciboard setup [--check] [--yes] [--no-mcp]
      Make every AI agent on this machine use Deciboard, once for all projects: the user-level rule file of each provider that is here
      (Claude Code, Codex, Gemini CLI, omp), the skill, and the MCP tool registered with each provider (Claude Code, Codex, Gemini CLI, omp, Cursor).
      It lists what it will do and asks first; --yes answers for an agent or a script; --check only reports (exit 1 when something is missing).
      --no-mcp      leave the MCP tool alone (rule files and skill only)
  deciboard enable [--global]
      Enable Deciboard as the default decision engine for AI agents in this repo or globally.
  deciboard disable [--global]
      Disable Deciboard default decision rules.
  deciboard --version
      Print the version (also -v).`;
