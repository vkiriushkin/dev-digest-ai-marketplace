---
name: unit-testing
description: "Rules for plain vitest unit tests (`*.test.ts`) in any TypeScript package: a fixed clock, cleanup after each test, fakes only at input/output boundaries, the LLM through a fake provider, no snapshots of dynamic output, and a comment with the expected behaviour before each assertion. Use when you write or review a `*.test.ts` file. Not for integration tests with a real database, `*.test.tsx` (use react-testing-library) or end-to-end tests."
metadata:
  version: "2.0.0"
---

# Unit testing (`*.test.ts`)

A unit test must give the **same result on every run**, on any machine, in any
order, with no keys and no network. These six rules make that true.

## Scope

- **Applies to:** plain `*.test.ts` files run by vitest, in any package.
- **Does not apply to:**
  - Integration tests with a real database (often named `*.it.test.ts`).
  - `*.test.tsx`: React component tests. Use the `react-testing-library` skill.
  - End-to-end tests.
  - Tests run by another runner, for example `node --test`.
- **Precedence:** the project's own `AGENTS.md` / `CLAUDE.md` and testing docs
  win over this skill.
- **Copy the neighbours:** read the existing tests next to the code first. Use
  their helpers and factories. Do not invent a second way to build the same
  object.

## Rule 1. Fixed clock

The test controls time. The real clock never decides the result.

- If the code takes a time value (`now`, a `Date` argument, a clock object),
  pass a fixed value. This is the first choice.
- If the code reads the clock itself (`Date.now()`, `new Date()`), freeze it:

  ```ts
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-15T10:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  ```

- Write dates as ISO strings with `Z` (UTC). Never depend on the machine's
  time zone or locale.
- Never build an expected value from the real clock (`Date.now() + 1000`).
- No `sleep`, no `setTimeout` with a real delay. Advance fake time
  (`vi.advanceTimersByTime(ms)`, `await vi.runAllTimersAsync()`) or `await` the
  promise.
- The same goes for randomness: inject the value, or stub `Math.random` /
  `crypto.randomUUID` when the assertion depends on it.

## Rule 2. Clean up after each test

Each test starts from a clean state and leaves nothing behind. A test never
needs another test to run first.

- Build state in `beforeEach` or a small factory (`makeService()`), not in
  module-level variables that tests change.
- Undo every global change in `afterEach`:

  | You changed | Undo it with |
  |---|---|
  | `vi.spyOn(...)`, `vi.fn()` replacements | `vi.restoreAllMocks()` |
  | `vi.stubGlobal('fetch', …)` | `vi.unstubAllGlobals()` |
  | `vi.stubEnv('X', …)` | `vi.unstubAllEnvs()` |
  | `vi.useFakeTimers()` | `vi.useRealTimers()` |
  | a temp folder from `mkdtemp(join(tmpdir(), 'test-'))` | `await rm(dir, { recursive: true, force: true })` |
  | a local HTTP server | `server.closeAllConnections()` and `await` its `close()` |

- Write files only inside a temp folder made with `mkdtemp`. Never write into
  the repo or a fixed path.
- Listen only on port `0` (a free port) and read the real port back.
- No `.only(` or `.skip(` left in the file.

## Rule 3. Fake only the input/output boundaries

Replace only what leaves the process. Run the real code inside it.

- **Fake these (the boundaries):** the network (`fetch`, HTTP clients),
  external APIs, the file system outside a temp folder, the database (in the
  unit lane), the clock, randomness, secrets, the LLM.
- **Use the project's shared fakes** if there are any. If there are none, write
  one small typed fake per port (`class FakeMailer implements Mailer`) and reuse it.
- **Do not fake** your own domain code, pure functions, mappers, Zod schemas or
  services of the same module. Do not `vi.mock` a sibling file only to make a
  test shorter. If a test needs many fakes, the code under test probably does
  too much: say so, do not hide it with more fakes.
- **Assert outcomes, not calls.** Check the return value, the thrown error, the
  HTTP response or the data a fake received. Check a fake's calls only when the
  call itself is the behaviour (for example "sends no second request").
- A test never runs a real external command (`git`, a cloud CLI), never calls the
  real network and never reads a real secrets file or a `.env` file.

