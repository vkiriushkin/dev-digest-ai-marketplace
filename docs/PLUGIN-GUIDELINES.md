# Plugin guidelines

How to write a plugin that works on another person's machine. For the steps and the file locations, read
[CONTRIBUTING.md](../CONTRIBUTING.md).

## Scope

- One plugin solves one job. A user installs the whole plugin, not a part of it.
- Split a plugin when users need only half of it.
- A plugin must work in any project. Do not name one project, its folders or its packages.
  Only `THIRD-PARTY-NOTICES.md` may name a project: the source of a copied file.
  `scripts/check.mjs` finds the names of DevDigest and its packages. If a plugin needs something from the project, write it in the plugin's README.

## Names

- Use kebab-case. Do not start with `claude-`, `anthropic-` or `cc-plugin-`: these are reserved.
- Names are permanent. A new name breaks every install. If you must rename or remove a plugin, add it to `renames`
  in `marketplace.json` ([RELEASES.md](RELEASES.md)).
- Components get a prefix. The skill `foo` in the plugin `bar` runs as `/bar:foo`, and the agent becomes `bar:foo`.
  Update every reference when you move a component from another repository.

## Descriptions

- Claude reads the description of a skill or an agent to decide when to use it. Say what it does and when to use it.
- Descriptions are in the context of every session, also when nobody uses the plugin. Keep them short.
  [COST-BASELINE.md](COST-BASELINE.md) shows how to measure this.

## Paths

- Claude Code copies the plugin folder to a cache. Files outside the folder are not there.
- For files of the plugin, use `"${CLAUDE_PLUGIN_ROOT}"/...`. Keep the quotes: the path can have spaces.
- For saved state, use `${CLAUDE_PLUGIN_DATA}`. The plugin folder changes with every version.
- For temporary files that Bash writes, use `$TMPDIR`. A sandboxed session cannot write outside the project.
- Do not use absolute paths such as `/Users/name/...`.

## Agents and guards

- Claude Code ignores `hooks`, `permissionMode`, `mcpServers` and `initialPrompt` in a plugin agent.
  `claude plugin validate` does not warn about it. `scripts/check.mjs` reports it as an error.
- So a guard in the agent file does nothing. Put it in `hooks/hooks.json`. This hook runs for every session, so it must
  look at `agent_type` and do nothing for other agents. Use `shared/agent-guard/` and a `hooks/guard-profiles.json`.
- Limit an agent with `tools` in its file. For example, a read-only agent gets no `Edit` and no `Write`.
  An agent with `Bash` is not read-only.

## Instructions

- A `CLAUDE.md` inside a plugin is not loaded. Put the instructions in a skill.
- Keep `SKILL.md` short. Move long references to other files in the skill folder and link them.

## Official docs

- [Plugin components](https://code.claude.com/docs/en/plugins/components)
- [Create a marketplace](https://code.claude.com/docs/en/plugins/create-marketplace)
- [Plugin dependencies](https://code.claude.com/docs/en/plugins/dependencies)
