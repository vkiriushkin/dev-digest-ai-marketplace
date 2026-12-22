# sdd-engineering

Spec-Driven Development (SDD) with agents. You describe a feature. The plugin turns it into a spec, a plan, code and
tests. Then a separate agent checks the result against the spec.

Use it for a feature with several files or open questions. For a small fix, ask Claude directly: it is cheaper.

## Install

```bash
claude plugin marketplace add vkiriushkin/dev-digest-ai-marketplace
```

```bash
claude plugin install sdd-engineering@dev-digest-ai-marketplace
```

Claude Code also installs the plugins that this one needs:

```mermaid
flowchart TD
  SDD["sdd-engineering"] --> RT["research-tools"]
  SDD --> AR["architecture-review"]
  SDD --> PP["engineering-paved-path"]
  AR --> PP
```

| Plugin | What this plugin takes from it |
|---|---|
| `research-tools` | `researcher` finds facts for the spec and the plan |
| `architecture-review` | `architecture-reviewer` checks the finished code |
| `engineering-paved-path` | Coding rules for each file |

## How it works

```mermaid
flowchart LR
  A["Your request"] --> B["spec-creator"]
  B --> C{"You approve the spec"}
  C --> D["plan-spec"]
  D --> E{"You answer decisions"}
  E --> F["run-plan: code and tests"]
  F --> G["Checks"]
  G -->|gaps, at most 2 rounds| F
  G -->|pass| H["Docs and commit offer"]
```

| Step | You do | What runs | Result |
|---|---|---|---|
| 1. Spec | Ask for a spec, answer questions | `spec-creator`, `researcher` | `specs/SPEC-NN-<slug>.md` |
| 2. Approval | Read the spec and approve it | nothing | `Status: approved` |
| 3. Plan | `/sdd-engineering:plan-spec <spec>` | `implementation-planner`, `researcher` | `plans/PLAN-NN-<slug>.md` |
| 4. Build | `/sdd-engineering:run-plan <plan>` | `implementer` for each work package, then `test-writer` | Code and tests |
| 5. Check | Answer only if it stops | `plan-verifier` and `architecture-reviewer` | `PASS`, or a list of gaps |
| 6. Finish | Accept or drop proposals | `doc-writer`, `engineering-insights` | Docs, lessons, a commit offer |
| 7. Look back | `/sdd-engineering:workflow-retro` | A script that counts, and Claude | `docs/retros/RETRO-….md` |

Start steps 4 and 7 in a **new session**. Everything they need is in files, and a short context costs less.

## First example

1. Ask for the spec:

   > Use sdd-engineering:spec-creator. Customers want to download their orders as a CSV file.

2. Answer its questions. Read `specs/SPEC-01-order-export.md`. If it is right, say "I approve this spec".
3. Make the plan:

   ```text
   /sdd-engineering:plan-spec specs/SPEC-01-order-export.md
   ```

   The first time, Claude also offers to create the [settings file](docs/settings.md) with your test commands. Say yes:
   without it, no agent can run a test.
4. In a new session, build it:

   ```text
   /sdd-engineering:run-plan plans/PLAN-01-order-export.md
   ```

5. Read the report. Try the feature. Say yes to the commit. The plugin never pushes and never opens a pull request.

## Skills

| Skill | Who starts it | What it does |
|---|---|---|
| `plan-spec` | Only you | Checks the spec, runs the planner, asks you each open decision |
| `run-plan` | Only you | Runs the agents in order. Stops when you must decide |
| `workflow-retro` | Only you | Shows tokens, cost, errors and duplicate work of past sessions, and proposes changes |
| `engineering-insights` | You or Claude | Writes lessons that are not obvious into the nearest `INSIGHTS.md` |

## Agents

| Agent | What it does | May write | Model |
|---|---|---|---|
| `spec-creator` | Writes what to build and why. Each requirement gets an ID (`AC-1`) | Specs | Opus |
| `implementation-planner` | Writes how to build it and in which order | Plans | Opus |
| `implementer` | Builds one work package of the plan | Code and tests | Sonnet |
| `test-writer` | Adds tests from the spec, not from the code | Test files | Sonnet |
| `plan-verifier` | Checks each requirement: is there code, and is there a test? Runs the tests itself | Nothing | Sonnet |
| `doc-writer` | Updates the docs after the checks | Markdown docs | Sonnet |

The agent that checks never sees the report of the agent that builds. So it cannot just repeat its claims.

## When run-plan stops

| It says | What it means | What you can do |
|---|---|---|
| `Plan blocked` | The plan does not fit the code | Plan again, or fix it by hand |
| `Suspected bugs` | A new test shows a problem in the code | Fix it, accept it, or stop |
| `BLOCK` | The architecture review found a critical problem | Fix it, or stop |
| `INCOMPLETE` twice | Some requirements still have no code or no test | One more round, fix it by hand, or stop |

## Set it up for your project

All settings are in one optional file, `.claude/engineering-plugins.json`: test commands, protected paths, and which skill
applies to which file. See [docs/settings.md](docs/settings.md).

- Specs go to `specs/` or `<package>/specs/`. Plans go to `plans/` or `<package>/plans/`.
- The agents read `AGENTS.md`, `CLAUDE.md` and `INSIGHTS.md` if they exist. The rules of your project win.
- The built-in coding rules are for TypeScript. For another language, add your own skills under `routing`.
- To add a security review, create an agent with the name `security-reviewer` in your project and set `securityTriggers`.
  Without it, the report says that no security review ran.

## Limits

The guard is a hook that checks the tool calls of this plugin's own agents. It does nothing in your main session
and for other agents. It needs Node.js 22 or later.

It stops mistakes. It is **not** a security boundary: it checks the text of a command, and if Claude Code cannot
start a hook, the call is not blocked. Keep your normal permission rules and the sandbox on. The test commands in the
settings file run code of your project, as they do when you run them yourself.

- **Cost.** One feature starts 6 or more agents. Look at the real numbers with `workflow-retro`.
- **Private data.** `workflow-retro` reads your local session files. It prints counts and names, not your prompts.
- `gh` is optional. The agents use it only to read pull requests and issues.

Versions: [CHANGELOG.md](CHANGELOG.md)
