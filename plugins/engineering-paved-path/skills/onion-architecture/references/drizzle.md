# Drizzle repositories and transactions

Rules: `ONION-DB-01`…`05`, `ONION-APP-03`. Query syntax, relations and
migrations: skill `drizzle-orm-patterns`. Table design: `postgresql-table-design`.

## Port in, Drizzle out

The module owns the interface. The repository implements it.

```ts
// modules/notes/ports.ts — ring 2. No Drizzle here.
import type { Note } from './domain.js';

export interface NoteRepository {
  listByOrder(workspaceId: string, orderId: string): Promise<Note[]>;
  insert(workspaceId: string, note: Omit<Note, 'id'>): Promise<Note>;
}
```

```ts
// modules/notes/repository.ts — ring 4. The only file with Drizzle for notes.
import { and, eq } from 'drizzle-orm';
import * as t from '../../db/schema.js';
import type { DbExecutor } from '../../db/client.js';
import type { NoteRepository } from './ports.js';
import type { Note } from './domain.js';

export class DrizzleNoteRepository implements NoteRepository {
  constructor(private db: DbExecutor) {}

  async listByOrder(workspaceId: string, orderId: string): Promise<Note[]> {
    const rows = await this.db
      .select()
      .from(t.notes)
      .where(and(eq(t.notes.workspaceId, workspaceId), eq(t.notes.orderId, orderId)));
    return rows.map(toNote);
  }
  // …
}

function toNote(row: typeof t.notes.$inferSelect): Note {
  return { id: row.id, orderId: row.orderId, authorId: row.authorId, body: row.body, createdAt: row.createdAt };
}
```

`DbExecutor` is `Db` or a transaction handle. If `src/db/client.ts` does not
export it yet, add it next to `Db`:

```ts
export type DbExecutor = Db | Parameters<Parameters<Db['transaction']>[0]>[0];
```

### Legacy shape: facade + free functions

Some codebases have an older shape: one facade class (`repository.ts`) that
delegates to free functions in `repository/*.repo.ts`, each taking `db` as its
first argument. Do not copy this shape into new modules. When you extend it,
keep the free-function style in that folder ("edits follow the neighbours").
The functions already accept an executor, so they can receive a `tx`.

## Rules in detail

- `ONION-DB-01` — Drizzle (`drizzle-orm`, `src/db/schema`, `src/db/rows`) is imported only in `repository.ts`, `repository/`, `*.repo.ts` and `src/db/`. Checked by dependency-cruiser.
- `ONION-DB-02` **(new code)** — return domain types. The `$inferSelect` row type stays inside the repository file. Map with a small `toX(row)` function. When the row and the domain type are the same shape, the mapper can be `return rows` with a domain return type — the point is that callers depend on the domain type.
- `ONION-DB-03` — every `where` includes the tenant ID, `workspaceId` here (tenancy guard). Every method takes `workspaceId` as its first argument.
- `ONION-DB-04` — the executor comes in through the constructor. No `import { db }` singleton.
- `ONION-DB-05` — methods are named after what a use case needs. Do not accept `SQL` fragments or return a Drizzle query builder. No generic `BaseRepository<T>`.

With `postgres` (postgres-js), `count(*)` comes back as a string. Cast it with `::int`.

## Transactions: unit of work (`ONION-APP-03`)

A use case that writes to two tables must be atomic. The service must not call
`db.transaction` (that is Drizzle in ring 3). Use a unit-of-work port that hands
out repositories bound to one transaction.

The example uses one class per repository. For a legacy facade, the unit of work
builds the facade with `tx` after its constructor accepts a `DbExecutor`.

```ts
// modules/orders/ports.ts
export interface OrderRepositories {
  orders: OrderRepository;
  payments: PaymentRepository;
}
export interface OrderUnitOfWork {
  run<T>(work: (repos: OrderRepositories) => Promise<T>): Promise<T>;
}
```

```ts
// modules/orders/repository/unit-of-work.ts — ring 4
export class DrizzleOrderUnitOfWork implements OrderUnitOfWork {
  constructor(private db: Db) {}
  run<T>(work: (repos: OrderRepositories) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) =>
      work({ orders: new DrizzleOrderRepository(tx), payments: new DrizzlePaymentRepository(tx) }),
    );
  }
}
```

```ts
// modules/orders/service.ts — ring 3
await this.deps.uow.run(async ({ orders, payments }) => {
  const order = await orders.insert(workspaceId, draft);
  await payments.linkToOrder(workspaceId, paymentId, order.id);
});
```

- An error inside `work` rolls the transaction back.
- Do not call adapters (payment provider, LLM) inside `work`: a slow network call holds DB locks. Call them before or after.
- The in-memory fake of the unit of work just calls `work` with in-memory repositories (`ONION-TST-02`).
