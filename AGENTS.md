# dev-digest-ai-marketplace

A Claude Code plugin marketplace. The catalog is `.claude-plugin/marketplace.json`.
Each plugin lives in `plugins/<plugin>/`. A folder without `plugin.json` is a planned plugin.

## Commands

- `node scripts/check.mjs --base origin/main` — all checks. Run it before every commit.
- `node --test scripts/check.test.mjs "tests/*.test.mjs"` — tests of the check script and of the plugin scripts.
- `node scripts/sync-shared.mjs` — copy `shared/agent-guard/` into the plugins after you change it.
- `claude --plugin-dir plugins/<plugin>` — try a plugin in one session, without installing it.

The catalog site is in `site/`. Run these commands there, after `npm ci --ignore-scripts`:

- `npm run dev` — the site with sample data. `npm run dev:real` — the site with the plugins of this repository.
- `npm run typecheck && npm test && npm run test:e2e && npm run build` — all checks of the site.

## Read when

- You add or change a plugin → `CONTRIBUTING.md` (steps, manifest fields, dependency rules).
- You write a skill, agent, hook or MCP config → `docs/PLUGIN-GUIDELINES.md`.
- You choose a version, make a release or roll back → `docs/RELEASES.md`.
- You add a hook or a script, or a release is unsafe → `docs/SECURITY.md`.
- You change the instructions of an agent or a skill → `evals/README.md`. Evals cost money: ask the user before you run them.
- You change a component name or description → `docs/COST-BASELINE.md`.
- You work on the catalog site → `site/README.md`. What the site must do → `docs/SITE-SPEC.md`.

## Easy to get wrong

- `version` is only in `plugin.json`. Increase it in every PR that changes the plugin.
- Plugin agents ignore `hooks`, `permissionMode`, `mcpServers` and `initialPrompt`. A guard there does nothing.
- A plugin cannot use files outside its folder. Use `"${CLAUDE_PLUGIN_ROOT}"/...`.
- Never name DevDigest or its folders in a plugin. Plugins must work in any project.
- Plugin names are permanent.

Keep each rule in one place: the pages above. Do not copy them here.
