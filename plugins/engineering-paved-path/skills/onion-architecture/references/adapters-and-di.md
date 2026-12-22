# Ports, adapters and the DI container

Rules: `ONION-ADP-01`…`05`, `ONION-APP-01`…`04`.

## Where ports live

Shared ports live in `src/shared/ports.ts`, for example `PaymentGateway`,
`EmailSender`, `LLMProvider`, `AuthProvider`, `SecretsProvider`. A port of one
module lives in its `ports.ts`. Mocks: `src/adapters/mocks.ts`.

A port never lives in `src/adapters/`. A module that imports even its type from
there breaks `ONION-ADP-01` (the check counts type imports).

How the container gives adapters:

| Adapter | Accessor |
|---|---|
| needs no secrets (`storage`) | sync getter: `container.storage` |
| needs secrets (`payments`, `email`, `llm(id)`) | **async** method: `await container.payments()` |
| `db`, `jobs`, `events`, `secrets`, `auth`, shared repositories | property / getter |

## Adding an adapter (`ONION-ADP-02`)

1. **Port** — interface in `src/shared/ports.ts` (used by 2+ modules) or `modules/<m>/ports.ts`. Use our own types in its signatures.
2. **Implementation** — `src/adapters/<name>/<impl>.ts`, `class XImpl implements X`. Map every external type to ours (`ONION-ADP-03`). Parse external responses you depend on (`ONION-VAL-01`).
3. **Mock** — `class MockX implements X` in `src/adapters/mocks.ts`. Deterministic, no network.
4. **Container** — a lazy getter (or an async method, if it needs secrets) in `src/platform/container.ts` and an entry in `ContainerOverrides`, so tests can inject the mock.
5. **Secrets** — keys come from `SecretsProvider` inside the container (`ONION-ADP-04`).

## Using an adapter (`ONION-ADP-01`)

```ts
// ✗ modules/<m>/service.ts
import { StripePaymentGateway } from '../../adapters/payments/stripe.js';

// ✓ modules/<m>/service.ts
import type { PaymentGateway } from '../../shared/ports.js';
constructor(private deps: { payments: PaymentGateway }) {}
```

Only `src/platform/container.ts` imports from `src/adapters/*`
(`src/adapters/mocks.ts` is allowed in tests).

## Pure code in `src/adapters/` (`ONION-ADP-05`)

Sometimes files in `src/adapters/` are pure functions (parsers, extractors). A module that imports them breaks `ONION-ADP-01` even though no
I/O happens. For **new** pure code: put it in domain (or the shared pure package).
For existing files: an audit reports it; the refactoring moves it.

## Services and the container

### `ONION-APP-01` — one use case, one method

A service method orchestrates. Typical order:

1. Load data through ports.
2. Call domain functions for decisions and calculations.
3. Save through ports (in a unit of work when 2+ writes must be atomic, `ONION-APP-03`).
4. Side effects: enqueue a job, publish to the event bus, call an external port.

If a service method has many `if`s about business state, move them into a domain function.

### Side effects

Notifications, webhooks and other calls that happen **after** a use case:

- Call the port after the writes are committed, never inside a unit of work.
- A side effect that is "nice to have" (a Slack message) must not fail the use case: catch, log, continue.
- A side effect that must not be lost goes through a job (`jobs.enqueue`), so it is stored and retried.
- The service decides which of the two; write the choice in a code comment.

### `ONION-APP-02` (new code) — narrow dependencies

Legacy services often take the whole container (`new OrderService(container)`). That
hides what the service needs and makes tests build a full container. New
services list what they use:

```ts
export interface NoteServiceDeps {
  notes: NoteRepository;
  email: () => Promise<EmailSender>; // async accessor
  jobs: Pick<JobRunner, 'enqueue' | 'register'>;
  now?: () => Date; // for ONION-DOM-02
}

export class NoteService {
  constructor(private deps: NoteServiceDeps) {}
}
```

Wire it in the plugin setup (or in `container.ts` when other modules need it):

```ts
export default async function notesRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new NoteService({
    notes: new DrizzleNoteRepository(app.container.db),
    email: () => app.container.email(), // resolve per call, keys may change
    jobs: app.container.jobs,
  });
  // … routes
}
```

The plugin setup is part of the composition root, so creating the Drizzle
repository there is allowed. Handlers do not touch `app.container.db`. The
service file stays free of Drizzle and concrete adapters.

For an async accessor, the dependency type is a function:
`email: () => Promise<EmailSender>`.

`import type` from `src/platform/*` is allowed in ring 3 (`JobRunner`,
`EventBus`). A value import from platform is allowed only for `errors.ts`.

### `ONION-APP-04` — errors

Throw `NotFoundError`, `ValidationError`, `ExternalServiceError`, `ConfigError`
or a new `AppError` subclass from `src/platform/errors.ts`. This is the one
`src/platform` file that ring 3 may import.

### Background jobs

A job handler is a use case: a service method registered in the plugin setup
with `jobs.register(KIND, (payload) => service.runX(XJobPayload.parse(payload)))`.
`XJobPayload` is a Zod schema in the module's `schemas.ts` (infrastructure),
so the service receives a typed value. The job kind constant is
infrastructure (`constants.ts`). See `ONION-VAL-01`.

## No DI framework

`container.ts` is a hand-written composition root with lazy getters and
`overrides`. Do not add Awilix, InversifyJS or decorators-based DI.
