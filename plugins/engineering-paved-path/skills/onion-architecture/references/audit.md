# Audit mode

Use this when someone asks to check, review or audit existing backend code for
layering ("audit the orders module", "how far is the backend from onion").

**An audit only reads code. Do not edit, move or create source files.**
The output is a report and a refactoring plan. The fixes are a separate task.

## Step 1 — Choose the target

One of: a module (`src/modules/<m>`), the shared pure package (if the project
has one), or the whole backend. Read the module's files and the project's own
notes about it (`AGENTS.md`, `CLAUDE.md`, docs).

## Step 2 — Mechanical check

Run the command from the [Dependency check](../SKILL.md#dependency-check)
section of `SKILL.md`, from the backend package root. It uses the
`assets/dependency-cruiser.onion.cjs` file of this skill. dependency-cruiser
must already be installed in the project. If it is not, do not install it:
check the `[dc]` rules by reading the imports, and say so in the report.

- Exit code = number of violations. Each line starts with the rule ID: `error ONION-DB-01: src/modules/orders/routes.ts → node_modules/drizzle-orm/…`.
- Add `--output-type err-long` to print each rule's explanation.
- To focus on one module, add `--focus '^src/modules/orders/'`.
- One import can match two rules (a legacy `helpers.ts` importing `src/db/schema` hits `ONION-DOM-01` and `ONION-DB-01`). Report it once, under the more specific rule (`ONION-DB-01` for Drizzle, `ONION-DOM-01` for anything else).
- The shared pure package is checked only when `SHARED_PURE_PACKAGE` is set at the top of the config. Its files show with their relative path, for example `../pricing-core/src/…`. An audit does not change files in the project: set it in a temporary copy of the config.

The tool checks only `[dc]` rules. A `[dc]` violation is real, but read the
code before you write the fix: an import of a **pure** file from
`src/adapters/` (for example `csv-parser.ts`) is fixed by moving that file to
domain (`ONION-ADP-05`), not by adding a port.

## Step 3 — Manual check

Read the code for the rules the tool cannot see:

| Rule | Look for |
|---|---|
| `ONION-RT-01` | business `if`s, loops, data merging inside route handlers |
| `ONION-RT-02` | `Schema.parse(req.body)` in handlers |
| `ONION-RT-04` | handlers that return DB rows |
| `ONION-APP-01` | service methods with business decisions inline |
| `ONION-APP-02` | `constructor(private container: Container)` |
| `ONION-DEP-01` | a service that imports a concrete class its own module defines (not caught when the class is not a repository) |
| `ONION-DEP-03` | imports of another module's `constants.ts`, job kinds or helpers; enqueuing another module's jobs. Not a violation: a pure rule or its types from the owner's `domain.ts` or `domain/` |
| `ONION-APP-03` | `db.transaction` outside repository files; multi-write use cases with no transaction |
| `ONION-DB-02` | `$inferSelect` / `src/db/rows.ts` types in service signatures |
| `ONION-DB-03` | queries without the tenant ID (`workspaceId`) in `where` |
| `ONION-DOM-02` | `Date.now()`, `new Date()`, `randomUUID()`, `process.env` in pure helpers |
| `ONION-ADP-03` | Stripe / OpenAI types in port signatures or services |
| `ONION-VAL-01` | job payloads or external responses used without parsing |
| `ONION-TST-*` | domain tests with mocks; services tested only through HTTP |

## Step 4 — Report

Use this exact format so reports from different modules can be merged.

```markdown
# Onion audit — <target> — <YYYY-MM-DD>

Tool: dependency-cruiser <module N> violations in the target, <total N> in all of `src` (<command>). Skill version: <metadata.version>.

## Summary
| Severity | Count |
|---|---|
| High | n |
| Medium | n |
| Low | n |

## Findings
| # | Rule ID | File:line | Ring | Severity | What is wrong | Suggested fix | Effort |
|---|---|---|---|---|---|---|---|
| 1 | ONION-DB-01 | src/modules/orders/routes.ts:212 | 4 | Medium | Route runs SQL through Drizzle | Move query to `OrderRepository.listWithTotals`; route calls `OrderService.list` | M |

## Other notes
- <problems with no rule ID (placement, unused code, naming). Keep them short.>

## What already follows the rules
- <short list, so the refactoring keeps it>

## Refactoring plan
1. <step> — rules fixed: <IDs> — files: <list> — how to test: <command or UI check>
```

### Rows

- One row per location. The same rule broken in two methods = two rows.
- **(new code)** rules are reported too, with the severity from the table below. Write "legacy" in "What is wrong".
- A **documented exception** (a code comment explains why the rule is broken) is still reported at its severity. Quote the reason in "What is wrong"; the team decides in the refactoring plan.

### Severity

Every rule ID has a default severity:

| Severity | Rules |
|---|---|
| **High** | `ONION-DOM-01` when the import is a framework, DB, adapter or I/O module; `ONION-DOM-03`; `ONION-CORE-01`; `ONION-DB-03` (missing workspace scope); `ONION-ADP-04` (secrets) |
| **Medium** | `ONION-DOM-01` when the only import is `src/platform/*` (for example `errors.ts`); `ONION-DOM-02`; `ONION-DEP-01`, `-02`, `-03`; `ONION-APP-01`, `-03`, `-05`; `ONION-RT-01`, `-04`; `ONION-DB-01`, `-02`; `ONION-ADP-01`, `-03`; `ONION-VAL-01`, `-02` |
| **Low** | `ONION-APP-02`, `ONION-APP-04`; `ONION-RT-02`, `-03`; `ONION-DB-04`, `-05`; `ONION-ADP-02`, `-05`; `ONION-VAL-03`; `ONION-TST-*`; "Other notes" |

You may move a finding one level up or down when the context is clear (for
example `ONION-VAL-01` where the code already re-checks the risky fields). Say why in "What is wrong".

### Effort

- **S** — one file, no API change.
- **M** — a new port or repository method, one module.
- **L** — several modules or a shared contract.

## Step 5 — Refactoring plan rules

- Order steps from lowest risk to highest. Pure moves (helpers → `domain.ts`) first; container changes last.
- One step = one pull request that can be tested on its own.
- Each step names the rule IDs it fixes and how to check it (tests, `depcruise` count goes down, a UI flow).
- Behaviour does not change in a refactoring step. Bug fixes found on the way are separate steps. A bug fix that needs a refactoring step (for example a unit of work) goes right after that step, as its own pull request.
- Do not plan to wire the dependency-cruiser config into CI before the violations are fixed; if the team wants it earlier, plan a baseline (`depcruise --output-type baseline` + `--ignore-known`) as its own step.
