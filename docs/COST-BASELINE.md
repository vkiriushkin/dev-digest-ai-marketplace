# Cost baseline

A plugin costs tokens also when nobody uses it. The names and descriptions of its skills, agents and commands are
in the context of every session. This page keeps the numbers, so that a PR can show when the cost grows.

- **Always-on**: tokens added to every session. Every user pays this. Keep it low.
- **On-invoke**: tokens added when one skill or agent runs.

## Measure

```bash
claude --plugin-dir plugins/<plugin> plugin details <plugin>
```

Copy the numbers from "Projected token cost". They are estimates. The cost of MCP tools is not in them:
run `/context` in a session with the plugin and read "MCP tools".

## Baseline

| Plugin | Version | Always-on | Largest on-invoke | Claude Code | Date |
|---|---|---|---|---|---|
| `engineering-paved-path` | 1.0.0 | ~1,597 | `react-testing-library` ~7.6k | 2.1.352 | 2026-12-22 |
| `sdd-engineering` | 1.0.0 | ~1,354 | `spec-creator` ~9k | 2.1.352 | 2026-12-22 |
| `architecture-review` | 1.0.0 | ~186 | `architecture-reviewer` ~4.3k | 2.1.352 | 2026-12-22 |
| `research-tools` | 1.0.0 | ~112 | `researcher` ~2.4k | 2.1.352 | 2026-12-22 |

`sdd-engineering` installs the other three, so its users pay about 3,250 always-on tokens in total.

## When the number grows

- Write the reason in the PR.
- First try to make the descriptions shorter. Then test that Claude still starts the skill at the right time.
- If a plugin has 2,000 always-on tokens or more, split it. Claude Code itself highlights this level for plugins
  in the official marketplace.
