# onion-architecture

**Version:** 2.0.0 (also in `SKILL.md` → `metadata.version`).

This skill makes an agent write and review TypeScript backend code by the rules
of Onion Architecture. It says which
ring each piece of code belongs to and which way imports may go. It has two
modes: **Write** (new code) and **Audit** (a read-only report on existing code).

## Why this skill exists

- Many backends have the parts of an onion (ports, adapters, a container), but
  nothing keeps the direction of imports. Routes use the ORM directly, modules
  import concrete adapters, and DB row types reach services.
- Other skills (`fastify-best-practices`, `drizzle-orm-patterns`, `zod`) say
  **how** to use each tool, not **where** the code goes.
- Refactoring existing code is a separate task. This skill guides new code and
  produces the audit for that refactoring.

## How to use it

- **Write:** the skill triggers on backend tasks. The agent follows the
  "Where does it go?" table and the Write checklist.
- **Audit:** ask "audit the `<name>` module with the onion-architecture skill".
  The agent follows `references/audit.md` and returns a report. It does not change code.
- **Check by hand:** run the command in the "Dependency check" section of
  `SKILL.md` from the backend package root. `dependency-cruiser` must already be
  installed in the project.
- **Other folder names:** the paths are an example layout. Map them to the same
  roles. The project's own `AGENTS.md` / `CLAUDE.md` wins over the skill.
- **Shared pure package:** copy `assets/dependency-cruiser.onion.cjs` into the
  project and set `SHARED_PURE_PACKAGE` at the top to turn on `ONION-CORE-01`.
  A plugin update replaces changes made inside the plugin folder.

## Files

| File | What it holds | Loaded |
|---|---|---|
| `SKILL.md` | Modes, dependency rule diagram, terms, ring map, "Where does it go?", legacy rules, all rule IDs, dependency check, Write checklist | When the skill triggers |
| `references/rings-and-placement.md` | Module layout, files → rings, shared code, shared pure package, domain rules | When placing code |
| `references/fastify.md` | Thin routes, encapsulation, decorators, errors | When the task touches routes |
| `references/drizzle.md` | Ports + Drizzle repositories, mapping, unit of work | When the task touches the DB |
| `references/validation.md` | Parse at the boundary, DTO vs domain, contract copies | When the task touches input or contracts |
| `references/adapters-and-di.md` | Adding/using adapters, narrow service deps, jobs | When the task adds a service or an adapter |
| `references/testing.md` | Test type per ring, in-memory fakes | When writing tests |
| `references/audit.md` | Audit steps, report format, severity, plan rules | Audit mode |
| `references/examples.md` | Bad → good pairs | When the agent needs an example |
| `assets/dependency-cruiser.onion.cjs` | Machine rules; rule names = rule IDs | Audit mode, Write checklist |

## Scope compared to other skills

| Topic | Skill |
|---|---|
| Rings, import direction, where backend code goes, layering audit | **onion-architecture** |
| Fastify API: hooks, plugins, schemas, performance | `fastify-best-practices` |
| Drizzle API: queries, relations, migrations | `drizzle-orm-patterns` |
| Table design and indexes | `postgresql-table-design` |
| Zod API | `zod` |
| Where frontend code goes | `frontend-ui-architecture` |

## Rationale: decisions and the sources behind them

