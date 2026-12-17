<!-- plan-exempt — documentation of the repository security setup. living-docs-exempt — this is the living doc itself. -->
# Security setup of this repository

What protects the code, the dependencies and the release, and how to check each part. The policy for people who find a problem is `SECURITY.md`.

## On GitHub (Settings, not files)

| Setting | State | Check |
|---|---|---|
| Ruleset "Protect main": no deletion, no force push, a pull request and the three `test` checks before a merge | on | `gh api repos/HiepLeHoaiNghia/deciboard/rulesets` |
| Squash merge only; branches deleted after a merge | on | `gh api repos/HiepLeHoaiNghia/deciboard --jq '{allow_squash_merge, allow_merge_commit, allow_rebase_merge, delete_branch_on_merge}'` <!-- plan-exempt — docs. living-docs-exempt — the doc itself --> |
| Secret scanning and push protection (a push with a recognised token is refused) | on | `gh api repos/HiepLeHoaiNghia/deciboard --jq .security_and_analysis` |
| Dependabot alerts and security updates | on | the Security tab; `gh api repos/HiepLeHoaiNghia/deciboard/dependabot/alerts --jq length` |
| Private vulnerability reporting (`SECURITY.md` sends reporters there) | on | `gh api repos/HiepLeHoaiNghia/deciboard/private-vulnerability-reporting --jq .enabled` |
| Default token of a workflow | read only | `gh api repos/HiepLeHoaiNghia/deciboard/actions/permissions/workflow` |

The repository secret `NPM_TOKEN` publishes to npm. Rotate it when the person who set it leaves; npm provenance (`"provenance": true`) ties each published version to the workflow run that built it.

## In files

- `.github/dependabot.yml`: weekly version updates for npm and for the actions, grouped (one pull request per kind and week). Titles start with `chore(deps)` and `ci(deps)`, which release-please does not turn into a release.
- `.github/workflows/codeql.yml`: CodeQL for the TypeScript on every pull request to `main`, on every push to `main` and every Monday. Not a required check: it must never hold a merge. Results: the Security tab, Code scanning.
- Every action in `.github/workflows/` is pinned to a **commit SHA** with the tag in a comment (`@<sha> # v4`). A tag can be moved to other code; a SHA cannot. Dependabot updates the SHA and the comment together.
- Workflows ask for the least: `contents: read` at the top, and a job that must write says so itself (`release-please`: contents and pull requests; `publish` and the registry job: `id-token` for provenance and for the registry login).
- `.github/CODEOWNERS`: the workflows, the release files, `SECURITY.md` and `server.json` are listed on their own.
- `pnpm audit` is clean. `package.json` has `pnpm.overrides` for four build-time packages (`minimatch` and `semver` under `vite-plugin-dts`) whose parent pins a version with a known denial-of-service bug; remove an override when its parent updates (`pnpm why minimatch`).

## When something changes

- A new action: pin it to a SHA (`gh api repos/<owner>/<name>/git/ref/tags/<tag>`; if the type is `tag`, read the commit under it) and write the tag in a comment.
- A new workflow: give it `permissions:` at the top; never leave the default.
- A new secret: only as a repository secret, never in a file, an issue or a log; secret scanning checks the push, not what is already public.
- Before a release: `pnpm audit`, and look at the Security tab (Dependabot, Code scanning, Secret scanning) for open alerts.

The checklist that this page was made from, for any repository, is in MemoryGrid: `knowledge/blueprints/drafts/open-source-repo-readiness`.
