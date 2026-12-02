# Security policy

## Reporting a problem

Please **do not open a public issue** for a security problem. Use GitHub's private reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. Say what you did, what you expected and what happened. You will get an answer within a week.

Only the latest release gets fixes.

## What Deciboard does that matters for security

Knowing this helps you judge a report, and helps you decide whether to trust the tool:

- **A local web server.** `deciboard open` and `ask` serve one board on `127.0.0.1` (a free port, or `--port`). The board and the hub answer only to `127.0.0.1` and `localhost` hosts and refuse a request with any other `Host` header, and the board's pages cannot be framed by another site. Deciboard has no telemetry and calls no service of its own; the only request it makes to another address is to the page you name with `--target`, to see when it changes (it does not follow a redirect there).
- **Files it writes.** A board writes the answers next to the round file (`*.answers.json`). `deciboard setup` and `deciboard enable` write a marked block into the rule files of your agents and add an entry to their MCP configuration. They keep your other lines and settings, keep a `.bak` of a JSON file once, and refuse a file that is not valid JSON. `deciboard setup --check` writes nothing. In a project folder (`enable`, `disable`, `skill install` without `--global`) a file that is, or sits under, a symbolic link is left alone and reported, so a cloned project cannot make the command write outside itself; the user-level files (`--global`, `setup`) may be links the person made.
- **A page under review.** With `--target` the page is served by a proxy on **a port and origin of its own**, not the board's: a script of that page (or of anything it loads) cannot read the board, call its answers endpoint or reach `window.parent`, because the browser forbids it across origins, so nothing in the page under review can answer for the person. The proxy and its WebSocket refuse a request that another site caused (a foreign `Origin`, `Sec-Fetch-Site: cross-site`, or `same-site` other than the board framing the page), and the page may be framed only by the board. `--header` and `--cookie` pass credentials only on upstream requests to the page you name (`--cookie` never emits `Set-Cookie` to the browser, preserving HttpOnly SSR sessions). For client-side SPAs that read auth cookies from `document.cookie`, opt-in `--inject-cookie` (or MCP `injectCookie`) emits non-HttpOnly `Set-Cookie: name=value; Path=/; SameSite=Lax` on proxied HTML responses and forwards those cookies upstream; use short-lived dev sessions only, never a real person's credentials, and prefer `--cookie` for HttpOnly sessions. Cookies are not kept apart by port, so the browser sends the proxy every cookie of `127.0.0.1`: a target on this machine gets them all, a target on **another machine gets only the cookies it set itself** through the proxy (plus the ones you gave with `--cookie` or `--inject-cookie`). The HTML of an `insert` or `replaceWith` op is filtered by an **allowlist** (the elements and attributes a mock needs): no script, frame, form, style sheet, link, base, animation or foreign content, no event attribute, and no address that is not a web page, a mail or phone link, a path or a small picture. The page script and the board talk by `postMessage` to each other's origin, where the browser tells the page which it is.
- **An MCP server** (`deciboard-mcp`) that an agent starts. It can create a round and wait for the answers, with the permissions of the user who runs the agent.

## Reports we want

A way to reach the local server from another machine or from a web page, to read or write a file outside the round and answers files, to run code through a round file, or to make `setup` or `enable` change a file it should not touch.

## Not in scope

The behavior of the agents themselves, and what a person writes in a round file that they run on their own machine.
