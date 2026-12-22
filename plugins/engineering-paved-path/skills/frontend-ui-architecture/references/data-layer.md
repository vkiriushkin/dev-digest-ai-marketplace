# Data layer

Where server data code lives in the frontend source folder (`src/`). For effect
and state rules, see `react-best-practices`. For Next.js fetching patterns, see
the Next.js docs.

## Contents

1. Layers
2. Data hooks
3. Query keys (new code)
4. Server state vs client state
5. Mapping API data to view data

## 1. Layers

```
component ──► lib/hooks/<domain>.ts ──► lib/api.ts ──► backend API
                     │
                     └──► shared/ (contract types)
```

| Layer | File | Rule |
|---|---|---|
| HTTP client | `lib/api.ts` | The only `fetch` call. Normalises errors to `ApiError`. Reads the base URL once |
| Data hooks | `lib/hooks/<domain>.ts` | One file per API domain (`orders`, `users`, `payments`). The only callers of `api` |
| Components | anywhere | Call data hooks. Never call `fetch`, `api` or build an endpoint URL |

A new API domain gets a new `lib/hooks/<domain>.ts`.
If the project has a `lib/hooks/index.ts`, add a line there.

## 2. Data hooks

- One hook per endpoint use: `useOrders()`, `useOrder(id)`, `useUpdateOrder()`.
- A query that depends on an id takes `id | null | undefined` and sets `enabled: !!id`.
- Cache updates after a mutation (`setQueryData`, `invalidateQueries`) live in the
  mutation hook's `onSuccess`, not in the component.
- A hook may reshape data with `select` when every caller needs the same shape.
  A screen-specific shape is a pure helper next to the screen.
- A hook with no UI yet may belong to a planned feature. Do not delete it without asking.

## 3. Query keys (new code)

Older code often writes key arrays inline. For new or touched domains:

- Define one key factory per domain file, from general to specific
  (`orderKeys.all` → `orderKeys.payments(orderId)`).
- When the same query is needed outside the hook (prefetch, `ensureQueryData`,
  `useSuspenseQuery`), define it once with `queryOptions({ queryKey, queryFn })`
  and use that object everywhere.
- Components do not import `useQueryClient` to invalidate by hand. They call a
  mutation hook or a small `useInvalidate…` hook from the domain file.
- Do not wrap `useQuery` in a hook that only renames it. A hook should add a key,
  a query function, `enabled` or a shared `select`.

Example: [examples.md, section 7](examples.md#7-hand-written-query-keys--key-factory-new-code).

## 4. Server state vs client state

| Kind | Home |
|---|---|
| Data from the API | TanStack Query cache. Never copy it into `useState` |
| Shareable UI state (tab, filter, selected item, open drawer) | URL search params, read through one hook per route |
| Local UI state (hover, input text, open menu) | `useState` in the component that needs it |
| App-wide UI context (theme, active workspace, toasts) | a provider in `lib/` (`theme.tsx`, `workspace-context.tsx`, `toast.tsx`) |

Do not add a global store for data the cache or the URL already holds.

## 5. Mapping API data to view data

- Contracts (the shared contracts package) describe the API. Components may use them directly.
- When a view needs a different shape (grouped, counted, merged), write a pure
  function: `toOrderGroups(orders)`, `statusCounts(orders)`. Put it in the
  view's `helpers.ts`, or in `lib/<topic>.ts` when 2+ routes use it.
- Do not put mapping code in `lib/api.ts`. It stays a thin transport.
- When the server can return the needed shape cheaply, prefer changing the
  endpoint over complex client-side joins. If contracts are copied
  between packages, change every copy.
