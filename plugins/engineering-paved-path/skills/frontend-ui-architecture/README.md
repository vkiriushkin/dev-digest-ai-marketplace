# frontend-ui-architecture

**Version:** 2.0.0 (also in `SKILL.md` → `metadata.version`).

This skill tells an agent **where frontend code goes** and **how to split it** in
a Next.js App Router project: components, pages, hooks, constants, helpers, types, styles and
business logic. It does not cover performance, hooks rules or tests.

## Why this skill exists

- Other skills cover how to write React code, but not where it goes.
  `react-best-practices` has only a short "Code Organization" section.
- Without shared rules, code drifts: thick `page.tsx` files, deep relative
  imports (`../../../../`) and query keys written by hand in many places.
  The fixes are marked as **(new code)** rules, so they apply to new or touched
  code only.

The paths are an example layout. Map them to the project's own folder names.
The project's own `AGENTS.md` / `CLAUDE.md` wins over the skill.

## Files

| File | What it holds | Loaded |
|---|---|---|
| `SKILL.md` | Placement table, component anatomy, split rules, logic layers, import rules, checklist | When the skill triggers |
| `references/examples.md` | Bad / good code pairs | When the agent needs an example |
| `references/data-layer.md` | API client, data hooks, query keys, server vs client state | When the task touches data |
| `references/nextjs-placement.md` | App Router placement: private folders, route groups, server/client code, DAL, Server Actions | When the task touches routes or server code |

## Scope compared to other skills

| Topic | Skill or docs |
|---|---|
| Where code goes, how it is split, module boundaries | **frontend-ui-architecture** |
| Hooks rules, state, effects, memoization, a11y | `react-best-practices` |
| Next.js file conventions, RSC rules, fetching patterns | the Next.js docs |
| Component tests | `react-testing-library` |

## Decisions where sources disagree

| Question | Sources say | Decision in this skill |
|---|---|---|
| `index.ts` barrel files | Comeau and Wieruch: OK for short imports. FSD: one explicit index per slice. TkDodo and Bulletproof React: avoid barrels | One `index.ts` per component folder. In new files, re-export names explicitly; no `export *` |
| `utils` vs `helpers` vs `lib` | Comeau: utils = generic, helpers = project-specific. Bulletproof: `lib` = configured libraries. Kent C. Dodds: avoid a global utils folder | `helpers.ts` per component; `lib/<topic>.ts` for shared code; no grab-bag `utils` |
| Feature folders vs route folders | Bulletproof React: `src/features/*`. FSD: six layers. Next.js: no opinion | Route `_components/` + `src/components/` + `src/lib/`, with the one-way import rules from Bulletproof React |
| Data hooks vs `queryOptions` | Older TkDodo post: custom hooks. Newer posts: `queryOptions` + key factories per feature | One `lib/hooks/<domain>.ts` per API resource. New code adds key factories and `queryOptions` where a query is reused |
| Container / presentational split | Abramov 2015: split. Abramov 2019 and React docs: use custom hooks instead | No container components for their own sake. Logic goes to hooks and pure functions; `page.tsx` + `<Route>View` give the route boundary |

## Sources

All links were opened on 2026-12-01 unless marked otherwise.

### Official docs — Next.js

