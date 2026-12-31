# Changelog

## [0.10.3](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.10.2...v0.10.3) (2026-12-31)


### Bug Fixes

* **tunnel:** set up the first tunnel when cloudflared lists none ([#86](https://github.com/HiepLeHoaiNghia/deciboard/issues/86)) ([95d2980](https://github.com/HiepLeHoaiNghia/deciboard/commit/95d2980592e33138b7902aaad8a8b8919d301d17))

## [0.10.2](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.10.1...v0.10.2) (2026-12-31)


### Bug Fixes

* **page:** resolve op selectors against the page before anything is inserted ([#83](https://github.com/HiepLeHoaiNghia/deciboard/issues/83)) ([669a26e](https://github.com/HiepLeHoaiNghia/deciboard/commit/669a26ee1aa2b00ba1a0ec1e179d20954d044395)), refs [#15](https://github.com/HiepLeHoaiNghia/deciboard/issues/15)

## [0.10.1](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.10.0...v0.10.1) (2026-12-27)


### Bug Fixes

* **deps:** vite 6.4.5 to 6.4.6 (critical advisory: the network-exposed development server permits remote code execution) ([#71](https://github.com/HiepLeHoaiNghia/deciboard/issues/71)) ([cbf5bf5](https://github.com/HiepLeHoaiNghia/deciboard/commit/cbf5bf53453bedbcd1effba08895fc34b542236e))
* **mcp:** report the package version ([#77](https://github.com/HiepLeHoaiNghia/deciboard/issues/77)) ([218e0db](https://github.com/HiepLeHoaiNghia/deciboard/commit/218e0dba7978588e56f738fc32a4489e5c99cca6))
* **security:** the label sanitizer removes until nothing changes, and the srgb colour regex no longer backtracks ([#70](https://github.com/HiepLeHoaiNghia/deciboard/issues/70)) ([7027f39](https://github.com/HiepLeHoaiNghia/deciboard/commit/7027f390a2fad8c72fc1808fd3b356eb7fbb294c))


### Documentation

* removed paid Pro Packs section from README ([#76](https://github.com/HiepLeHoaiNghia/deciboard/issues/76)) ([c2ef53c](https://github.com/HiepLeHoaiNghia/deciboard/commit/c2ef53ca9c98f030d672706f1d56433a807aeaaa))

## [0.10.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.9.0...v0.10.0) (2026-12-15)


### Features

* **probe:** the result says when an insert matched more than one element, with the count ([#57](https://github.com/HiepLeHoaiNghia/deciboard/issues/57)) ([5cf3c20](https://github.com/HiepLeHoaiNghia/deciboard/commit/5cf3c2063931d1d67dc50c4ed0db73a788b4ca79))
* **round:** fidelity real or sketch says how faithful the picture is; the board marks a sketch ([#56](https://github.com/HiepLeHoaiNghia/deciboard/issues/56)) ([6e9d488](https://github.com/HiepLeHoaiNghia/deciboard/commit/6e9d48885700cb49926d193864319e340e2097c5))
* **round:** item steps click and type on the page to put a single-page app into a state before the operations apply ([#58](https://github.com/HiepLeHoaiNghia/deciboard/issues/58)) ([5b3364a](https://github.com/HiepLeHoaiNghia/deciboard/commit/5b3364adb63d2566dfa92802072b0905802558a6))
* **shoot:** deciboard shoot takes a picture of each option as a Playwright device shows the page ([#59](https://github.com/HiepLeHoaiNghia/deciboard/issues/59)) ([d33c561](https://github.com/HiepLeHoaiNghia/deciboard/commit/d33c56151e42e10bbfed389f414783f2b194ce12))
* **validate:** warn when the html of an insert or replaceWith has an element the page removes ([#55](https://github.com/HiepLeHoaiNghia/deciboard/issues/55)) ([784700f](https://github.com/HiepLeHoaiNghia/deciboard/commit/784700f5e916e36f40314640893ffd7403f72a04))

## [0.9.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.8.0...v0.9.0) (2026-12-15)


### Features

* **cli:** ask --reuse says, for each kept answer, whether the item changed since it was answered ([#54](https://github.com/HiepLeHoaiNghia/deciboard/issues/54)) ([3692004](https://github.com/HiepLeHoaiNghia/deciboard/commit/369200465a530b33d74aa625207178b737506106))
* **validate:** warn when two options of an item change the page in exactly the same way ([#53](https://github.com/HiepLeHoaiNghia/deciboard/issues/53)) ([5e80650](https://github.com/HiepLeHoaiNghia/deciboard/commit/5e806504f2c1f934785b44a61b939cd79942ee80))


### Bug Fixes

* **board:** the item rail marks an item whose answer waits for Keep my answer ([#50](https://github.com/HiepLeHoaiNghia/deciboard/issues/50)) ([186e017](https://github.com/HiepLeHoaiNghia/deciboard/commit/186e017ef87736eefb3c6e86a0f7aa6fb686a70e)), closes [#15](https://github.com/HiepLeHoaiNghia/deciboard/issues/15)
* **board:** the rail of the collapsed sidebar counts the items that wait for Keep my answer ([#52](https://github.com/HiepLeHoaiNghia/deciboard/issues/52)) ([4cca067](https://github.com/HiepLeHoaiNghia/deciboard/commit/4cca067c3448f6333e0b62a7f2037b7ff53436d6))

## [0.8.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.7.0...v0.8.0) (2026-12-15)


### Features

* **board:** the person chooses the language of the board; a round without one follows the browser ([#49](https://github.com/HiepLeHoaiNghia/deciboard/issues/49)) ([c731fca](https://github.com/HiepLeHoaiNghia/deciboard/commit/c731fca3b669e7d04b5b966938ffd3c1df2d6734))


### Bug Fixes

* **board:** the final button says why it is shut when answers changed since they were given ([#47](https://github.com/HiepLeHoaiNghia/deciboard/issues/47)) ([98c2817](https://github.com/HiepLeHoaiNghia/deciboard/commit/98c281738a738e72ab2d58867a37aa38887ceae4)), closes [#15](https://github.com/HiepLeHoaiNghia/deciboard/issues/15)
* **board:** the offline page on a phone: a bar that is seen, a board and a menu that are not behind it, heights that follow the visible screen ([#44](https://github.com/HiepLeHoaiNghia/deciboard/issues/44)) ([b118ddb](https://github.com/HiepLeHoaiNghia/deciboard/commit/b118ddb087cac1b766a8f4c6e98fb6a526cb4834))
* **cli:** open --wait prints the result before it closes the board, and revision-smoke says where a command stopped ([#46](https://github.com/HiepLeHoaiNghia/deciboard/issues/46)) ([ce2d818](https://github.com/HiepLeHoaiNghia/deciboard/commit/ce2d81812e72b457dec966cdab39499d1ef92888)), closes [#43](https://github.com/HiepLeHoaiNghia/deciboard/issues/43)
* **host:** saving the answers on Windows no longer fails when the file is busy for a moment ([#48](https://github.com/HiepLeHoaiNghia/deciboard/issues/48)) ([64765e2](https://github.com/HiepLeHoaiNghia/deciboard/commit/64765e23f2bdbf4d50e02bdd270f00f9dbf1ef92)), closes [#43](https://github.com/HiepLeHoaiNghia/deciboard/issues/43)

## [0.7.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.6.0...v0.7.0) (2026-12-14)


### Features

* **board:** a device list for the page under review, with Rotate, the scale and an edge ([#40](https://github.com/HiepLeHoaiNghia/deciboard/issues/40)) ([8dfe0a5](https://github.com/HiepLeHoaiNghia/deciboard/commit/8dfe0a5d9be5c4a994b663d4617303db8edbe67e))
* **board:** Phone / Desktop switch for the page under review ([#38](https://github.com/HiepLeHoaiNghia/deciboard/issues/38)) ([8e55448](https://github.com/HiepLeHoaiNghia/deciboard/commit/8e554481968a67849ebc018d5076293f6dfc87f7))
* **board:** Responsive size for the page under review: drag an edge or type width and height ([#42](https://github.com/HiepLeHoaiNghia/deciboard/issues/42)) ([5c24537](https://github.com/HiepLeHoaiNghia/deciboard/commit/5c245377f394e2ac810a9eda8e3c7f796e4a0663))


### Bug Fixes

* **board:** a phone never shows a blank screen, and the page and menu leave room for the options ([#37](https://github.com/HiepLeHoaiNghia/deciboard/issues/37)) ([9f20a93](https://github.com/HiepLeHoaiNghia/deciboard/commit/9f20a93b3222f8fb0d135e9de48522080bf2d5a4)), closes [#20](https://github.com/HiepLeHoaiNghia/deciboard/issues/20)
* **skill:** tell the agent apart the three things called target, and keep a ui round on the real page ([#35](https://github.com/HiepLeHoaiNghia/deciboard/issues/35)) ([474d8c7](https://github.com/HiepLeHoaiNghia/deciboard/commit/474d8c765e198137ff7546024dc023da02827af3))

## [0.6.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.5.0...v0.6.0) (2026-12-09)


### Features

* **board:** fold the question cards, Export in the menu, and a sidebar that stays readable when narrow or wide ([#34](https://github.com/HiepLeHoaiNghia/deciboard/issues/34)) ([17e0364](https://github.com/HiepLeHoaiNghia/deciboard/commit/17e036466805f703d7491053b61b2f65a4bda2cf))
* **share:** a file the other person answers, with no tunnel, no account and nothing to install ([71010db](https://github.com/HiepLeHoaiNghia/deciboard/commit/71010dbc976eecef1aa26f4304575a41d6fda35e))
* **share:** download the file to send, and load the reply, from the Share panel ([5a8d416](https://github.com/HiepLeHoaiNghia/deciboard/commit/5a8d416133ffcfaebaeacfb635ea845dc502c076))
* **share:** the board warns when its public address stops opening from outside ([0e25c7c](https://github.com/HiepLeHoaiNghia/deciboard/commit/0e25c7c08e2d05b9d1a49398bd883caac369dc87))


### Bug Fixes

* **share:** remove --share-via and the tunnl.gg and Pinggy presets ([9eee1f8](https://github.com/HiepLeHoaiNghia/deciboard/commit/9eee1f894bb0d6ff48a79db76822384a0bf1523d))
* **share:** the 429 message and the agent skill name the next step that needs no tunnel ([ed244cb](https://github.com/HiepLeHoaiNghia/deciboard/commit/ed244cbdfabc87e623a99f9754aa784967d01a84))


### Documentation

* **share:** the tunnel is the main way to share, the answerable file is an option ([58a7f9f](https://github.com/HiepLeHoaiNghia/deciboard/commit/58a7f9faa30554620560a855ae52e597778709b0))

## [0.5.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.4.1...v0.5.0) (2026-12-09)


### Features

* **share:** --share-via and a fallback to tunnl.gg or Pinggy when Cloudflare refuses ([435fd04](https://github.com/HiepLeHoaiNghia/deciboard/commit/435fd04bdd7c6ca6b32e5ff8baf33989dc5502be))

## [0.4.1](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.4.0...v0.4.1) (2026-12-09)


### Bug Fixes

* **board:** the sidebar no longer scrolls sideways when a card has long options and a trail of changes ([2527dae](https://github.com/HiepLeHoaiNghia/deciboard/commit/2527daec67c8ea1b8f82ff991ee58f2b93c587e2))
* **tunnel:** say in plain words when Cloudflare limits quick tunnels (429) or the machine has no root certificates ([96557e8](https://github.com/HiepLeHoaiNghia/deciboard/commit/96557e8802255a877c22668466f31c8bf786b890))

## [0.4.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.3.4...v0.4.0) (2026-12-09)


### Features

* **board:** a change of an answer is a row: what it was, an arrow, what it is, when ([b7d652f](https://github.com/HiepLeHoaiNghia/deciboard/commit/b7d652fec6d0aa70ca4052d65fe7c1793340d478))
* **board:** the card shows the latest change of an answer and folds the earlier ones ([cb7ee8d](https://github.com/HiepLeHoaiNghia/deciboard/commit/cb7ee8d22369eb15ab3495df20e8b261bdaaf088))
* **board:** the floating menu is dragged by its handle, stays inside the page, folds, and remembers where it is ([2b40436](https://github.com/HiepLeHoaiNghia/deciboard/commit/2b40436f96d68c798b5a457a6a070fa3313ac467))
* **board:** the Share panel is a compact popover: one line per link, choices behind it, new link on demand ([cd22e58](https://github.com/HiepLeHoaiNghia/deciboard/commit/cd22e58016fb8f2160e22eaae6c900dabedba6bc))


### Documentation

* **readme:** how to upgrade, and a visible link to the npm page, in the four READMEs ([52f1d4a](https://github.com/HiepLeHoaiNghia/deciboard/commit/52f1d4a93c25ed7e3e334d1a3cc27f3394f195a1))


### Refactoring

* **board:** the share panel's small parts (choices, agent request, why) live in share-parts.tsx ([34854aa](https://github.com/HiepLeHoaiNghia/deciboard/commit/34854aa5b5447538d955588833ccc4dd0bad6f3f))

## [0.3.4](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.3.3...v0.3.4) (2026-12-08)


### Documentation

* **readme:** what to expect on a clean machine, in the vi, zh-CN and ja quick starts ([3a658e7](https://github.com/HiepLeHoaiNghia/deciboard/commit/3a658e7d9f4a662a67021db1706d5f4f9bfdcd8e))

## [0.3.3](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.3.2...v0.3.3) (2026-12-08)


### Documentation

* **readme:** add Try in browser CTA bar and zh-CN/ja/vi translations ([#26](https://github.com/HiepLeHoaiNghia/deciboard/issues/26)) ([3e2db84](https://github.com/HiepLeHoaiNghia/deciboard/commit/3e2db8425bc1a19973973be3c8779bb38918e377))

## [0.3.2](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.3.1...v0.3.2) (2026-12-08)


### Bug Fixes

* **readme:** quick start says what a clean Windows, Ubuntu and macOS machine really does ([230b8e5](https://github.com/HiepLeHoaiNghia/deciboard/commit/230b8e5717d67e8de25e575c5c6dff0ef82a76ca))

## [0.3.1](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.3.0...v0.3.1) (2026-12-08)


### Bug Fixes

* **tunnel:** never take api.trycloudflare.com for the quick tunnel address ([3d8f9a6](https://github.com/HiepLeHoaiNghia/deciboard/commit/3d8f9a6cf1d5a261e1d90fde00a8986e0fe12751))
* **tunnel:** run the quick tunnel over http2 so it connects where UDP is blocked ([812a0e8](https://github.com/HiepLeHoaiNghia/deciboard/commit/812a0e8e53feef049ab79c31715e2b09e2903ba0))

## [0.3.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.2.0...v0.3.0) (2026-12-08)


### Features

* **board:** Decided needs a choice, and a change request locks the options ([34d7cf1](https://github.com/HiepLeHoaiNghia/deciboard/commit/34d7cf179cca0c2da6dfe8ee8840cdd46fcc8beb))
* **board:** highlights follow their element; floating round menu; press a chosen option again to take it back ([2658c1e](https://github.com/HiepLeHoaiNghia/deciboard/commit/2658c1e478a933674d5d3b2dee4b399c51cf7d48))
* **board:** per-decision verdict (decided / note / change) held until the final button ([fd29543](https://github.com/HiepLeHoaiNghia/deciboard/commit/fd29543e31a13360adaff15f0d8e7c91f8565c18))
* **board:** send a change request to the agent at once, and lock the board while it revises ([2aa84d1](https://github.com/HiepLeHoaiNghia/deciboard/commit/2aa84d19b839260576c67502dcb10ad1136e5c53))
* **board:** Undo send reopens a round whose change requests were sent ([d9612df](https://github.com/HiepLeHoaiNghia/deciboard/commit/d9612dffc2c15cad09a7d11ca35151211cf7e77a))
* **cli:** --share, --share-cmd and --share-match on open and ask ([5ad7999](https://github.com/HiepLeHoaiNghia/deciboard/commit/5ad7999fe0afc058392ea52e30353a28f079ac7d))
* **cli:** deciboard share link | list | revoke ([70245b3](https://github.com/HiepLeHoaiNghia/deciboard/commit/70245b33fa2c3f1e45e18b7487e122f81ec77faa))
* **cli:** doctor, a confirmed cloudflared install for --share, and a README quick start ([1ba42c9](https://github.com/HiepLeHoaiNghia/deciboard/commit/1ba42c91117cc50d62fb1c7acb5b5b6b3b4d7a40))
* **host:** warn about tunnel set-ups that leave the shared frame blank ([34962aa](https://github.com/HiepLeHoaiNghia/deciboard/commit/34962aa721a57260bf09ff3f2a467a4aeb1cf18b))
* **share:** Share explains what is missing before a tunnel is set up ([cd4bd5e](https://github.com/HiepLeHoaiNghia/deciboard/commit/cd4bd5ef8e5a3e9409bed897ecf0c5d590aecc35))
* **share:** share links on the host, the Share button and MCP tools ([11c689c](https://github.com/HiepLeHoaiNghia/deciboard/commit/11c689cedbc06519bac1b97cc7571c774f9e1807))
* **share:** token store for revocable share links ([0e5d522](https://github.com/HiepLeHoaiNghia/deciboard/commit/0e5d522e5e7eefb85a175a67716bd2bd7966a788))
* **tunnel:** deciboard tunnel setup | status | start | stop | run, and MCP tools ([5d02073](https://github.com/HiepLeHoaiNghia/deciboard/commit/5d02073e85049032e742fabee066ff446cf866ff))
* **tunnel:** download a pinned cloudflared (asked, sha256 checked) and run CI on ubuntu, macOS and Windows ([5b393d1](https://github.com/HiepLeHoaiNghia/deciboard/commit/5b393d14b5fcd45f0c98120ec6051f14c48c4258))


### Bug Fixes

* the MCP launcher recognises Windows npx/node_modules paths; e2e smokes made to run on Windows and Linux ([6d86ce2](https://github.com/HiepLeHoaiNghia/deciboard/commit/6d86ce2d23295d29032d1d7652365167ba3506d9))


### Performance

* **proxy:** compress text answers to the browser (brotli/gzip) ([d1596db](https://github.com/HiepLeHoaiNghia/deciboard/commit/d1596db30a6a938ebd492ff14938831cee490302))


### Documentation

* **cli:** --share flags in --help ([06d5dd5](https://github.com/HiepLeHoaiNghia/deciboard/commit/06d5dd59c82dc8dfa560194f5452a01b9604d0af))
* **readme:** add Glama MCP server badge and directory listing section ([#23](https://github.com/HiepLeHoaiNghia/deciboard/issues/23)) ([3435548](https://github.com/HiepLeHoaiNghia/deciboard/commit/3435548f8fd7e4fdc33bdefcb2e47a9f6f54aff0))
* what can be pressed when on a decision card ([fa649ab](https://github.com/HiepLeHoaiNghia/deciboard/commit/fa649abf950d7a9867daf66dfa68d48aed5bab05))

## [0.2.0](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.1.2...v0.2.0) (2026-12-07)


### Features

* add live interactive static demo for GitHub Pages ([cb2bce8](https://github.com/HiepLeHoaiNghia/deciboard/commit/cb2bce88702a0f326e71fc6965f25fb8b67f2746))
* **seo:** add live demo SEO metadata, OG card, sitemap, and MCP Registry manifest ([#21](https://github.com/HiepLeHoaiNghia/deciboard/issues/21)) ([492e23e](https://github.com/HiepLeHoaiNghia/deciboard/commit/492e23edb46f0676a111754e7ce250cdb4322332))


### Documentation

* add optional Pro Packs section to README ([#19](https://github.com/HiepLeHoaiNghia/deciboard/issues/19)) ([570d9a0](https://github.com/HiepLeHoaiNghia/deciboard/commit/570d9a00959e3e254330a31fd27e31e8666e691c))
* **brand:** add D6 db-ligature logo to README and live demo ([#18](https://github.com/HiepLeHoaiNghia/deciboard/issues/18)) ([26c8fb8](https://github.com/HiepLeHoaiNghia/deciboard/commit/26c8fb8959287aa3db65dce0343ceb64c4728cf8))

## [0.1.2](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.1.1...v0.1.2) (2026-12-03)


### Documentation

* add visual demos and simplify README ([#13](https://github.com/HiepLeHoaiNghia/deciboard/issues/13)) ([41d55af](https://github.com/HiepLeHoaiNghia/deciboard/commit/41d55afa62b68d3756ebd63180b91eda59560fa7))

## [0.1.1](https://github.com/HiepLeHoaiNghia/deciboard/compare/v0.1.0...v0.1.1) (2026-12-03)


### Documentation

* **setup:** simplify README and skills with npm and GitHub install options ([5587a08](https://github.com/HiepLeHoaiNghia/deciboard/commit/5587a0842d930ac2bab834b839e2eb145af57b95))

## 0.1.0 (2026-12-03)


### Features

* Deciboard, a decision board for AI coding agents ([ce39a92](https://github.com/HiepLeHoaiNghia/deciboard/commit/ce39a9246527d1720e91b21d01e6151304a4a226))
* **host:** support opt-in --inject-cookie for client-side SPA auth ([#9](https://github.com/HiepLeHoaiNghia/deciboard/issues/9)) ([4f35b0e](https://github.com/HiepLeHoaiNghia/deciboard/commit/4f35b0e2080d4088cd4e75657f0d1e7c83aa3839))
* **host:** support public tunnel sharing via --public-url and --public-frame-url ([#8](https://github.com/HiepLeHoaiNghia/deciboard/issues/8)) ([095657e](https://github.com/HiepLeHoaiNghia/deciboard/commit/095657e266998ded705abc2c23870c705fd02b8e))


### Bug Fixes

* **security:** filter inserted HTML by an allowlist, keep local cookies from a remote target, answer to the board's origin ([#5](https://github.com/HiepLeHoaiNghia/deciboard/issues/5)) ([9434368](https://github.com/HiepLeHoaiNghia/deciboard/commit/94343689a0b1afb68abf6f5f0c8af465e53de9dd))
* **security:** serve the page under review from its own origin; leave symbolic links of a project alone ([#4](https://github.com/HiepLeHoaiNghia/deciboard/issues/4)) ([9bef83c](https://github.com/HiepLeHoaiNghia/deciboard/commit/9bef83c84fa22e38b91bcbca05227e38293d1b2f))
* **setup:** follow a one-line [@import](https://github.com/import) of the Claude Code rule file; start the first release at 0.1.0 ([#2](https://github.com/HiepLeHoaiNghia/deciboard/issues/2)) ([3c1f2ed](https://github.com/HiepLeHoaiNghia/deciboard/commit/3c1f2edc9a75eeb9cd6bcb814aa27aab12606704))
