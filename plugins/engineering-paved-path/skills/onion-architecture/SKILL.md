---
name: onion-architecture
description: "Enforces Onion Architecture in TypeScript backends: which ring code belongs to and which way imports may go. Covers Fastify, Drizzle, Zod, ports and adapters, DI and dependency-cruiser. Use when adding or changing a backend module, route, service, repository, adapter, domain rule, job or DI wiring, or when auditing layering ('where should this go', 'is this layered right', 'audit the orders module'). Backend only, not frontend code."
metadata:
  version: "2.0.0"
---

# Onion Architecture (backend)

Rules for **which ring code belongs to** and **which way imports may go** in
the backend source folder (`src/` below). Every rule has a stable ID
(`ONION-RT-02`). Use the ID in code review comments and audit reports.

This skill has two modes. Pick one before you start:

| Mode | When | Output |
|---|---|---|
| **Write** | You add or change backend code | Code that follows the rules + the [Write checklist](#write-checklist) |
| **Audit** | Someone asks to check, review or audit existing code | A report only. **Do not change code.** Follow [references/audit.md](references/audit.md) |

The files of this skill are in `${CLAUDE_SKILL_DIR}`.

Framework details live in other skills. Read them for "how", read this one for "where":
`fastify-best-practices`, `drizzle-orm-patterns`, `zod`, `typescript-expert`.

## Paths are an example layout

The paths in this skill start at the backend source folder, `src/`. They are an
example. If the project uses other folder names, map them to the same roles.
The project's own `AGENTS.md` / `CLAUDE.md` wins over this skill.

`src/shared/` stands for the **shared contracts package**: Zod contracts in
`src/shared/contracts/`, shared ports in `src/shared/ports.ts`. It can also be
a separate package.

## The dependency rule

Imports point **inwards only**. Inner rings define interfaces (ports).
Outer rings implement them (adapters).

```mermaid
flowchart LR
  subgraph Infra["4 · Infrastructure"]
    RT["routes.ts (Fastify)"]
    REPO["repository.ts (Drizzle)"]
    ADP["src/adapters/* (payments, email, LLM…)"]
    CNT["platform/container.ts"]
  end
  subgraph App["3 · Application"]
    SVC["service.ts (use cases)"]
  end
  subgraph Ports["2 · Ports"]
    P["ports.ts · shared/ports.ts"]
  end
  subgraph Dom["1 · Domain"]
    D["domain.ts · shared pure package"]
  end
  RT --> SVC
  SVC --> P
  SVC --> D
  P --> D
  REPO -. implements .-> P
  ADP -. implements .-> P
  CNT --> REPO
  CNT --> ADP
```

## Terms

- **Domain** — business rules and data shapes with no I/O. Pure functions and types.
- **Port** — an interface owned by an inner ring (`PaymentGateway`, `OrderRepository`).
- **Adapter** — a class in the outer ring that implements a port (`StripePaymentGateway`, a Drizzle repository). A **driving** adapter calls us (a Fastify route). A **driven** adapter is called by us (DB, payment provider, LLM).
- **Use case** — one public method of an application service. It does one user action.
- **DTO** (Data Transfer Object) — the shape of data at the boundary: a Zod contract from the shared contracts package. It is not a domain type.
- **Composition root** — where concrete classes are created and wired: `src/platform/container.ts` for adapters and shared repositories, and the **setup code of a module plugin** (outside handlers) for that module's repository and service. Nowhere else.
- **Shared pure package** (optional) — a separate package with domain logic that several packages use, if the project has one. Logic that only one backend module uses stays in that module's domain.

## Ring map

| Ring | What lives there | Files | May import |
|---|---|---|---|
| 1 · Domain | Rules, calculations, domain types | `modules/<m>/domain.ts` (a `domain/` folder once there are 2+ files); the shared pure package | other domain code; `import type` from the shared contracts package |
| 2 · Ports | Interfaces for persistence and external services | `modules/<m>/ports.ts`; shared ports in `src/shared/ports.ts` | domain |
| 3 · Application | Use cases: load → apply rule → save → side effects | `modules/<m>/service.ts` | domain, ports, `platform/errors.ts`; `import type` from `platform/*` (`JobRunner`, `EventBus`) |
| 4 · Infrastructure | HTTP, DB, external services, wiring | `routes.ts`, `repository.ts`, `repository/*.repo.ts`, `src/adapters/*`, `src/db/*`, `src/platform/*` | everything inside |

Common file names keep their meaning: `helpers.ts` and other files with only
pure functions (`orders/status.ts`, `orders/totals.ts`) are domain
code; `constants.ts` is domain when it holds business values and
infrastructure when it holds job kinds, SQL or HTTP values. A new pure function
**on the same topic** as an existing pure file goes into that file; a pure
function on a new topic goes into `domain.ts`.
Details and the shared pure package: [references/rings-and-placement.md](references/rings-and-placement.md).

## Where does it go?

| I am writing… | Put it in |
|---|---|
| A rule or calculation without I/O (status, score, summary, invariant) | an existing pure file on the same topic, else `domain.ts` of the module; the shared pure package if several packages need it (see Terms) |
| An interface to the DB for one module | `ports.ts` of the module |
| An interface to an external service | `src/shared/ports.ts` (shared) or `ports.ts` (one module) |
| "The user does X" | one method in `service.ts` |
| A SQL query | `repository.ts` (class implements the port) |
| An HTTP endpoint | `routes.ts`, which calls one service method |
| A new external service | `src/adapters/<name>/` + mock in `src/adapters/mocks.ts` + getter and override in `container.ts` |
| A background job | handler method in `service.ts`; register it through `container.jobs` in the plugin setup and parse the payload there |
| A side effect after a use case (notify, webhook) | a port call in the service, **after** the writes; see [adapters-and-di.md](references/adapters-and-di.md#side-effects) |
| A read-only list for the UI with no rules | repository method → one-line service method → route |
| Wiring (which class implements which port) | `src/platform/container.ts`, or the module plugin's setup code (see Terms) |

## Living with existing code

Existing code may not follow every rule. Fixing it is a separate refactoring.
Until then:

1. **New files follow this skill.** Every rule, including **(new code)** rules.
2. **Edits follow the neighbours.** In an existing file, match its style. Apply a (new code) rule only to the lines you change anyway.
3. **Do not copy a legacy pattern** that breaks a rule into new code, even if the file next to it does so.
4. **Do not refactor on the side.** Found a violation outside your task? Name it with its rule ID in your final message. Do not fix it.
5. A bug fix in a legacy file stays a bug fix.

## Rules

`[dc]` = checked by `assets/dependency-cruiser.onion.cjs`. **(new code)** = only for new or changed lines.

**Dependencies** — [references/rings-and-placement.md](references/rings-and-placement.md)
- `ONION-DEP-01` Imports point inwards only (the umbrella rule for all `[dc]` rules).
- `ONION-DEP-02` A module does not import another module's repository. `[dc]`
- `ONION-DEP-03` A module uses another module only through its service or a container facade, not through its constants, job kinds or helpers. Exception, not a violation: a pure rule, and the types it uses, imported from the owner module's `domain.ts` or `domain/` (see "Shared code between modules" in the reference). Do not copy such a rule or wrap it in a port.

**Domain**
- `ONION-DOM-01` Domain and module ports (`domain.ts`, `domain/`, `ports.ts`, legacy pure `helpers.ts`) import no framework, `zod`, DB, adapter, `src/platform/*` or I/O module. `[dc]` (`src/shared` is the contracts package; Zod is allowed there.)
- `ONION-DOM-02` Domain is deterministic: time, IDs, randomness and config come in as arguments.
- `ONION-DOM-03` Domain and ports do not import `service.ts`, `routes.ts` or repository files. `[dc]`

**Application** — [references/adapters-and-di.md](references/adapters-and-di.md)
- `ONION-APP-01` One use case = one public service method. It orchestrates; the rules it applies live in domain.
- `ONION-APP-02` **(new code)** A service gets narrow dependencies in its constructor (`{ orders, payments, jobs }`), not the whole `Container`.
- `ONION-APP-03` A transaction is opened through a unit-of-work port, never with `db.transaction` in a service.
- `ONION-APP-04` Application code throws `AppError` subclasses from `src/platform/errors.ts`. The shared handler maps them to HTTP status.
- `ONION-APP-05` A service does not import repository files, not even its own module's. It depends on the port; the plugin setup passes the instance. `[dc]`

**Routes (Fastify)** — [references/fastify.md](references/fastify.md)
- `ONION-RT-01` A route is thin: schema → request context → one service call → reply. No business `if`s.
- `ONION-RT-02` Input is validated by a Zod schema in route options, not by `Schema.parse(req.body)`.
- `ONION-RT-03` No business logic through `fastify.decorate`. Decorators hold infrastructure only.
- `ONION-RT-04` A route returns a DTO, never a DB row.

**Persistence (Drizzle)** — [references/drizzle.md](references/drizzle.md)
- `ONION-DB-01` `drizzle-orm` and `src/db/*` are imported only in repository files. `[dc]`
- `ONION-DB-02` **(new code)** A repository returns domain types, not `$inferSelect` rows.
- `ONION-DB-03` Every query is scoped by the tenant ID (`workspaceId` in the examples). Skip this rule only if the project has no tenants.
- `ONION-DB-04` A repository gets its DB executor (`db` or `tx`) in the constructor, so a unit of work can rebind it.
- `ONION-DB-05` Repository methods are named for a use case (`listOpenByCustomer`). No generic `BaseRepository<T>`, no SQL fragments in or query builders out.

**Validation (Zod)** — [references/validation.md](references/validation.md)
- `ONION-VAL-01` Parse once at the boundary: HTTP input, env, job payloads read from the DB, external API and LLM responses.
- `ONION-VAL-02` Domain does not import `zod`.
- `ONION-VAL-03` A contract change reaches every consumer. If contracts are copied between packages, change every copy, or say clearly that you did not.

**Adapters and DI** — [references/adapters-and-di.md](references/adapters-and-di.md)
- `ONION-ADP-01` Modules do not import concrete adapters from `src/adapters/*`. They use the port and get the instance from the container. `[dc]`
- `ONION-ADP-02` A new adapter = port + implementation + mock in `mocks.ts` + container getter + `ContainerOverrides` entry.
- `ONION-ADP-03` An adapter maps external types (Stripe, OpenAI) to our types. External types never cross a port.
- `ONION-ADP-04` Secrets come only through `SecretsProvider`.
- `ONION-ADP-05` **(new code)** Pure code (parsers, extractors) goes to domain or the shared pure package, not to `src/adapters/`.

**Shared pure package** (only if the project has one)
- `ONION-CORE-01` The shared pure package does not import backend code, the DB or I/O. Only its adapter folder (`src/adapters/`) may use an external SDK. `[dc]` (off by default: set `SHARED_PURE_PACKAGE` in a project copy of the config)

**Tests** — [references/testing.md](references/testing.md)
- `ONION-TST-01` Domain: unit tests, no mocks.
- `ONION-TST-02` Application: unit tests with in-memory fakes of the ports.
- `ONION-TST-03` Repositories: `*.it.test.ts` with Testcontainers.
- `ONION-TST-04` Routes: `app.inject()` with mock adapters passed through `overrides`.

## When NOT to add a layer

Onion is about the direction of imports, not the number of files.

- No interface for a pure function. Ports exist only for I/O.
- No mapper when the domain type and the DTO are the same shape. Use one type.
- A read-only query with no rules gets a one-line service method. No entity class for it.
- No `domain/` folder for one file. Start with `domain.ts`.
- No DI framework (Awilix, InversifyJS). `container.ts` is enough.
- No generic base repository.

## Dependency check

Run from the backend package root. `dependency-cruiser` must already be
installed in the project.

```bash
./node_modules/.bin/depcruise --config "${CLAUDE_SKILL_DIR}/assets/dependency-cruiser.onion.cjs" src
```

How to read the output: [references/audit.md](references/audit.md#step-2--mechanical-check).

## Write checklist

Before you finish a backend task:

- [ ] Each new piece of code is in the ring the [Where does it go?](#where-does-it-go) table names.
- [ ] No `drizzle-orm` / `src/db` import outside repository files; no `src/adapters/*` import in modules.
- [ ] New service: narrow constructor dependencies (APP-02); throws `AppError` subclasses.
- [ ] New domain code: no `platform/errors.ts`, no clock, no env; it returns a result or throws its own error.
- [ ] New repository: a class that implements a port in `ports.ts` and takes its DB executor in the constructor.
- [ ] New route: Zod schema in options, one service call, DTO out.
- [ ] New port has a mock or in-memory fake, and tests use it.
- [ ] Ran the [dependency check](#dependency-check) and your change adds **no new** violations.
- [ ] Violations you saw but did not fix are listed by rule ID in your final message.

Code examples for every rule group: [references/examples.md](references/examples.md).
