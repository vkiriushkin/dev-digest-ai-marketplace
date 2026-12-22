# Fastify routes (driving adapter)

Rules: `ONION-RT-01`…`04`. Fastify details (hooks, plugins, schemas): skill `fastify-best-practices`.

## The shape of a route

A route does four things, in this order:

1. Fastify validates input with the Zod schema in route options (`ONION-RT-02`).
2. The project's request-context helper (`getContext(app.container, req)` here) gives `workspaceId` and `userId`.
3. One service call.
4. Set the status code and return a DTO (`ONION-RT-04`).

```ts
app.post('/orders/:id/cancel', { schema: { params: IdParams } }, async (req, reply) => {
  const { workspaceId } = await getContext(app.container, req);
  const order = await service.cancel(workspaceId, req.params.id);
  reply.status(200);
  return order; // Order DTO from the shared contracts package
});
```

## What does not belong in a route (`ONION-RT-01`)

| Found in a route | Move it to |
|---|---|
| `import … from 'drizzle-orm'`, `db/schema`, `app.container.db` used inside a handler | repository (`ONION-DB-01`) |
| `(await app.container.payments()).…`, `app.container.storage.…` calls | service, through the port |
| `if (order.status === …)` business branching | domain function, called by the service |
| Loops that merge or summarise data | domain function |
| `try/catch` that turns errors into status codes | throw `AppError` in the service (`ONION-APP-04`) |
| `Schema.parse(req.body)` | `schema: { body: Schema }` in route options (`ONION-RT-02`) |

Wiring is allowed at plugin setup (outside handlers): reading
`app.container.db`, `app.container.jobs` or the `app.container.payments`
accessor once to build the repository and the service (see [adapters-and-di.md](adapters-and-di.md#onion-app-02-new-code--narrow-dependencies)).

Allowed in a route handler: choosing the status code (`201` vs `200`), reading
`req.params` / `req.query` / `req.body`, `reply.header`, SSE wiring
(`src/platform/sse.ts`).

## Plugins, encapsulation and decorators (`ONION-RT-03`)

- One module = one Fastify plugin (`export default async function <m>Routes(app)`), registered in `src/modules/index.ts`.
- `register` creates an encapsulated context. Hooks and decorators added inside a module plugin stay inside it. Keep it that way.
- `app.decorate('container', container)` is the one app-wide decorator. Do not add `app.decorate('orderService', …)` or put business functions on `app` / `request`. Services are created from the container.
- Cross-cutting HTTP concerns (error handler, rate limit, CORS, helmet) are app-level infrastructure in `src/app.ts`, not in modules.

## Errors

The service throws `NotFoundError`, `ValidationError`, `ExternalServiceError`,
`ConfigError` or another `AppError`. The shared error handler builds the
`{ error: { code, message, details } }` body and the status. Routes do not
build error bodies.

## SSE and streaming

Streaming routes (for example order status events) are still thin: the route subscribes to
`container.events` and writes them to the response. The work that creates the
events is a use case in the service.
