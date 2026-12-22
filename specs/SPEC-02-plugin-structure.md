# Spec: Plugin structure (SDD Engineering and its dependencies)
Spec ID: SPEC-02
Status: approved
Supersedes: none

## Summary

We build four plugins from the agents and skills of the
[dev-digest](https://github.com/vkiriushkin/dev-digest) repository (`.claude/`).

- **`sdd-engineering`** is the main plugin. It takes a feature from a spec to checked code.
- **`research-tools`**, **`architecture-review`** and **`engineering-paved-path`** are reusable. A user can install each one without `sdd-engineering`.
- **`engineering-paved-path`** holds all shared coding skills. `architecture-review` and `sdd-engineering` depend on it.

Each skill and agent lives in **one** plugin. Other plugins call it by its full name and do not copy it.

| Term | Meaning |
|---|---|
| SDD | Spec-Driven Development: first a spec, then a plan, then code, then a check against the spec. |
| Dependency | A plugin that Claude Code installs automatically together with another plugin. |
| Guard | A hook script that blocks tool calls an agent must not make. |
| Routing | A list that says which skills apply to which files of a project. |

## Goals / Non-goals

- Goal: an SDD plugin with the agents `spec-creator`, `implementation-planner`, `implementer` and `plan-verifier`, and the skills that run them (request).
- Goal: separate, reusable plugins for `researcher` and `architecture-reviewer` (request).
- Goal: a clear place for each shared skill (request).
- Goal: a README that explains how the SDD parts work together, and a file with versions and releases (request).
- Non-goal: moving `pr-self-review` and its PR gate. The request does not name it (confirmed with the approval).
- Non-goal: changing the `.claude/` folder of dev-digest. It keeps its own copies for now (confirmed with the approval).

## Plugins and dependencies

```mermaid
flowchart TD
  SDD["sdd-engineering"] --> RT["research-tools"]
  SDD --> AR["architecture-review"]
  SDD --> PP["engineering-paved-path"]
  AR --> PP
```

An arrow means "depends on".

| Plugin | Agents | Skills | Depends on |
|---|---|---|---|
| `engineering-paved-path` | none | 12 shared skills (see below) | none |
| `research-tools` | `researcher` | none | none |
| `architecture-review` | `architecture-reviewer` | none | `engineering-paved-path` |
| `sdd-engineering` | `spec-creator`, `implementation-planner`, `implementer`, `test-writer`, `plan-verifier`, `doc-writer` | `plan-spec`, `run-plan`, `workflow-retro`, `engineering-insights` | the three above |

Why:

- `architecture-reviewer` takes its rules from `onion-architecture` and `frontend-ui-architecture`.
- `spec-creator` and `implementation-planner` start `research-tools:researcher`.
- `run-plan` starts `architecture-review:architecture-reviewer`.
- The planner, `implementer`, `test-writer` and `doc-writer` load coding skills for the files they change.

## Where each skill goes

Rule: put a skill in the plugin that owns its topic. If two plugins need it, one owns it and the other calls it.

| Skill | Plugin | Who uses it |
|---|---|---|
| `plan-spec`, `run-plan`, `workflow-retro` | `sdd-engineering` | The user starts them by hand |
| `engineering-insights` | `sdd-engineering` | `run-plan`, `workflow-retro` |
| `onion-architecture`, `frontend-ui-architecture` | `engineering-paved-path` | `architecture-reviewer`; the planner and the implementer through routing |
| `fastify-best-practices`, `drizzle-orm-patterns`, `postgresql-table-design`, `react-best-practices`, `react-testing-library`, `unit-testing`, `zod`, `typescript-expert`, `security`, `mermaid-diagram` | `engineering-paved-path` | The SDD agents through routing; any session |

Today `spec-creator` loads six skills at the start, for example `zod` and `onion-architecture`.
In the plugin it loads none at the start. The others depend on the project's stack, so they come through routing.

## Files

```text
shared/agent-guard/            the one source of the guard code
tests/                         tests of the plugin scripts (not installed)
evals/sdd-engineering/         evals of its agents and skills (not installed)
plugins/
  engineering-paved-path/
    .claude-plugin/plugin.json
    skills/<12 skills>/
    README.md  CHANGELOG.md  THIRD-PARTY-NOTICES.md
  research-tools/
    .claude-plugin/plugin.json
    agents/researcher.md
    hooks/                     hooks.json, guard-profiles.json (what each agent may do)
    scripts/agent-guard/       copy of shared/agent-guard/
    README.md  CHANGELOG.md
  architecture-review/         the same layout
  sdd-engineering/
    .claude-plugin/plugin.json
    agents/<6 agents>.md
    skills/<4 skills>/
    hooks/                     hooks.json, guard-profiles.json
    scripts/                   agent-guard/, check-plan, route-files, retro-metrics, skill-read-check
    docs/settings.md           the settings file of the user's project
    README.md  CHANGELOG.md
```

`sdd-engineering/.claude-plugin/plugin.json`:

```json
{
  "name": "sdd-engineering",
  "version": "1.0.0",
  "description": "Takes a feature from a spec to a plan, code and a check against the spec",
  "author": { "name": "vkiriushkin" },
  "dependencies": [
    { "name": "research-tools", "version": "^1.0.0" },
    { "name": "architecture-review", "version": "^1.0.0" },
    { "name": "engineering-paved-path", "version": "^1.0.0" }
  ]
}
```

## How SDD works together

The README of `sdd-engineering` explains this flow.

| Step | The user | What runs | Result |
|---|---|---|---|
| 1. Spec | Asks for a spec | `spec-creator`, with `researcher` for facts | `specs/SPEC-NN-<slug>.md` |
| 2. Approval | Approves the spec | nothing | `Status: approved` |
| 3. Plan | `/sdd-engineering:plan-spec <spec>` | `implementation-planner`, with `researcher` | `plans/PLAN-NN-<slug>.md` |
| 4. Build | `/sdd-engineering:run-plan <plan>` | One `implementer` per work package, then `test-writer` | Code and tests |
| 5. Check | Answers questions, if any | `plan-verifier` and `architecture-reviewer` in parallel; at most 2 fix rounds | Verdicts |
| 6. Docs and lessons | Accepts or drops proposals | `doc-writer`, `engineering-insights` | Docs, `INSIGHTS.md`, a commit offer |
| 7. Look back | `/sdd-engineering:workflow-retro` | A script that counts tokens, cost and errors | `docs/retros/RETRO-….md` |

## What must change in the DevDigest files

Copying the files is not enough. These parts work only inside DevDigest today.

| Problem | Decision |
|---|---|
| Guards are in the `hooks` field of each agent file. Claude Code ignores this field in plugins, so the agents would have **no guard**. | Move them to `hooks/hooks.json`. The script reads `agent_type` (for example `research-tools:researcher`) and picks the rules. It ignores the main session and agents of other plugins. |
| Three plugins need the same guard code, but a plugin cannot use files outside its folder. | Keep one source in `shared/agent-guard/` and copy it into each plugin. `scripts/check.mjs` fails when a copy is different. Symbolic links are not used: Claude Code skips them when the marketplace is added from a local path. |
| Folder names, test commands and routing are fixed in the scripts (`server/`, `client/`, `pnpm test`, `routing.json`). | Read them from one optional file in the user's project: `.claude/engineering-plugins.json`. |
| Paths such as `.claude/skills/run-plan/scripts/...` do not exist in a plugin. | Use `"${CLAUDE_PLUGIN_ROOT}"/...`. |
| Agents call each other by short names. | Use full names, for example `research-tools:researcher`, also in the guard rules. |
| Agents open `SKILL.md` files by path. This is not possible for another plugin's skill. | Agents call the skill by its full name with the Skill tool. The skill-read check counts these calls too. |
| `route-files.mjs` is part of `pr-self-review`, which does not move. | `sdd-engineering` gets its own script. It has built-in rules by file name and by the packages in `package.json`. |
| Skills and agents name DevDigest, its packages and its folders. | Remove all of them. `scripts/check.mjs` reports an error if one comes back. |
| `spec-creator` lists tools of the DevDigest MCP server. | Remove them. |
| `run-plan` starts `security-reviewer`, which is not in these plugins. | Start it only if the project has its own. If not, the final report says that no security review ran. |

The keys and an example are in `plugins/sdd-engineering/docs/settings.md`. Without this file the agents cannot run tests,
so `plan-spec` and `run-plan` offer to create it.

## Versions and releases

- The version is only in `plugin.json`. The rules are in [docs/RELEASES.md](../docs/RELEASES.md).
- Each plugin gets a `CHANGELOG.md`: the newest version first, with the date and what changed for the user.
  Claude Code does not read this file. It is for people.
- Every plugin starts at `1.0.0`.

```markdown
## 1.1.0 (2027-01-15)

- Added: …
- Changed: …
- Fixed: …
```

Release order. A plugin needs the release tags of its dependencies:

1. `engineering-paved-path`
2. `research-tools`
3. `architecture-review`
4. `sdd-engineering`

## Acceptance criteria (EARS)

Install:

- AC-1: WHEN a user installs `sdd-engineering`, Claude Code SHALL also install `research-tools`, `architecture-review` and `engineering-paved-path`.
- AC-2: WHEN a user installs `architecture-review`, Claude Code SHALL also install `engineering-paved-path`.
- AC-3: WHEN a user installs only `research-tools`, its agent SHALL work without any other plugin of this marketplace.

Guards:

- AC-4: WHEN `researcher`, `architecture-reviewer` or `plan-verifier` tries to change a file with Bash, the guard SHALL block the call.
- AC-5: WHEN `spec-creator` or `implementation-planner` writes a file that is not a spec or a plan of its own, the guard SHALL block the call.
- AC-6: WHILE no agent of the plugin is running, the guard SHALL NOT block any tool call.
- AC-7: IF the guard script fails while an agent of the plugin is running, THEN it SHALL block the call.

Any project:

- AC-8: WHEN a user runs steps 1–5 in a project that is not DevDigest and accepts the settings file that `plan-spec` offers, the flow SHALL reach a verdict from `plan-verifier`.
- AC-9: The files in `plugins/` SHALL NOT name DevDigest, its packages, its folders or its MCP server. The marketplace name in install commands is allowed.

Documentation and checks:

- AC-10: The README of `sdd-engineering` SHALL describe the flow, a first example from spec to commit, each agent and skill, the dependencies, the project file, and what the guards do not protect.
- AC-14: Each plugin SHALL have a README that says what it does, how to install it, how to use it with examples, what is inside, what it needs, and its limits.
- AC-11: IF the version in `plugin.json` has no section in `CHANGELOG.md`, THEN `scripts/check.mjs` SHALL report an error.
- AC-12: IF a copy of the guard differs from `shared/agent-guard/`, THEN `scripts/check.mjs` SHALL report an error.
- AC-15: Each of `spec-creator`, `implementation-planner`, `implementer`, `plan-verifier`, `run-plan` and `workflow-retro` SHALL have at least one eval case.
- AC-13: Each plugin SHALL have fewer than 2,000 always-on tokens ([docs/COST-BASELINE.md](../docs/COST-BASELINE.md)).

## Risks

- **Not in the official docs: an agent that loads a skill of another plugin.** It worked in a test with Claude Code 2.1.352,
  with the `Skill` tool and with `skills:`. A later version can change it.
- **A guard is not a security boundary.** It stops mistakes, not an attack. The README must say this.
- **Token cost.** `sdd-engineering` with its dependencies adds about 3,250 tokens to every session ([docs/COST-BASELINE.md](../docs/COST-BASELINE.md)).
- **Two copies.** The agents exist in dev-digest and here, and can become different. Decide later if dev-digest installs the plugins.

## Decisions and open questions

Decided by the user: `architecture-review` depends on `engineering-paved-path`; no DevDigest names or paths in any plugin; a full README for each plugin; evals for `sdd-engineering`.

Confirmed by the slides: the plugin names; `run-plan` and `workflow-retro` are two skills; `^1.0.0` for all dependencies.

Used as defaults, because the user started the work without another answer. Each one is easy to change before the first release:

- `plan-spec` is added, because `run-plan` needs its plan.
- `test-writer` and `doc-writer` are in `sdd-engineering`, because `run-plan` starts them.
- `brainstorm` is not in `research-tools`. It can come in version `1.1.0`.
- `next-best-practices` is left out. Its source, [vercel-labs/next-skills](https://github.com/vercel-labs/next-skills), has no licence.

Found later: `react-best-practices`, `react-testing-library`, `security` and `mermaid-diagram` come from
[ai-agentic-engineering-neo/dev-digest](https://github.com/ai-agentic-engineering-neo/dev-digest) (MIT, Copyright (c) 2026 Ivan Lapa).
All sources are in [THIRD-PARTY-NOTICES.md](../plugins/engineering-paved-path/THIRD-PARTY-NOTICES.md).

Open:

- [NEEDS CLARIFICATION: The slides name a Next.js skill. Get permission for `next-best-practices`, or write our own?]