1. [Project structure and organization](https://nextjs.org/docs/app/getting-started/project-structure) — three placement strategies, private `_folders`, route groups, `src/`.
2. [Data Security](https://nextjs.org/docs/app/guides/data-security) — Data Access Layer (DAL), DTOs, `server-only`, thin Server Actions.
3. [Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components) — `"use client"` at the leaves, slot pattern, providers.
4. [The Server and Client Boundary](https://nextjs.org/docs/app/guides/server-and-client-boundary) — imports cross the boundary; client wrappers for shared components.
5. [Server Actions and Mutations](https://nextjs.org/docs/app/guides/server-actions) — `actions.ts` placement; an action is a public endpoint.
6. [How to Think About Security in Next.js](https://nextjs.org/blog/security-nextjs-server-components-actions) — Sebastian Markbåge; the reasoning behind the DAL.

### Official docs — React

7. [Thinking in React](https://react.dev/learn/thinking-in-react) — split by single responsibility; minimal state.
8. [Reusing Logic with Custom Hooks](https://react.dev/learn/reusing-logic-with-custom-hooks) — when to extract a hook; `use` prefix only for functions that call hooks.
9. [You Might Not Need an Effect](https://react.dev/learn/you-might-not-need-an-effect) — derive during render; logic in event handlers.
10. [Keeping Components Pure](https://react.dev/learn/keeping-components-pure) — pure render; the base for pure domain functions.

### Architecture methods

11. [Bulletproof React — Project Structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md) — Alan Alickovic; feature folders, one-way imports, no barrels.
12. [Feature-Sliced Design — Layers](https://feature-sliced.design/docs/reference/layers) — layers and the import rule.
13. [Feature-Sliced Design — Slices and segments](https://feature-sliced.design/docs/reference/slices-segments) — name folders by purpose, not by kind.
14. [Feature-Sliced Design — Public API](https://feature-sliced.design/docs/reference/public-api) — explicit re-exports, no `export *`.
15. [Feature-Sliced Design — Usage with Next.js](https://feature-sliced.design/docs/guides/tech/with-nextjs) — FSD next to the `app/` router.
16. [Modularizing React Applications with Established UI Patterns](https://martinfowler.com/articles/modularizing-react-apps.html) — Juntao Qiu (martinfowler.com); presentation / domain / data layers.
17. [Colocation](https://kentcdodds.com/blog/colocation) — Kent C. Dodds; keep code close to where it is used.
18. [AHA Programming](https://kentcdodds.com/blog/aha-programming) — Kent C. Dodds; avoid hasty abstractions.
19. [React Folder Structure](https://www.robinwieruch.de/react-folder-structure/) — Robin Wieruch; grow the structure step by step; promote shared code.
20. [Delightful React File/Directory Structure](https://www.joshwcomeau.com/react/file-structure/) — Josh Comeau; folder per component, helpers vs utils, constants.

### TanStack Query, barrels, boundaries, naming

21. [Practical React Query](https://tkdodo.eu/blog/practical-react-query) — TkDodo; server state stays in the cache.
22. [Effective React Query Keys](https://tkdodo.eu/blog/effective-react-query-keys) — TkDodo; key factories colocated per feature.
23. [The Query Options API](https://tkdodo.eu/blog/the-query-options-api) — TkDodo; `queryOptions` as the shared building block.
24. [Creating Query Abstractions](https://tkdodo.eu/blog/creating-query-abstractions) — TkDodo; when a custom query hook adds value.
25. [Please Stop Using Barrel Files](https://tkdodo.eu/blog/please-stop-using-barrel-files) — TkDodo; costs of barrels.
26. [eslint-plugin-boundaries](https://github.com/javierbrea/eslint-plugin-boundaries) and [its rules](https://www.jsboundaries.dev/docs/rules/) — enforce import rules between folders.
27. [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html) — naming and export rules.

### Skill authoring

28. [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) — Anthropic; concise body, progressive disclosure, third-person description.
29. [Agent Skills overview](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview) — Anthropic.
30. [Extend Claude with skills](https://code.claude.com/docs/en/skills) — Claude Code frontmatter fields.
31. [Agent Skills specification](https://agentskills.io/specification) — `name` and `description` limits; version goes in `metadata.version`.
32. [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) — Anthropic Engineering.
33. [skill-creator SKILL.md](https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md) — Anthropic; description and testing advice.

### Not verified (page did not load)

- [Presentational and Container Components](https://medium.com/@dan_abramov/smart-and-dumb-components-7ca2f9a7c7d0) — Dan Abramov. HTTP 403. Reprints quote his 2019 update: he no longer suggests this split and points to custom hooks. Check the original by hand.
- patterns.dev — Container/Presentational pattern (https://www.patterns.dev) — DNS error at research time; exact page URL not checked.

## How to change this skill

1. Edit `SKILL.md` or a file in `references/`. Keep `SKILL.md` under 500 lines.
2. Raise `metadata.version` in `SKILL.md` and the version at the top of this file:
   - patch (`1.0.1`) — wording, typos, examples;
   - minor (`1.1.0`) — a new rule or section;
   - major (`2.0.0`) — a rule changes or is removed.
3. Add a line to the changelog below.
4. New source → add it to "Sources" with its URL.

## Changelog

- **2.0.0** — General version for any Next.js App Router project. The rules did not change.
