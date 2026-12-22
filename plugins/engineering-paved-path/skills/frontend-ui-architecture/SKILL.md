---
name: frontend-ui-architecture
description: "Decides where frontend code lives and how it is split in a Next.js App Router, React and TanStack Query project. Use when creating, moving, splitting or reviewing components, pages, hooks, constants, helpers, types or styles, or when someone asks 'where should this go', 'should I extract this', 'is this component too big', or about folder structure, colocation or import boundaries. Code organization only, not performance, hooks rules or tests."
metadata:
  version: "2.0.0"
---

# Frontend UI architecture

Rules for **where code goes** and **how it is split** in the frontend source
folder (`src/` below). Items marked **(new code)** are improvements: apply them
to code you write or touch, do not start a mass migration.

The paths are an example layout. If the project uses other folder names, map
them to the same roles. The project's own `AGENTS.md` / `CLAUDE.md` wins over
this skill.

The files of this skill are in `${CLAUDE_SKILL_DIR}`.

Code examples: [references/examples.md](references/examples.md).
Data layer (API client, hooks, query keys): [references/data-layer.md](references/data-layer.md).
Next.js placement (server/client code, routes, Server Actions): [references/nextjs-placement.md](references/nextjs-placement.md).

## Core principles

1. **Colocate.** Put code as close as possible to where it is used.
2. **Promote on the second consumer.** Move code up a level only when a second
   place needs it. Do not create shared code for one user (AHA: avoid hasty abstractions).
