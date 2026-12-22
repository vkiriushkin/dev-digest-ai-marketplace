# Next.js placement

Where code goes in the App Router. For file conventions (`layout`, `loading`,
`error`), RSC rules and fetching patterns, see the Next.js docs. This file
covers only **placement**.

## Contents

1. Placement strategy
2. Private folders and route groups
3. Server and client code
4. If server-side data or Server Actions are added

## 1. Placement strategy

Next.js supports three strategies. This skill uses the third:

| Strategy | Used in this skill? |
|---|---|
| All app code outside `app/`; `app/` only for routing | No |
| Shared folders at the top of `app/` | No |
| Shared code at the root of `src/`; route-only code inside the route segment | **Yes** |

So: route-only code lives in `app/<route>/_components/`. Shared code lives in
`src/components/` and `src/lib/`. If the project already uses another strategy,
keep that one. Do not mix strategies.

## 2. Private folders and route groups

- A folder that starts with `_` is a **private folder**. Next.js does not route
  it. Use `_components/` for route components. Route-wide
  `constants.ts`, `helpers.ts`, `styles.ts` and hooks sit next to `page.tsx`.
- Only `page.tsx` and `route.ts` make a URL. Other files in a route folder are safe to colocate.
- Use a **route group** `(name)/` to share a layout between some routes or to
  group routes by area. It does not change the URL. Do not add one only for tidiness.
- Code that only one route uses stays in that route's folder. Code used by a
  parent route and its nested route (`orders` and `orders/[number]`) counts as
  "2+ routes" and goes to `src/components/` or `src/lib/`.

## 3. Server and client code

This skill assumes a common setup: the web app talks to a separate backend API,
and client components read data through TanStack Query hooks.

Placement rules:

- Put `"use client"` at the **lowest** component that needs it (state, effects,
  browser APIs, event handlers), not on a layout or a whole tree, when the parent can stay a Server Component.
- Everything a `"use client"` file imports becomes client code. Keep server-only
  modules out of its import graph.
- A shared component that must work on both sides stays free of `"use client"`.
  Wrap it in a small client wrapper where a client is needed.
- Pass server-rendered content into a client component through `children` (slot pattern).
- Providers (`lib/providers.tsx`) are client wrappers. Render them as deep in the tree as possible.

## 4. If server-side data or Server Actions are added

If the project uses them or a task adds them, place them like this:

| What | Where | Rule |
|---|---|---|
| Server-only data access (DAL — data access layer) | `src/server/<domain>.ts` or `src/lib/server/<domain>.ts` | First line `import "server-only"`. Only this layer reads secrets or server env vars. Return small DTOs (data transfer objects), not raw records |
| Server Actions | `app/<route>/actions.ts` with `"use server"` at the top; shared ones in `src/server/actions/` | Keep them thin: validate input (Zod), check access, call the DAL, return what the UI needs. Treat each action as a public POST endpoint |
| Route handlers | `app/api/<name>/route.ts` | Only for callers that are not the React tree (webhooks, external clients) |

Never import a DAL module from a file with `"use client"`. The `server-only`
import turns that mistake into a build error.

If the project has a separate backend API, do not move API logic into Next.js
without a task that asks for it.
