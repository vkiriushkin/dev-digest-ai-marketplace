# architecture-review

Reviews a change against architecture rules: where code lives, and which parts may import which.
You get a verdict and a short list of findings, each with a rule, a place and a fix.

## Install

```bash
claude plugin marketplace add vkiriushkin/dev-digest-ai-marketplace
```

```bash
claude plugin install architecture-review@dev-digest-ai-marketplace
```

Claude Code also installs `engineering-paved-path`. The rules come from its skills.

## Use

> Use architecture-review:architecture-reviewer on this branch.

> Use architecture-review:architecture-reviewer on `main...feature/export`.

The agent never changes your code. To fix the findings, ask Claude in the main session.

## What you get

| Verdict | When |
|---|---|
| `BLOCK` | At least one confirmed Critical finding |
| `APPROVE WITH CHANGES` | No Critical finding, at least one Major or Minor |
| `APPROVE` | Only small style points, or nothing |

A finding looks like this:

```markdown
### 1. The order service uses the Stripe SDK directly
- Severity: Major (CONFIRMED)
- Where: `src/modules/orders/service.ts:12`
- Rule: `ONION-ADP-01` (onion-architecture)
- Problem: The service imports the Stripe adapter class.
- Cost: You cannot test the service without the Stripe SDK.
- Fix: Use the `PaymentGateway` port and get the instance from the container.
```

It reports only problems that the change adds. Old problems are in a separate list and do not change the verdict.

## What it checks

| Code | Skill with the rules | Examples |
|---|---|---|
| Backend | `engineering-paved-path:onion-architecture` | Direction of imports, thin routes, database code only in repositories |
| Frontend | `engineering-paved-path:frontend-ui-architecture` | Where components, hooks and helpers live, no duplicate code. Never higher than Major |

It does not check security, tests, performance or style.

## Use it in your project

- The folder names in the rules are examples. The agent maps them to your folders.
- The rules of your project win. Write exceptions in `AGENTS.md`, `CLAUDE.md` or `INSIGHTS.md`, and the agent reads them.
- To choose the skill for a folder yourself, add a `routing` rule to `.claude/engineering-plugins.json`:

  ```json
  { "routing": [{ "files": ["backend/**/*.ts"], "skills": ["engineering-paved-path:onion-architecture"] }] }
  ```

- The rules are written for TypeScript. In another language, the ideas are the same, but the agent finds less.

## What is inside

| Part | Name | What it does |
|---|---|---|
| Agent | `architecture-review:architecture-reviewer` | The review. Model: Sonnet |
| Hook | guard | Blocks each Bash command of the agent that is not on a read-only list |

## Limits

The guard is a hook that checks the tool calls of this plugin's own agent. It does nothing in your main session
and for other agents. It needs Node.js 22 or later.

It stops mistakes. It is **not** a security boundary: it checks the text of a command, and if Claude Code cannot
start a hook, the call is not blocked. Keep your normal permission rules and the sandbox on.

Versions: [CHANGELOG.md](CHANGELOG.md)
