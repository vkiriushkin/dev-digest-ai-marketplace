# Rings and placement

Rules: `ONION-DEP-01`, `ONION-DEP-02`, `ONION-DOM-01`…`03`, `ONION-CORE-01`.

## Contents

- [A module, ring by ring](#a-module-ring-by-ring)
- [Common files and their ring](#common-files-and-their-ring)
- [Shared code between modules](#shared-code-between-modules)
- [Shared pure package](#shared-pure-package)
- [Domain rules in detail](#domain-rules-in-detail)

## A module, ring by ring

A new module `src/modules/<m>/` that follows every rule:

```
src/modules/<m>/
├── domain.ts        # 1 · types + pure rules. Imports: nothing outside domain
├── ports.ts         # 2 · interfaces: <M>Repository, other I/O this module needs
├── service.ts       # 3 · use cases. Imports: domain, ports, platform/errors
├── repository.ts    # 4 · Drizzle<M>Repository implements <M>Repository
├── routes.ts        # 4 · Fastify plugin; calls the service
├── constants.ts     # domain values or infra values (job kinds), not both
└── (domain/ folder once domain.ts grows into 2+ files)
```

Register the plugin in `src/modules/index.ts`. Build the repository and the
service in `src/platform/container.ts` (or in the plugin with values from the
container; see [adapters-and-di.md](adapters-and-di.md)).

## Common files and their ring

| File | Ring | Note |
|---|---|---|
| `helpers.ts` or another file with only pure functions (`orders/status.ts`, `orders/totals.ts`) | 1 · Domain | Same topic → add to that file. New topic → `domain.ts` |
| `helpers.ts` that imports `src/db/*` | mixed | Legacy. Audit finding `ONION-DB-01` |
| `types.ts` | 1 or 2 | Types → domain; interfaces of I/O → ports |
| `constants.ts` | 1 or 4 | By content |
| `service.ts` and other files that orchestrate a use case | 3 · Application | |
| `repository.ts`, `repository/*.repo.ts` | 4 · Infrastructure | |
| `routes.ts` | 4 · Infrastructure | Driving adapter |
| `_shared/context.ts`, `_shared/schemas.ts` | 4 · Infrastructure | HTTP helpers |
| `src/db/rows.ts` | 4 · Infrastructure | Row types. Do not import from new application code (`ONION-DB-02`) |
| `src/adapters/*` | 4 · Infrastructure | Driven adapters |
| `src/platform/container.ts` | 4 · Composition root | Only place that wires concrete classes |
| `src/platform/errors.ts` | allowed in ring 3 | The one platform file that application code may import as a value |
| other `src/platform/*` (`jobs.ts`, `sse.ts`) | 4 | Ring 3 may `import type` (`JobRunner`, `EventBus`) |
| `src/shared/contracts/*` | boundary DTOs | `import type` is fine in rings 1–3 |
| `src/shared/ports.ts` | 2 · Ports | Shared port interfaces. `src/shared` is the contracts package and may use Zod, so `ONION-DOM-01` does not apply to it |
| `modules/<m>/schemas.ts` | 4 | Zod schemas for internal boundaries (job payloads) |

## Shared code between modules

- Module A needs data owned by module B → call B's **service** (via the container), or use a **shared repository** that the container exposes (`container.usersRepo`). Never import `modules/B/repository.ts` (`ONION-DEP-02`).
- A pure rule used by two modules → move it to the domain of the owning module and import it from there, or to the shared pure package if several packages need it.
- A port used by two modules → `src/shared/ports.ts` if it is an external service; otherwise the owning module's `ports.ts`.

## Shared pure package

Optional. If the project has a separate package with pure domain logic,
`ONION-CORE-01` applies to it.

- Its source is domain and application code: pure. Side effects come in through ports.
- `src/adapters/` in that package is the only adapter area (for example an `LLMProvider` implementation). SDKs are allowed only there.
- It never imports backend code, the DB, the filesystem, the network or env.
- New pure logic that several packages need goes here, not to one backend module.

## Domain rules in detail

`ONION-DOM-01` — forbidden in `domain.ts`, `domain/`, `ports.ts`:
`fastify`, `drizzle-orm`, `postgres`, `zod`, `octokit`, `openai`, `@anthropic-ai/*`,
`stripe`, `simple-git`, other SDKs, `src/db/*`, `src/adapters/*`, `src/platform/*`,
and `fs`, `child_process`, `net`, `http(s)`.
Allowed: other domain files, `import type` from the shared contracts package.

`ONION-DOM-02` — a domain function does not call `Date.now()`, `new Date()`,
`crypto.randomUUID()`, `Math.random()` or read `process.env`. The service passes
these values in. This keeps domain tests free of mocks (`ONION-TST-01`).

`ONION-DOM-03` — domain never imports a service, a route or a repository.
If domain "needs" one, the code is not domain: move it to the service.

Errors: domain code does not import `src/platform/errors.ts` (it is platform).
It returns a result (`{ ok: false, reason }`) or throws a plain `Error` subclass
defined in `domain.ts`. The service turns it into an `AppError` (`ONION-APP-04`).
