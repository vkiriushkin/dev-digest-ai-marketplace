# Validation at the boundary (Zod)

Rules: `ONION-VAL-01`…`03`, `ONION-RT-02`. Zod API details: skill `zod`.

## Parse once, at the edge

Untrusted data is parsed **once**, where it enters the system. After that,
code trusts the type and does not check it again.

| Boundary | Where it is parsed | Ring |
|---|---|---|
| HTTP params, query, body | Zod schema in route options (`ONION-RT-02`) | 4 |
| Env and config | `src/platform/config.ts` | 4 |
| External API responses | inside the adapter, before mapping to our types (`ONION-ADP-03`) | 4 |
| LLM output | structured output with a schema, inside the LLM adapter | 4 |
| Job payloads read from the `jobs` table | in `jobs.register(…)` in the plugin setup, with a schema from the module's `schemas.ts` | 4 |
| Secrets file | `SecretsProvider` | 4 |

Job payloads are data from the DB, and old rows can hold anything. Parse the
whole payload with a Zod schema before the service gets it. Do not cast it.

Zod schemas never live in `domain.ts` or `ports.ts` (`ONION-DOM-01`). Put them
in `src/shared/contracts` (API contracts) or the module's `schemas.ts`
(internal boundaries such as job payloads).

## DTO is not domain

- The contracts in the shared contracts package are **DTOs**: the shape the API sends and receives.
- Domain types (`domain.ts`) are plain TypeScript types. They do not import `zod` (`ONION-VAL-02`).
- Rings 1–3 may `import type { Order }` from the shared contracts package when the domain type and the DTO are the same. Do not import the Zod **schema value** into domain code.
- When the shapes differ, the service maps domain → DTO before it returns.

## Business rules are not schema rules

- Schema rules (format, length, required) → Zod at the boundary.
- Business rules that need data or context ("an order can be cancelled only before it ships") → domain function, called by the service. It returns a result or throws a domain error; the service maps it to `ValidationError` / `AppError`.

## Contract changes reach every consumer (`ONION-VAL-03`)

If contracts are copied between packages (for example backend and frontend),
change every copy, or say clearly in the final message which copies you did not
change. If all packages import one shared package, check that every consumer
still compiles.
