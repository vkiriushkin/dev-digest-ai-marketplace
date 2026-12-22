# dev-digest-ai-marketplace

A private Claude Code plugin marketplace. A marketplace is a catalog of plugins.
A plugin is a folder with skills, agents, hooks or MCP servers that installs as one unit.

## Plugins

| Plugin | What it does | Needs |
|---|---|---|
| [sdd-engineering](plugins/sdd-engineering/README.md) | Spec-Driven Development: spec, plan, code, tests, check | the three plugins below |
| [architecture-review](plugins/architecture-review/README.md) | Reviews a change against architecture rules | `engineering-paved-path` |
| [research-tools](plugins/research-tools/README.md) | A read-only agent that finds facts and proves them | none |
| [engineering-paved-path](plugins/engineering-paved-path/README.md) | Best practices for a TypeScript stack, as skills | none |

```mermaid
flowchart TD
  SDD["sdd-engineering"] --> RT["research-tools"]
  SDD --> AR["architecture-review"]
  SDD --> PP["engineering-paved-path"]
  AR --> PP
```

An arrow means "depends on". Claude Code installs the needed plugins automatically.

## Install

You need read access to this repository, and git credentials saved on your machine.
Claude Code does not ask for a password here. To save the credentials, run
`gh auth login`, then `gh auth setup-git`.

```bash
claude plugin marketplace add vkiriushkin/dev-digest-ai-marketplace
```

```bash
claude plugin install <plugin>@dev-digest-ai-marketplace
```

## Update

Auto-update is off by default. To turn it on, open `/plugin` in Claude Code,
go to **Marketplaces**, select this marketplace and turn on auto-update.

To update one plugin by hand:

```bash
claude plugin update <plugin>@dev-digest-ai-marketplace
```

Then run `/reload-plugins` in an open session, or start a new one.

## Layout

| Path | What it is |
|---|---|
| `.claude-plugin/marketplace.json` | The catalog: one entry per plugin |
| `plugins/<plugin>/` | One folder per plugin |
| `shared/agent-guard/` | The guard code that three plugins copy |
| `tests/` | Tests of the plugin scripts. They are not installed |
| `evals/` | Checks of how the agents behave. They use a model and are not installed |
| `scripts/check.mjs` | All checks. CI (GitHub Actions) runs the same script |
| `docs/` | Guidelines, security, releases, token cost, site spec |
| `CODEOWNERS` | Who reviews changes |
| `AGENTS.md` | Entry point for coding agents |

## Contribute

Start with [CONTRIBUTING.md](CONTRIBUTING.md). It shows where files go and what to run.