3. **One-way imports.** Code depends "downwards" only (see [Import rules](#import-rules)).
4. **Thin UI, pure logic.** Components render and wire events. Rules and
   calculations live in pure functions. State and side effects live in hooks.
5. **Reuse before you create.** Search for an existing component, primitive,
   helper or hook first (`grep` the name and the idea). If it lives in another
   route, promote it; do not write a second copy.
6. **New files follow this skill; edits follow the neighbours.** A new file uses
   every rule here, including **(new code)** rules. In an existing file, match its
   current style, and fix a (new code) gap only in the lines you change anyway.
   Mention bigger gaps to the user instead of fixing them.

## Terms

- **Route** — one folder that has a `page.tsx` (one URL). A nested route
  (`orders/[number]`) is a different route from its parent (`orders`).
- **Route folder** — `app/<route>/`, including its `_components/`.
- **Nearest common parent** — the closest **component or route folder** that
  contains all users. Skip the `_components/` folder itself: if two children of
  `OrdersListView` share a constant, it goes to `OrdersListView/constants.ts`.
- **Domain** (for data hooks) — a group of API endpoints for one resource
  (orders, users, payments). Use the `lib/hooks/` file that already holds hooks
  for the same resource; a new resource gets a new file.

## Map of `src/`

| Folder | Holds | May import from |
|---|---|---|
| `app/<route>/page.tsx` | Route entry. Thin. | everything below |
| `app/<route>/{constants,helpers,styles}.ts`, `app/<route>/use<Thing>.ts` | Code shared by the page and several of its components | `components/`, `lib/`, `ui/`, `shared/` |
| `app/<route>/_components/<Name>/` | Components used by this route only | its ancestors in the route folder, `components/`, `lib/`, `ui/`, `shared/` |
| `components/<kebab-name>/` | App components used by 2+ routes (`app-shell`, `data-table`, `user-menu`) | `lib/`, `ui/`, `shared/` |
| `lib/hooks/<domain>.ts` | Every data hook (TanStack Query). The only callers of `api` | `lib/api.ts`, `shared/` |
| `lib/api.ts` | The only HTTP client | — |
| `lib/<topic>.ts` | Shared pure functions and app-wide context/providers, named by topic (`format-price.ts`, `tracking-urls.ts`) | `ui/`, `shared/` |
| `ui/` (or a package) | The project's UI library: generic primitives. Import only from its one entry point | — |
| `shared/` (or a package) | The shared contracts package: Zod contracts and their types. If contracts are copied between packages, change every copy | — |
| `messages/en/<feature>.json` (next to `src/`) | All UI text, if the project uses a translation library such as next-intl | — |

## Where does it go?

Find the row. Pick the **leftmost** column that is true.

| What | Used by one component | Used by several components of one route | Used by 2+ routes |
|---|---|---|---|
| Component | `<Parent>/_components/<Name>/` | `app/<route>/_components/<Name>/` | `components/<kebab-name>/` |
| Constant | `<Name>/constants.ts` | `constants.ts` of the nearest common parent | `lib/<topic>.ts` |
| Pure function (domain rule, format, sort, filter, map) | `<Name>/helpers.ts` | `helpers.ts` of the nearest common parent | `lib/<topic>.ts` |
| UI behaviour hook (keyboard, hover, clipboard, local state machine) | `<Name>/use<Thing>.ts` | `use<Thing>.ts` in the nearest common parent | `lib/use-<thing>.ts` |
| Data hook (server data) | always `lib/hooks/<domain>.ts` | same | same |
| Type | `<Name>/types.ts` (types that exist only for this view) | `types.ts` of the nearest common parent | `lib/types.ts`; contract types come from the shared contracts package |
| Test | `<file>.test.ts(x)` next to the file it tests | same | same |
| Styles | `<Name>/styles.ts` | — (each component owns its styles) | primitive in the project's UI library |
| UI text | `messages/en/<feature>.json` | same | `messages/en/common.json` |

Never put shared code in a sibling's folder and import it sideways.
When the last-but-one user of promoted code goes away, leave the code where it
is unless the task is a cleanup.

A UI primitive (button, badge, chip, input): check the project's UI library
first. Add a new one there only when it is generic: no domain types, no API calls, no translated text. Visual
variants (`success`, `danger`) are fine. Anything else is an app component in `components/`.

## Component folder anatomy

```
<Name>/
  <Name>.tsx        component, named export (PascalCase)
  <Name>.test.tsx   test of the main interaction
  index.ts          public API: export { Name } from "./Name"
  constants.ts      module-level constants, CONSTANT_CASE
  helpers.ts        pure functions — no React, no hooks, no JSX
  styles.ts         export const s = { … } satisfies CSSProperties
  types.ts          view-only types (optional)
  use<Thing>.ts     hook used only by this component (optional)
  _components/      children used only by this component, same anatomy
```

- Create only the files you need. A 40-line component with no constants is one file plus `index.ts`.
- Other folders import a component **only through its `index.ts`**, never `<Name>/helpers` or `<Name>/_components/…`.
- **(new code)** In a new `index.ts`, re-export names explicitly. Do not use `export *`.
- Folder names: PascalCase for a component folder inside `_components/`, kebab-case for folders in `components/` and files in `lib/`.

## Splitting components

Split when **one** of these is true:

- The file has two or more unrelated jobs (for example a toolbar and a list).
- A JSX block has its own state or effects → make it a child component in `_components/`.
- The component file grows past ~200 lines (limit from `react-best-practices`).
- The same JSX + logic is needed in a second place → promote it (see the table above).

Do **not** split when:

- The piece is a few lines of JSX with no state. Keep it inline.
- The only reason is "it might be reused one day".

Extract **logic** before you split **markup**: move calculations to `helpers.ts`
and state to a hook first. The component often becomes small enough to stay whole.

## Pages and views

- `page.tsx` reads route input (params, search params), picks the route-level
  state (loading, error, not found) and renders a view. It holds no business rules.
- When a page needs more than that, put the work in `_components/<Route>View/`
  (`OrdersListView`, `SettingsView`) and keep `page.tsx` as a thin wrapper.
- URL-driven state (tab, filter, open drawer) is read and written in one small
  hook or helper per route, not with `URLSearchParams` code spread through the page.

## Business logic: three layers

| Layer | Contains | Rules |
|---|---|---|
| **Pure functions** (`helpers.ts`, `lib/<topic>.ts`) | Domain rules: filtering, sorting, counting, mapping API data to view data, validation, formatting | No React, no `api`, no `Date.now()` hidden inside (pass it in). Unit-test them directly |
| **Hooks** (`use<Thing>.ts`, `lib/hooks/`) | State, side effects, server data, subscriptions | Compose pure functions. Data hooks call `api`; components never call `fetch` or `api` |
| **Components** | JSX, event wiring, choosing loading / error / empty UI | Call hooks and helpers. No inline business rules longer than one expression |

Signs that logic is in the wrong layer:

- A `.filter().sort().map()` chain inside JSX → move it to `helpers.ts`.
- A component builds a query key or a URL by hand → move it to `lib/hooks/` or `lib/<topic>.ts`.
- A helper imports React or calls a hook → it is a hook; rename it `use…`.
- A function named `use…` calls no hooks → it is a helper; rename it.

## Constants

- Module-level, `CONSTANT_CASE`, typed (`as const`, `readonly`, or an explicit `Record` type).
- One short doc comment when the meaning is not obvious (`/** Orders below this total are hidden. */`).
- No magic numbers or strings in components: thresholds, limits, key maps and
  option lists go to `constants.ts`.
- Static arrays and objects passed as props are constants too (not created inline in JSX).
- UI text is never a constant: it goes to `messages/`.
- Environment values are read in one place (`lib/api.ts` reads `NEXT_PUBLIC_API_BASE`), not across components.

## Helpers vs utils vs lib

- `helpers.ts` — pure functions for **this** component or route.
- `lib/<topic>.ts` — pure functions or app-wide setup used by 2+ routes. Name the file by its topic.
- Do **not** create `utils.ts`, `utils/` or `helpers/` grab-bag folders. A file named by kind collects unrelated code and dead code.

## Types

- API data types come from the shared contracts package. Never redefine them.
- A view type that only reshapes a contract lives next to the helper that builds it.
- Use `import type` for type-only imports.

## Import rules

```
app/<route>  ──►  components/  ──►  lib/, ui/, shared/
     │                                   ▲
     └───────────────────────────────────┘
```

- Inside one route folder, a child may import from its ancestors
  (`../../helpers` reaches the route's `helpers.ts`). An ancestor never imports
  a child's internals, only its `index.ts`.
- `components/` never imports from `app/`.
- `lib/` never imports components.
- One route never imports another route's `_components`. Promote the code to `components/` instead.
- `ui/` imports nothing from the app.
- **(new code)** Use the `@/` alias for anything outside the current route folder.
  Relative paths are fine inside one component folder or route. Do not write `../../../../`.

## Before you finish — checklist

- [ ] I searched for existing code before creating a component, helper, hook or primitive.
- [ ] Each new file is in the leftmost correct column of "Where does it go?".
- [ ] No component calls `fetch` or `api`; data goes through `lib/hooks/`.
- [ ] No business rule is longer than one expression in JSX or `page.tsx`.
- [ ] Constants and pure functions are outside the component body.
- [ ] Nothing imports another component's internals or another route's `_components`.
- [ ] Code used in a second place was promoted, not copied or imported sideways.
- [ ] No new `utils`/`helpers` grab-bag folder; no new `export *`.
- [ ] Moved or renamed files: imports updated, end-to-end tests checked if routes or visible text changed.

## Out of scope — use these instead

| Topic | Skill or docs |
|---|---|
| Hooks rules, state, effects, memoization, keys, a11y | `react-best-practices` |
| Next.js file conventions (`layout`, `loading`, `error`), RSC rules, data fetching patterns, metadata | the Next.js docs |
| Component tests | `react-testing-library` |
| Types and tsconfig | `typescript-expert` |
| Contract schemas | `zod` |
