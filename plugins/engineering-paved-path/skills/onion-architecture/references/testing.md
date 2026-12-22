# Testing by ring

Rules: `ONION-TST-01`…`04`. File names and helpers below are examples; the project's own testing docs win.

| Ring | Test type | Doubles | File name |
|---|---|---|---|
| 1 · Domain | unit | none | `test/<m>-<topic>.test.ts` |
| 3 · Application | unit | in-memory fakes of ports, mocks from `src/adapters/mocks.ts` | `test/<m>-service.test.ts` |
| 4 · Repository | integration | real Postgres (Testcontainers, `test/helpers/pg.ts`) | `test/<m>-repo.it.test.ts` |
| 4 · Route | HTTP | `buildApp({ config, db, overrides })` + `app.inject()` | `*.test.ts`, or `*.it.test.ts` when it needs Postgres |

## `ONION-TST-01` — domain without mocks

Domain is pure and deterministic (`ONION-DOM-02`), so a test is input → output.
If a domain test needs a mock, the code under test is not domain.

## `ONION-TST-02` — services with fakes

An in-memory fake implements the port with a `Map`. It is often simpler and
more honest than a mock that records calls.

```ts
class InMemoryNoteRepository implements NoteRepository {
  private rows = new Map<string, Note>();
  async listByOrder(_ws: string, orderId: string) {
    return [...this.rows.values()].filter((n) => n.orderId === orderId);
  }
  async insert(_ws: string, note: Omit<Note, 'id'>) {
    const saved = { ...note, id: `n${this.rows.size + 1}` };
    this.rows.set(saved.id, saved);
    return saved;
  }
}

const service = new NoteService({
  notes: new InMemoryNoteRepository(),
  email: async () => new MockEmailSender(),
  jobs,
});
```

A narrow-deps service (`ONION-APP-02`) is what makes this possible without
building a container.

## `ONION-TST-03` — repositories against real Postgres

- A test that needs a real Postgres is named `*.it.test.ts`, so the unit test run can skip it.
- Test what SQL can break: workspace scoping (`ONION-DB-03`), mapping to the domain type, casts, transaction rollback.

## `ONION-TST-04` — routes through `inject`

- Use `buildApp({ config, db, overrides: { payments: new MockPaymentGateway() } })`. Without the override, a test on a machine with keys can call the real API.
- Assert status codes, the DTO shape and the error envelope. Business cases belong in service and domain tests.