Each decision below names the sources that shaped it. Numbers point to the
[Sources](#sources) list.

| Decision in the skill | Why | Sources |
|---|---|---|
| Four rings: domain, ports, application, infrastructure; imports point inwards | Palermo's tenets: the app is built around an independent model; inner layers define interfaces, outer layers implement them; infrastructure is pushed to the edge. Graça and Allegro map the same rings to DDD layers | [1], [2], [3], [4], [5], [7], [8] |
| Ports in inner rings, adapters in the outer ring; driving vs driven adapters | Ports & Adapters is the mechanism Onion uses for the outer ring. Cockburn's driving/driven split explains why routes and repositories are both "outside" | [9], [6], [10], [12] |
| Stable rule IDs, checked by dependency-cruiser | Architecture rules that are not checked drift. Fitness functions in CI are the common way to keep layering in TypeScript projects; the Fastify boilerplate does it with dependency-cruiser | [27], [28], [29], [30], [16] |
| The config is run by hand first; adding it to CI is a team decision | Adding rules to an existing codebase works best step by step, with a baseline for known violations | [28], [27] |
| Routes are thin; one module = one encapsulated Fastify plugin; no business decorators | Fastify encapsulation scopes decorators and hooks per plugin. Business logic stays out of the framework so it can be tested and moved | [13], [14], [15], [16] |
| Drizzle only in repositories; repositories return domain types | Repository pattern: the domain sees a collection-like interface, not the ORM. Separate persistence and domain models avoid a database-centric design | [18], [19], [11], [23] |
| Transactions through a unit-of-work port that hands out tx-bound repositories | Unit of Work keeps atomic writes in the application layer without importing the ORM there. Drizzle passes a `tx` executor that repositories can use | [17], [20], [21], [26] |
| Narrow constructor deps for new services, no whole `Container`; no DI framework | Passing the container is the Service Locator anti-pattern: it hides dependencies. A hand-written composition root is enough | [22], [24], [25] |
| Zod only at the boundary; domain uses plain types; job payloads are a boundary | Parse, don't validate: parse once at the edge into precise types; do not re-validate inside. External responses and stored data are untrusted input | [31], [32], [33], [34] |
| Domain is deterministic (time, IDs, config passed in) and tested without mocks; services tested with in-memory fakes | Pure inner rings make fast unit tests possible. Fakes are preferred over call-recording mocks for ports | [19], [35], [36] |
| "When NOT to add a layer" section | Onion is about import direction, not about file count. Avoid hasty abstractions: no interface for pure code, no mapper for identical shapes | [37], [4], [11] |
| An optional shared pure package is treated as a domain core with one adapter folder | This matches the Onion idea of a core that knows only its own ports | [1], [5] |
| Legacy code: new files follow the skill, edits follow the neighbours, no refactoring on the side | Same rule as `frontend-ui-architecture`. Keeps feature PRs small; the refactoring is planned from an audit | [28] |
| Short `SKILL.md`, details in `references/`, third-person description with trigger words, evals | Anthropic skill authoring guidance: progressive disclosure and a concise body | [38], [39], [40] |

### Decisions where sources disagree

| Question | Sources say | Decision in this skill |
|---|---|---|
| Separate domain model vs reuse DTO/row types | Domain-Driven Hexagon: always separate persistence and domain models [11]. Cosmic Python: start simple, add mapping when it pays off [18], [19] | Rows never leave the repository (`ONION-DB-02`). Domain type and DTO may be one type when the shapes match |
| Where Zod schemas may live | Some guides reuse schemas across layers in one service [32]. Others keep domain free of validation code [33] | Zod at the boundary and in contracts only. Domain may `import type` a DTO, never the schema value |
| DI: framework (Awilix) vs hand-written | Many Fastify templates use Awilix or Fastify decorators as DI [15], [16]. Seemann: a composition root, no locator [24], [25] | A hand-written `container.ts`. New services get narrow deps; no DI framework |
| Enforcement tool | dependency-cruiser [27], fresh-onion [29], ArchUnitTS as tests [30] | dependency-cruiser: widely used, works with tsconfig paths |
| Folder per layer vs file per layer in a module | Layer folders are common in templates [11], [16] | Files (`domain.ts`, `ports.ts`, `service.ts`, `repository.ts`, `routes.ts`); a `domain/` folder only when it grows |

## Sources

All links were opened on 2026-12-01 unless marked otherwise.

### Onion, hexagonal and clean architecture

1. [The Onion Architecture: part 1](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/) — Jeffrey Palermo; the original definition and tenets.
2. [The Onion Architecture: part 2](https://jeffreypalermo.com/2008/07/the-onion-architecture-part-2/) — Jeffrey Palermo; code sample of the rings.
3. [The Onion Architecture: part 3](https://jeffreypalermo.com/2008/08/the-onion-architecture-part-3/) — Jeffrey Palermo; dependency resolution at the edge.
4. [Onion Architecture: Part 4 – After Four Years](https://jeffreypalermo.com/2013/08/onion-architecture-part-4-after-four-years/) — Jeffrey Palermo; lessons and pragmatic limits.
5. [Onion Architecture](https://herbertograca.com/2017/09/21/onion-architecture/) — Herberto Graça; Onion vs layered, direction of dependencies.
6. [DDD, Hexagonal, Onion, Clean, CQRS, … How I put it all together](https://herbertograca.com/2017/11/16/explicit-architecture-01-ddd-hexagonal-onion-clean-cqrs-how-i-put-it-all-together/) — Herberto Graça; one map of all these ideas; use cases in the application layer.
7. [Onion Architecture](https://blog.allegro.tech/2023/02/onion-architecture.html) — Allegro Tech; a practical, production view.
8. [Onion Architecture layers](https://blog.ndepend.com/onion-architecture-layers/) — NDepend; layer responsibilities.
9. [Hexagonal Architecture](https://alistaircockburn.com/Articles/Hexagonal-Architecture) — Alistair Cockburn; ports and adapters, driving and driven sides.
10. [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html) — Robert C. Martin; the dependency rule.
11. [Domain-Driven Hexagon](https://github.com/Sairyss/domain-driven-hexagon) — Sairyss; TypeScript guide: modules, ports, repositories, separate models.
12. [Hexagonal architecture best practices](https://docs.aws.amazon.com/prescriptive-guidance/latest/hexagonal-architectures/best-practices.html) — AWS Prescriptive Guidance.

### Fastify

13. [Encapsulation](https://fastify.dev/docs/latest/Reference/Encapsulation/) — Fastify docs; plugin contexts.
14. [Plugins Guide](https://fastify.dev/docs/latest/Guides/Plugins-Guide/) — Fastify docs; `register`, decorators, `fastify-plugin`.
15. [Fastify plugins for backend Node.js API](https://snyk.io/blog/fastify-plugins-for-backend-node-js-api/) — Snyk; plugins as lightweight DI.
16. [fastify-boilerplate](https://github.com/marcoturi/fastify-boilerplate) — Marco Turi; Fastify 5 + clean architecture + dependency-cruiser in CI.

Also used for details: [Decorators](https://fastify.dev/docs/latest/Reference/Decorators/) and [Testing](https://fastify.dev/docs/latest/Guides/Testing/) (Fastify docs).

### Persistence, transactions, dependency injection

17. [Transactions](https://orm.drizzle.team/docs/transactions) — Drizzle docs; `db.transaction(tx => …)`, rollback, savepoints.
18. [Repository Pattern](https://www.cosmicpython.com/book/chapter_02_repository.html) — Cosmic Python (Percival, Gregory).
19. [A Brief Interlude: On Coupling and Abstractions](https://www.cosmicpython.com/book/chapter_03_abstractions.html) — Cosmic Python; fakes over mocks, testable core.
20. [Unit of Work Pattern](https://www.cosmicpython.com/book/chapter_06_uow.html) — Cosmic Python; UoW that hands out repositories.
21. [Unit of Work](https://martinfowler.com/eaaCatalog/unitOfWork.html) — Martin Fowler, PoEAA catalog.
22. [Inversion of Control Containers and the Dependency Injection pattern](https://martinfowler.com/articles/injection.html) — Martin Fowler; constructor injection vs service locator.
23. [Repository](https://martinfowler.com/eaaCatalog/repository.html) — Martin Fowler, PoEAA catalog.
24. [Composition Root](https://blog.ploeh.dk/2011/07/28/CompositionRoot/) — Mark Seemann.
25. [Service Locator is an Anti-Pattern](https://blog.ploeh.dk/2010/02/03/ServiceLocatorisanAnti-Pattern/) — Mark Seemann.
26. [Combining DDD, CQRS, and Clean Architecture](https://threedots.tech/post/ddd-cqrs-clean-architecture-combined/) — Three Dots Labs; repositories and transactions in practice.

### Enforcement

27. [Rules reference](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md) — dependency-cruiser; `forbidden`, `pathNot`, group matching (`$1`).
28. [Avoid cross-module dependencies with dependency-cruiser](https://dev.to/jacobandrewsky/avoid-cross-module-dependencies-with-dependency-cruiser-3b0b) — DEV; adding rules step by step, CI.
29. [Enforce Clean Architecture in your TypeScript projects with fresh-onion](https://dev.to/remojansen/enforce-clean-architecture-in-your-typescript-projects-with-fresh-onion-45pi) — Remo Jansen.
30. [ArchUnitTS](https://github.com/LukasNiessen/ArchUnitTS) — architecture rules as tests (alternative, not used).

### Validation

31. [Parse, don't validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/) — Alexis King.
32. [Validation at the Boundary](https://jagreehal.github.io/jagreehal-typescript-patterns/patterns/validation) — TypeScript patterns.
33. [Boundary Defense](https://iwasa-kosui.github.io/kamae-ts/en/boundary-defense.html) — kamae-ts.
34. [Runtime validation in TypeScript: where Zod ends and the type system begins](https://dev.to/gabrielanhaia/runtime-validation-in-typescript-where-zod-ends-and-the-type-system-begins-4e9e) — Gabriel Anhaia.

### Testing and simplicity

35. [Test Double](https://martinfowler.com/bliki/TestDouble.html) — Martin Fowler; fakes vs mocks.
36. [The Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html) — Ham Vocke (martinfowler.com).
37. [AHA Programming](https://kentcdodds.com/blog/aha-programming) — Kent C. Dodds; avoid hasty abstractions.

### Skill authoring

38. [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) — Anthropic.
39. [Extend Claude with skills](https://code.claude.com/docs/en/skills) — Claude Code docs.
40. [skill-creator SKILL.md](https://github.com/anthropics/skills/blob/main/skills/skill-creator/SKILL.md) — Anthropic; description and eval advice.

### Not verified (page did not load)

- [Repository pattern in NestJS with Drizzle ORM](https://medium.com/@vimulatus/repository-pattern-in-nest-js-with-drizzle-orm-e848aa75ecae) — Medium, HTTP 403 for automated requests. Found by search; it shows mapping between Drizzle rows and domain entities. Check by hand before you rely on it.

## How to change this skill

1. Edit `SKILL.md` or a file in `references/`. Keep `SKILL.md` under 500 lines.
2. A new or changed rule keeps the `ONION-<GROUP>-<NN>` format. Never reuse a removed ID.
3. A rule marked `[dc]` must have a rule with the same name (or the same name plus a suffix, like `ONION-DOM-01-io`) in `assets/dependency-cruiser.onion.cjs`. Run the dependency check after a change.
4. Raise `metadata.version` in `SKILL.md` and the version at the top of this file:
   - patch (`1.0.1`) — wording, typos, examples;
   - minor (`1.1.0`) — a new rule or section;
   - major (`2.0.0`) — a rule changes meaning or is removed.
5. Add a line to the changelog below. A new source → add it to "Sources" and to the rationale row it supports.

## Changelog

- **2.0.0** — General version for any TypeScript backend. Rule IDs did not change.