## Rule 4. The LLM goes through a fake provider

No test calls a real model, and no test needs an API key.

- Use the project's shared fake LLM provider if there is one. Do not write a
  second one: a hand-written fake drifts from the interface, and a `vi.fn()` fake
  can pass vitest but fail `tsc`.
- If there is none, write one small typed fake that implements the project's LLM
  port. Adapt the names in this example to that port:

  ```ts
  export class FakeLLMProvider implements LLMProvider {
    readonly calls: StructuredRequest<unknown>[] = [];
    /** One fixture per schema name. */
    constructor(private readonly fixtures: Record<string, unknown>) {}

    async completeStructured<T>(req: StructuredRequest<T>): Promise<T> {
      this.calls.push(req);
      return req.schema.parse(this.fixtures[req.schemaName]);
    }
  }

  const llm = new FakeLLMProvider({ OrderSummary: { title: 'Two books', total: 2400 } });
  ```

- A flow with several LLM calls: one fixture per request, keyed by schema name.
- The fixture must pass the request schema, so the fake parses it. Build fixtures
  from real-looking data that holds every field the test checks (a fixture with
  `total: null` does not test the total).
- The one exception — errors, retries and changing answers, when the shared fake
  cannot script them: write a small object that implements the LLM port and
  returns or throws step by step.
- To check the prompt, read `llm.calls` and assert the parts that matter with
  `toContain` or a field check, not the whole prompt text.
- Testing a real adapter (for example its retry on HTTP 429): point it at a
  local server on port `0` with a fake key string. Never at the real provider.

## Rule 5. No snapshots of dynamic output

- Do not use `toMatchSnapshot` or `toMatchInlineSnapshot` for output that can
  change without a bug: prompts, LLM output, generated Markdown, timestamps,
  ids, error stacks, file paths, ordered results from a set or a map.
- Assert the fields that carry the behaviour: `toEqual` on a small object,
  `toMatchObject` for the parts that matter, `expect.any(String)` for an id.
- Sort a list before you compare it when its order is not part of the
  behaviour.
- When you are not sure, do not use a snapshot. A snapshot is updated without
  reading, so it does not catch a regression.

## Rule 6. A comment with the expected behaviour before each assertion

Put one short comment before each `expect` (or before one group of `expect`
calls on the same result). The comment says **what must be true and why**, in
plain words. It does not repeat the code.

Example (one item is in stock, the other is not):

```ts
it('orders only the items that are in stock', async () => {
  const stock = new FakeStockClient({ book: 5, pen: 0 });
  const payments = new FakePaymentGateway();

  const result = await placeOrder({
    items: [{ sku: 'book', priceCents: 1200 }, { sku: 'pen', priceCents: 300 }],
    stock,
    payments,
  });

  // Expected: only the item in stock is in the order.
  expect(result.items.map((i) => i.sku)).toEqual(['book']);
  // Expected: the missing item is kept in `rejected`, so the user can see why.
  expect(result.rejected).toHaveLength(1);
  // Expected: the customer pays for the book only (1200), not for both items (1500).
  expect(payments.charges).toEqual([{ amountCents: 1200 }]);
});
```

- Bad: `// check rejected has one item` (repeats the code).
- Good: `// Expected: <the behaviour>, <the reason or the AC>`.

## Checklist

Before you finish a `*.test.ts` file:

- [ ] No real clock or real randomness decides a result (Rule 1).
- [ ] `afterEach` undoes every spy, stub, env change, fake timer, temp folder
      and server; the tests pass in any order (Rule 2).
- [ ] Fakes only at the boundaries, taken from the project's shared fakes when
      one exists (Rule 3).
- [ ] The LLM is the shared fake provider, or a scripted one only for errors and
      retries; no second fake class, no keys, no network (Rule 4).
- [ ] No snapshot of dynamic output (Rule 5).
- [ ] Each assertion has an `// Expected: …` comment before it (Rule 6).
- [ ] The narrowest test command passes, then the package `typecheck` (commands
      in the project's docs or `package.json`).
- [ ] If the typecheck does not cover the test folder, check the types of new
      tests by hand.
