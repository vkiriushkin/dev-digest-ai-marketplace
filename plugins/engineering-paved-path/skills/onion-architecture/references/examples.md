# Examples (bad → good)

The examples show the rule, not a real file.
Feature used throughout: **notes** — a user leaves short notes on an order.

## Contents

1. [Thick route → thin route + service + repository](#1-thick-route--thin-route--service--repository) — `RT-01`, `DB-01`
2. [Business rule in the service → domain](#2-business-rule-in-the-service--domain) — `APP-01`, `DOM-02`
3. [Concrete adapter in a service → port](#3-concrete-adapter-in-a-service--port) — `ADP-01`, `ADP-03`
4. [Whole container → narrow deps](#4-whole-container--narrow-deps) — `APP-02`
5. [Two writes, no transaction → unit of work](#5-two-writes-no-transaction--unit-of-work) — `APP-03`
6. [Zod in domain → plain types](#6-zod-in-domain--plain-types) — `VAL-02`
7. [Over-engineering → just enough](#7-over-engineering--just-enough) — "When NOT to add a layer"

## 1. Thick route → thin route + service + repository

```ts
// ✗ routes.ts — SQL and a business rule in the handler
import { and, eq } from 'drizzle-orm';
import * as t from '../../db/schema.js';

app.post('/orders/:id/notes', { schema: { params: IdParams, body: NoteInput } }, async (req) => {
  const { workspaceId, userId } = await getContext(app.container, req);
  const [order] = await app.container.db.select().from(t.orders)
    .where(and(eq(t.orders.workspaceId, workspaceId), eq(t.orders.id, req.params.id)));
  if (!order) throw new NotFoundError('Order not found');
  if (order.state === 'cancelled') throw new ValidationError('Order is cancelled');
  const [row] = await app.container.db.insert(t.notes)
    .values({ workspaceId, orderId: order.id, authorId: userId, body: req.body.body }).returning();
  return row;
});
```

```ts
// ✓ routes.ts — schema → context → one service call → DTO
app.post('/orders/:id/notes', { schema: { params: IdParams, body: NoteInput } }, async (req, reply) => {
  const { workspaceId, userId } = await getContext(app.container, req);
  const note = await service.addNote(workspaceId, userId, req.params.id, req.body.body);
  reply.status(201);
  return note;
});
```

```ts
// ✓ service.ts — orchestration only
async addNote(workspaceId: string, authorId: string, orderId: string, body: string): Promise<Note> {
  const order = await this.deps.orders.getById(workspaceId, orderId);
  if (!order) throw new NotFoundError('Order not found');
  const now = this.deps.now();
  const check = canAddNote(order, now);                 // domain
  if (!check.ok) throw new ValidationError(check.reason);
  return this.deps.notes.insert(workspaceId, { orderId, authorId, body, createdAt: now });
}
```

The SQL moves to `DrizzleNoteRepository` / `DrizzleOrderRepository` (see [drizzle.md](drizzle.md)).

## 2. Business rule in the service → domain

```ts
// ✗ service.ts — the rule is hidden in orchestration and reads the clock
if (order.state === 'cancelled' || Date.now() - order.closedAt.getTime() > 30 * DAY) {
  throw new ValidationError('Too late to add a note');
}
```

```ts
// ✓ domain.ts — pure, deterministic, testable without mocks
export const NOTE_WINDOW_DAYS = 30;

export function canAddNote(order: OrderSummary, now: Date): { ok: true } | { ok: false; reason: string } {
  if (order.state === 'cancelled') return { ok: false, reason: 'Order is cancelled' };
  if (order.closedAt && daysBetween(order.closedAt, now) > NOTE_WINDOW_DAYS) {
    return { ok: false, reason: 'Too late to add a note' };
  }
  return { ok: true };
}
```

## 3. Concrete adapter in a service → port

```ts
// ✗ service.ts — concrete class and a Stripe type inside ring 3
import { StripePaymentGateway } from '../../adapters/payments/stripe.js';
import type Stripe from 'stripe';
```

```ts
// ✓ service.ts — port type only; the container gives the instance
import type { PaymentGateway } from '../../shared/ports.js';
```

If the port lacks a method, add it to the port, the Stripe adapter and
`MockPaymentGateway`. The adapter maps the Stripe response to our type (`ONION-ADP-03`).

## 4. Whole container → narrow deps

```ts
// ✗ new service that takes everything
export class NoteService {
  constructor(private container: Container) {}
}
```

```ts
// ✓ the constructor says what the service uses
export class NoteService {
  constructor(private deps: {
    notes: NoteRepository;
    orders: Pick<OrderRepository, 'getById'>;
    now: () => Date;
  }) {}
}
```

## 5. Two writes, no transaction → unit of work

```ts
// ✗ service.ts — Drizzle in ring 3, or two writes that can half-succeed
await this.container.db.transaction(async (tx) => { /* … */ });
await this.notes.insert(ws, note);
await this.orders.touch(ws, note.orderId); // fails → note saved, order not updated
```

```ts
// ✓ service.ts — atomic through a port
await this.deps.uow.run(async ({ notes, orders }) => {
  await notes.insert(ws, note);
  await orders.touch(ws, note.orderId);
});
```

## 6. Zod in domain → plain types

```ts
// ✗ domain.ts
import { z } from 'zod';
export const Note = z.object({ id: z.string(), body: z.string().max(2000) });
```

```ts
// ✓ domain.ts — plain type; length is checked at the HTTP boundary by NoteInput
export interface Note { id: string; orderId: string; authorId: string; body: string; createdAt: Date }
```

## 7. Over-engineering → just enough

```ts
// ✗ an interface, a factory and a mapper for one pure function
export interface NoteBodyTrimmer { trim(body: string): string }
export class DefaultNoteBodyTrimmer implements NoteBodyTrimmer { /* … */ }
```

```ts
// ✓ a function in domain.ts
export const trimNoteBody = (body: string) => body.trim().replace(/\s+\n/g, '\n');
```

Also fine: a read-only list endpoint whose service method is one line,
`return this.deps.notes.listByOrder(ws, orderId);`.
