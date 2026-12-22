# Contributing

This page takes you from an idea to a pull request (PR). You need Node.js 22 or later, `git` and the `claude` command.

## Where files go

| You want to add | Put it here |
|---|---|
| The plugin manifest | `plugins/<plugin>/.claude-plugin/plugin.json` (only this file goes into `.claude-plugin/`) |
| A skill | `plugins/<plugin>/skills/<name>/SKILL.md` |
| An agent | `plugins/<plugin>/agents/<name>.md` |
| Hooks | `plugins/<plugin>/hooks/hooks.json` |
| An MCP server (gives Claude more tools) | `plugins/<plugin>/.mcp.json` |
| Helper scripts | `plugins/<plugin>/scripts/` |
| The plugin's documentation | `plugins/<plugin>/README.md` |
| The plugin's versions | `plugins/<plugin>/CHANGELOG.md` |
| Evals (checks of how its agents behave) | `evals/<plugin>/<case>/` ([evals/README.md](evals/README.md)) |
| Tests of its scripts | `tests/<name>.test.mjs` (not installed with the plugin) |
| The catalog entry | `.claude-plugin/marketplace.json` |

A plugin folder without `plugin.json` is a planned plugin. Its `README.md` must have the line `Status: planned`,
and it must not be in the catalog.

## Add a plugin

1. Create a branch from `main`.
2. Create the plugin folder, or take a planned one.
3. Add `.claude-plugin/plugin.json` (see "Manifest fields").
4. Add the components. Read [docs/PLUGIN-GUIDELINES.md](docs/PLUGIN-GUIDELINES.md) first.
5. Write `CHANGELOG.md` with a section for the version ([docs/RELEASES.md](docs/RELEASES.md)), and `README.md`: what the plugin does, how to install it, how to use it, what it needs. Remove `Status: planned` if it is there.
6. Add an entry to `plugins` in `.claude-plugin/marketplace.json`:

   ```json
   {
     "name": "my-plugin",
     "source": "./plugins/my-plugin",
     "description": "What the plugin does, in one sentence"
   }
   ```

7. Add the plugin to the "Plugins" table in the root [README.md](README.md).
8. Add its token cost to [docs/COST-BASELINE.md](docs/COST-BASELINE.md).
9. Run the checks, try the plugin, and open a PR.

## Change a plugin

1. Make the change.
2. Increase `version` in `plugin.json`. [docs/RELEASES.md](docs/RELEASES.md) says which number to increase.
3. Add a section for the new version to `CHANGELOG.md`.
4. If you changed a name or a description of a component, update [docs/COST-BASELINE.md](docs/COST-BASELINE.md).
5. Run the checks, try the plugin, and open a PR.

## Manifest fields

```json
{
  "name": "my-plugin",
  "version": "1.0.0",
  "description": "What the plugin does, in one sentence",
  "author": { "name": "Your name" },
  "keywords": ["review", "architecture"]
}
```

| Field | Required here | Rule |
|---|---|---|
| `name` | yes | kebab-case. The same as the folder name and the catalog entry. It is permanent |
| `version` | yes | `MAJOR.MINOR.PATCH`. Only here, never in the catalog |
| `description` | yes | One sentence. Users read it before they install |
| `author` | yes | A person or a team |
| `keywords` | no | Words that people search for |
| `dependencies` | no | See "Dependency rules" |

## Dependency rules

- Depend on another plugin only when yours does not work without it.
- Depend only on plugins from this marketplace.
- Set a version range that you tested: `{ "name": "research-tools", "version": "^1.0.0" }`.
  Claude Code finds the version by release tag, so the other plugin must have a tag ([docs/RELEASES.md](docs/RELEASES.md)).
- Do not read files of another plugin. Call its skill or agent by the full name, for example `research-tools:researcher`.
  An agent can load a skill of another plugin with the `Skill` tool, or with `skills:` in its file.
- To share code, keep one source in `shared/` and copy it. For the guard: change `shared/agent-guard/`, run
  `node scripts/sync-shared.mjs`, and increase the version of each plugin that has a copy.
- Do not make a circle: if A depends on B, B must not depend on A.

## Checks

Run these commands before you open a PR. CI (GitHub Actions) runs the same scripts.

```bash
node --test scripts/check.test.mjs
```

```bash
node --test "tests/*.test.mjs"
```

```bash
node scripts/check.mjs --base origin/main
```

To try a plugin in one session without installing it (add one `--plugin-dir` for each plugin that it needs):

```bash
claude --plugin-dir plugins/<plugin>
```

To try the real install, use a local copy of the marketplace:

```bash
claude plugin marketplace add ./
```

```bash
claude plugin install <plugin>@dev-digest-ai-marketplace
```

If you already added this marketplace from GitHub, the local copy replaces it, because both have the same name.
Add the GitHub one again after the test.

## Pull request checklist

GitHub puts the checklist into each new PR: [.github/pull_request_template.md](.github/pull_request_template.md).
Change one plugin per PR. It is then easy to review and to roll back.

The owners in [CODEOWNERS](CODEOWNERS) review the PR. After the merge, they make the release tag.
