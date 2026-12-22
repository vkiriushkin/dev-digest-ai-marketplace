# engineering-paved-path

Best practices for a TypeScript stack, as skills. A "paved path" is the way of work that a team recommends.
Claude loads a skill by itself when your task needs it.

## Install

```bash
claude plugin marketplace add vkiriushkin/dev-digest-ai-marketplace
```

```bash
claude plugin install engineering-paved-path@dev-digest-ai-marketplace
```

## Use

Work as usual. For example, "add an endpoint that cancels an order" makes Claude load the Fastify and the
architecture skills. You can also start a skill by hand:

```text
/engineering-paved-path:onion-architecture audit the orders module
```

## Skills

| Skill | Use it for |
|---|---|
| **Architecture** | |
| `onion-architecture` | Where backend code goes, and which way imports may go. Rules have IDs, for example `ONION-RT-02` |
| `frontend-ui-architecture` | Where components, hooks, helpers and types go, and when to split a component |
| **Backend** | |
| `fastify-best-practices` | Routes, plugins, validation, errors, logging |
| `drizzle-orm-patterns` | Schema, queries, relations, transactions, migrations |
| `postgresql-table-design` | Tables, data types, indexes, constraints |
| `zod` | Schemas, parsing, error messages, types |
| **Frontend** | |
| `react-best-practices` | Components, state, hooks, and common mistakes |
| **Tests** | |
| `unit-testing` | Stable vitest unit tests: fixed clock, cleanup, fakes only at the edges |
| `react-testing-library` | Component tests from the user's point of view |
| **General** | |
| `typescript-expert` | Types, performance of the compiler, migrations |
| `security` | Review against the OWASP Top 10 (the most common web risks) |
| `mermaid-diagram` | Diagrams in Markdown |

## When rules disagree

The first source in this list wins:

1. The rules of your project (`AGENTS.md`, `CLAUDE.md`).
2. The two architecture skills: **where** code goes.
3. The other skills: **how** to write it.

Some skills use another library in their examples (for example, `security` shows Express and MongoDB).
Follow the idea, and use the libraries of your project.

## Who uses this plugin

- `architecture-review` takes its rules from the two architecture skills.
- `sdd-engineering` gives each file of a plan the skills that fit it.

## What it needs

No other plugin and no settings. It has no hooks. One script, `typescript-expert/scripts/ts_diagnostic.py`, runs
only when Claude uses it: it reads your TypeScript setup and starts the `tsc` of your project.
`onion-architecture` has an optional configuration for dependency-cruiser, a tool that checks imports.

## Sources and licences

Some skills were written by other people. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Versions: [CHANGELOG.md](CHANGELOG.md)
