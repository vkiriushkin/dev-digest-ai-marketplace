## What and why

<!-- What changes for a user of the plugin? -->

## Checklist

- [ ] The PR changes one plugin only.
- [ ] `version` in `plugin.json` is higher, and the number follows `docs/RELEASES.md`.
- [ ] `CHANGELOG.md` has a section for this version.
- [ ] `node --test scripts/check.test.mjs "tests/*.test.mjs"` and `node scripts/check.mjs --base origin/main` pass.
- [ ] I tried the plugin in Claude Code.
- [ ] If the instructions of an agent or a skill changed, I ran its evals (`evals/README.md`).
- [ ] The plugin's `README.md` and the root `README.md` are up to date.
- [ ] `docs/COST-BASELINE.md` is up to date.
- [ ] There are no secrets and no absolute paths (`docs/SECURITY.md`).
- [ ] New or changed hooks, scripts and MCP servers are described below.

## Hooks, scripts and MCP servers

<!-- What runs on the user's machine, and when? Write "None" if nothing changed. -->
