# research-tools

A read-only agent that finds facts and proves each one. Ask it one question. It gives a short answer with
`file:line` links or sources, and it says what it could not find.

## Install

```bash
claude plugin marketplace add vkiriushkin/dev-digest-ai-marketplace
```

```bash
claude plugin install research-tools@dev-digest-ai-marketplace
```

## Use

Ask Claude in your own words, or name the agent:

> Use research-tools:researcher. Where do we check that a user may cancel an order?

| You want | Example question |
|---|---|
| To find code | Where do we send emails, and what starts it? |
| To understand a flow | What happens between "Pay" and the receipt? |
| To know why something changed | Why did the timeout go from 5 to 30 seconds? |
| Facts from external docs | Does Fastify 5 validate the response body by default? |
| Both | Does our database setup follow the official advice? |

Tips:

- Ask **one** question at a time. For three questions, ask Claude to start three researchers in parallel.
- If the question is not clear, the agent returns "Clarification needed" with options. Answer, and it runs again.

## What you get

| Part of the report | What it holds |
|---|---|
| Answer | 1–3 sentences |
| Findings | Each fact, with a confidence: high, medium or low |
| Evidence | `file:line`, a commit, or a source link |
| Not found | What it looked for, and where |
| Open questions | What a person must decide |

## What is inside

| Part | Name | What it does |
|---|---|---|
| Agent | `research-tools:researcher` | Repository research, external research, or both. Model: Sonnet |
| Hook | guard | Blocks each Bash command of the agent that is not on a read-only list |

## What it needs

- No other plugin. `sdd-engineering` uses this plugin.
- It reads `AGENTS.md`, `CLAUDE.md` and `INSIGHTS.md` if your project has them.
- Optional: `gh`, to read pull requests and issues.
- Optional: `"protected": ["path/**"]` in `.claude/engineering-plugins.json`, to keep the agent's Bash commands out of a folder.
- **Network:** external research uses web search. The agent is told to send only general terms, never your code or data.

## Limits

The guard is a hook that checks the tool calls of this plugin's own agent. It does nothing in your main session
and for other agents. It needs Node.js 22 or later.

It stops mistakes. It is **not** a security boundary: it checks the text of a command, and if Claude Code cannot
start a hook, the call is not blocked. Keep your normal permission rules and the sandbox on.

Versions: [CHANGELOG.md](CHANGELOG.md)
