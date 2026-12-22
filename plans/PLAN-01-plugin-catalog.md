# Development Plan: Plugin catalog on GitHub Pages
Ready: all open decisions answered.
Spec: `specs/SPEC-01-plugin-catalog.md` (AC-1 to AC-20)
Depends-on: none
Plan file: `plans/PLAN-01-plugin-catalog.md`

## Goal

Build the public catalog site from the approved spec. It lives in `site/`, uses Vite, React and TypeScript, and
GitHub Actions publishes it to GitHub Pages.

Done means: a visitor finds an artifact, reads what it does, and copies the install commands. A merge to `main`
updates the site. A broken plugin stops the publish.

**Before package 0:** a separate pull request (PR) adds one row to the AC-14 table of the spec
(see "Open decisions", Dependencies). This plan does not change the spec.

## AC coverage

Test levels:

- **unit**: `node --test`, no browser.
- **browser**: Playwright, on a production build of the sample marketplace, under the real base path.
- **manual**: by a person, after the site is published.

| AC | Steps | Test |
|---|---|---|
| AC-1 | 2, 3 | unit: `scripts/build-index.test.mjs` |
| AC-2 | 17 | manual only: "Manual checks", 1 |
| AC-3 | 3, 5, 17 | unit: `scripts/build-index.test.mjs`, `scripts/pages-workflow.test.mjs` |
| AC-4 | 4, 8 | unit: `site/src/search/search.test.ts` |
| AC-5 | 8 | unit: `site/src/search/search.test.ts` |
| AC-6 | 8 | unit: `site/src/search/search.test.ts` |
| AC-7 | 8 | unit: `site/src/search/search.test.ts` |
| AC-8 | 10 | browser: `site/e2e/catalog.spec.ts` |
| AC-9 | 9, 10 | unit: `site/src/search/highlight.test.ts`; browser: `site/e2e/catalog.spec.ts` |
| AC-10 | 9, 11 | unit: `site/src/search/view.test.ts`; browser: `site/e2e/catalog.spec.ts` |
| AC-11 | 9, 11 | unit: `site/src/search/view.test.ts`; browser: `site/e2e/catalog.spec.ts` |
| AC-12 | 5, 13, 14, 18 | unit: `site/vite/plugins.test.ts`; browser: `site/e2e/artifact.spec.ts`, `site/e2e/journey.spec.ts` |
| AC-13 | 3, 14 | unit: `scripts/build-index.test.mjs`; browser: `site/e2e/artifact.spec.ts` |
| AC-14 | 4, 15 | unit: `scripts/build-index.test.mjs`; browser: `site/e2e/artifact.spec.ts` |
| AC-15 | 16 | browser: `site/e2e/artifact.spec.ts`; manual: "Manual checks", 2 |
| AC-16 | 16 | browser: `site/e2e/artifact.spec.ts` |
| AC-17 | 16 | browser: `site/e2e/artifact.spec.ts` |
| AC-18 | 6, 12, 14 | browser: `site/e2e/not-found.spec.ts`, `site/e2e/catalog.spec.ts`, `site/e2e/artifact.spec.ts` |
| AC-19 | 12 | browser: `site/e2e/catalog.spec.ts` |
| AC-20 | 8 | unit: `site/src/search/search.test.ts` |

Not covered: none. AC-2 can be checked only by hand after publishing. The second half of AC-15 (the commands work
on a machine without access rights) is also manual.

Each test name starts with its AC, for example `test('AC-5: filler words are ignored', …)`.

## Recommendations

Spec improvements. None of them blocks the plan.

- AC-12 says "full text", but the spec does not say what it is for hooks and MCP servers. The plan shows and
  searches their configuration (JSON).
- AC-14 says "the command that runs" for a hook. A hook can also be an HTTP call, a prompt, an agent or an MCP tool
  ([hooks reference](https://code.claude.com/docs/en/hooks)). The plan shows the kind and its address or text.
- AC-14 has three values for "Skill start". A skill can set both fields so that nobody can start it. This is an
  author's mistake, so the build fails with a clear message.
- An agent can have `disallowedTools` and no `tools`. "All tools" would be wrong, so the plan shows
  "All tools except …".
- "Planner notes" name `.github/workflows/check.yml` and an "Add a plugin" part in `AGENTS.md`. The real places are
  `.github/workflows/validate.yml` and `CONTRIBUTING.md`.

Differences between the design prototype and the spec. The spec is right:

- The prototype reads only Latin letters, so a Ukrainian query shows **all** cards. It must show "Nothing found.".
- The prototype has no keywords field. AC-4 and AC-6 need it.
- The prototype shows "Copied" also when the browser blocks the clipboard. Show it only after a real copy.
- The design loads fonts from Google. The site must keep them in its own files.

## Modules

- `scripts/` — reads the marketplace and creates the data.
- `site/` — the site, its local server and its browser tests.
- `.github/` — build, test and publish, separate from the checks of the marketplace.
- Root and `docs/` pages — text changes.

## Why React with a build step

The user chose React. This section shows what it costs, compared with plain HTML and JavaScript without a build.

Advantages:

- The page follows the state. Query, filters, counters and cards stay equal without hand-written DOM updates.
- React shows text as text. Text from a contributor cannot become HTML by accident.
- `react-markdown` creates React elements, not an HTML string, so it needs no separate cleaner.
- TypeScript checks that the build and the site use the same data shape.
- The build gives file names with a hash, small files, and one HTML file for each artifact.

| Disadvantage | How the plan reduces it |
|---|---|
| More packages to update and trust | 6 runtime packages. A lockfile, `npm ci --ignore-scripts`, and one Dependabot PR a month |
| The build can break | The same commands run on each PR. A failed build does not change the published site |
| A developer needs `npm ci` before work | One command starts everything: `npm run dev` |
| More JavaScript for the visitor | Two small pages, no router, no state library. A test keeps the 1 MB limit |
| The published code is hard to read | The source is public in the same repository |
| Local and published sites can differ | `npm run preview` serves the production build under the real base path, with the same 404 rule |

Plain HTML and JavaScript would need no packages for the page. But artifact pages with their own address still need
a build step, and safe Markdown still needs a library. So the real saving is small.

## Stack

Versions checked on 2026-12-22 in the npm registry and the GitHub API. Use these or newer patch versions.

| Part | Version | Why |
|---|---|---|
| Node.js | 24 in CI, `>=24.15` in `site/package.json` | Long-term support. It runs TypeScript tests without a build |
| `vite`, `@vitejs/plugin-react` | 8.4.5, 6.4.0 | Development server and build |
| `react`, `react-dom` | 19.3.1 | Interface |
| `typescript` | 7.1.2 | Type check only (`noEmit`) |
| `react-markdown`, `remark-gfm` | 10.1.0, 4.0.1 | Safe Markdown, with tables |
| `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` | 5.3.2, 5.3.1 | Local fonts, about 48 KB and 40 KB for Latin |
| `yaml` | 2.9.1 | Reads the header (frontmatter) of skills and agents. Build only |
| `@playwright/test`, `@axe-core/playwright` | 1.66.1, 4.14.1 | Browser and accessibility tests |
| `@types/react`, `@types/react-dom`, `@types/node` | 19.3.4, 19.3.0, 24.19.5 | Types |

No test library for units: the repository already uses `node --test`. The root scripts still work with Node.js 22.

## Architecture

### Pages and addresses

The site has three HTML entries. There is no client router: a click on a card is a normal page load.

| Entry | Address after `/dev-digest-ai-marketplace/` | Data it loads |
|---|---|---|
| `site/index.html` | `?q=…&type=skill&type=agent&plugin=…&category=…` | `data/catalog.json`, `data/words.txt` |
| `site/artifact.html` | `plugins/<plugin>/` and `plugins/<plugin>/<type>/<name>/` | `data/` + the same path + `.json` |
| `site/404.html` | every unknown address | none |

`<type>` is `skills`, `commands`, `agents`, `hooks` or `mcp`. The hooks page has no `<name>`.

How a direct link opens on GitHub Pages, which has no server rewrites:

| Option | For | Against |
|---|---|---|
| Address with `#` | Simplest code | Link previews are the same for all pages |
| `404.html` shows everything | No extra files | Each artifact page has the status 404, so previews and search engines see it as missing |
| **One HTML file for each artifact (chosen)** | Status 200, own title and description, unknown addresses are handled by GitHub Pages | A small step after the build |

The step copies the built `artifact.html` and changes only `<title>` and the description. It does not run React on a
server.

### How the index is made and updated

Nobody edits or starts the index by hand. The site also does not read GitHub when a visitor opens it: the index is made
once, during the build, and published together with the site.

1. A PR adds or changes a plugin. The job `build-site` makes the full index from the files of the PR. If a file cannot
   be read, the check is red. Nothing is published.
2. The PR is merged to `main`. The same workflow starts again on a GitHub Actions machine, makes a new index from all
   plugins, and publishes the site to GitHub Pages.
3. The visitor's browser loads the ready files and searches in them.

The index is always made from zero, not updated in parts, so it cannot keep an old or removed artifact. It is not
committed to git.

| In the repository | In the index |
|---|---|
| A plugin in `.claude-plugin/marketplace.json`, with its skills, commands, agents, hooks and MCP servers | yes, each with its own card (AC-1) |
| Other parts of this plugin, for example a theme or a monitor | no card, but listed on the plugin page (AC-14) |
| A planned plugin (no `plugin.json`, not in the catalog) | no |
| Files outside `plugins/`: `docs/`, `scripts/`, `specs/`, the sample in `site/fixtures/` | no |

### Interface texts

- All texts of the interface are in one file: `site/src/shared/strings.ts`. Components have no text of their own. This
  includes labels for screen readers, page titles and texts with a value, for example "12 results".
- The data has codes, not texts: `"start": "user"`, not "Only you can start it".
- Texts of artifacts (names, descriptions, full texts) come from the plugins, so they are not in this file.
- The interface stays English only, as the spec says. A second language would need a change of the spec.

### Data

- `scripts/build-index.mjs` exports `buildIndex(root)`. It returns a map of file name → text and writes nothing.
  A Vite plugin puts these files into the build, or serves them from memory in development.
- **All data checks are strict.** What the script cannot read is an error with the file path. It never leaves
  something out silently, because visitors use the page to decide on trust.
- `data/catalog.json` has the cards. `data/words.txt` has each word of the full texts with the numbers of its
  artifacts. The full text itself is in the file of each artifact.

Why the full text is not in the first load. Measured on 363 real skills, agents and commands (compressed):

| Data | 363 texts | About 500 texts |
|---|---|---|
| All full texts in one file | 969 KB | 1.3 MB, over the 1 MB limit |
| Word list with artifact numbers | 142 KB | 200 KB |

A query with five words took 15 ms on this word list, including one-letter mistakes.

For AC-9, a card that matches only in the full text loads its own artifact file when the card is on the screen, and
then shows "In the text: …". The list and its order do not wait for this.

### Sample or real data

| Command (in `site/`) | Data |
|---|---|
| `npm run dev` | The sample marketplace, `site/fixtures/marketplace/` |
| `npm run dev:real` | This repository |
| `npm run build` | This repository → `site/dist/`. The only folder that is published |
| `npm run build:sample` | The sample → `site/dist-sample/` |
| `npm run preview`, `npm run preview:sample` | Builds, then serves the result at `http://localhost:4173/dev-digest-ai-marketplace/` |

The switch is the Vite mode `sample`. The two build folders are different, so sample data cannot be published by mistake.

## Constraints

- Keep all site files outside `plugins/`. A change there needs a new plugin version (`scripts/check.mjs`).
- `version` stays only in `plugin.json`. The site reads it and never writes it.
- Artifact text is data. Never run it, and never pass it to `dangerouslySetInnerHTML`.
- No request to another host: no external fonts, images, analytics or API.
- Use `Map`, not `{}`, for words and names from files. The word `constructor` breaks a plain object (this happened in
  the measurement).
- The repository is private now. The workflow must stay green on `main` before Pages is on.
- Each package runs in its own git worktree and branch. Packages at the same time then do not share `node_modules`,
  build folders or half-done edits.

## Skills (route-files output)

None. `route-files.mjs` and its skills belong to the DevDigest repository. This repository has no such routing.

## Steps

### 1. Site package and data contract
- AC: enabling (all later steps use the package and the types)
- Files: `site/package.json` (new), `site/package-lock.json` (new), `site/tsconfig.json` (new), `site/src/shared/types.ts` (new), `.gitignore` (edit)
- Do:
  - Create the package with `"private": true`, `"type": "module"`, exact versions from "Stack", and all scripts of
    this plan: the table in "Sample or real data", plus `typecheck`, `test` and `test:e2e`.
  - `test` is `node --test "../scripts/{build-index,pages-workflow}.test.mjs" "{src,vite}/**/*.test.ts"`. A pattern
    without files is not an error if another pattern has files, so later packages need no edit here.
  - `tsconfig.json`: `strict`, `noEmit`, `erasableSyntaxOnly`, `allowImportingTsExtensions`, `allowJs`. Include
    `../scripts/build-index.mjs` and `../scripts/read-plugin.mjs`. Both start with `// @ts-check` and use the types
    of `types.ts`, so TypeScript checks both sides of the contract.
  - `types.ts`: `ArtifactType`, `ArtifactSummary` (`path`, `type`, `name`, `plugin`, `description?`, `keywords`,
    `category?`), `Catalog` (`schema: 1`, `marketplace` name, repository, `artifacts`), `ArtifactDetail` (summary,
    `source` link, `fullText`, `format` `markdown` or `json`, `facts`, `components` of the plugin), and `Facts`
    with one field for each row of AC-14, the new row "Other plugins" too.
  - `.gitignore`: add `site/dist/`, `site/dist-sample/`, `site/test-results/`, `site/playwright-report/`.
- Test: `cd site && npm ci --ignore-scripts && npm run typecheck` — the package installs and the types are valid.

### 2. Sample marketplace
- AC: AC-1 (test data for all browser tests)
- Files: `site/fixtures/marketplace/` (new folder)
- Do: create a small marketplace with the same layout as this repository. All scripts in it are harmless, and no test
  runs them. It needs:

  | Plugin | What it covers |
  |---|---|
  | `complete-tools` | Two skills and one command, agent, hooks file and MCP server (7 artifacts, AC-1). Every fact of AC-14: a hook in a skill, agent tools and model, all three "Skill start" values, scripts, a monitor, a `bin/` program |
  | `simple-skill` | One skill, no category, no description of the skill. "None" for hooks, MCP servers, scripts and other parts |
  | `needs-others` | `dependencies` on `simple-skill`. One skill with the same name as a skill in `complete-tools` |
  | `untrusted-text` | A README with raw HTML, a `javascript:` link, a relative link, an anchor link, an image from another host and a wide table |

- Test: `cd site && npm test` — step 3 uses the folder.

### 3. Read the marketplace
- AC: AC-1, AC-3, AC-13
- Files: `scripts/build-index.mjs` (new), `scripts/read-plugin.mjs` (new), `scripts/build-index.test.mjs` (new)
- Do:
  - `buildIndex(root)`: call `checkFiles(root)` from `scripts/check.mjs` and stop on errors. This also keeps
    known secret formats out of the public data. Before it, read the catalog and each manifest with a helper that adds
    the file path to a JSON error: `checkFiles` stops on broken JSON without a path.
  - `readPlugin(root, entry)` finds the components:
    - default places: `skills/*/SKILL.md`, `commands/**/*.md`, `agents/**/*.md`, `hooks/hooks.json`, `.mcp.json`,
      and one `SKILL.md` in the plugin folder;
    - manifest fields, by the [manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference):
      `skills` adds to the default place, `commands` and `agents` replace it, `hooks` and `mcpServers` merge with it.
      `commands` can be an object with text inside the manifest.
    - An MCP bundle (`.mcpb`, `.dxt`) becomes one MCP server with the file name or address.
    - Components inside the marketplace entry are an error: "put them in plugin.json".
    - A plugin from another repository gives only the plugin card.
  - Names: the frontmatter `name`, or else the folder or file name. A subfolder is part of the name of an agent or a
    command (`review:security`).
  - Description of a plugin: from the catalog entry, or else from `plugin.json`. Keywords: `keywords` of
    `plugin.json` and `tags` of the entry. A component gets the keywords and category of its plugin.
  - Full text: the body without frontmatter, the README for a plugin, the JSON for hooks and MCP servers.
  - Source link: `https://github.com/vkiriushkin/dev-digest-ai-marketplace/blob/main/<file>`, or `tree/main/<folder>`
    for a plugin. A component in a manifest links to the manifest.
  - Address: lower case; every character except letters, digits, `.`, `_` and `-` becomes `-`. Two artifacts with one
    address are an error.
  - `yaml` is installed in `site/`. Load it with `createRequire(new URL('../site/package.json', import.meta.url))`.
  - Command line: `node scripts/build-index.mjs [--root <folder>] [--out <folder>]`. It prints the number of
    artifacts by type. An error prints the file path and ends with exit code 1.
- Test: `cd site && npm test` — AC-1: `complete-tools` gives exactly seven artifacts. A planned plugin that is
  not in the catalog gives none (the test creates it in a temporary folder).
  AC-3: broken `plugin.json`, broken frontmatter, broken `hooks.json` and a missing folder each give an error with the
  path, and exit code 1. AC-13: links of a skill and a plugin. Edge cases: same skill name in two plugins, no
  description, no category, an empty catalog.

### 4. Facts and word list
- AC: AC-4, AC-14
- Files: `scripts/build-index.mjs` (edit), `scripts/read-plugin.mjs` (edit), `scripts/build-index.test.mjs` (edit)
- Do: create the facts for the whole plugin. Each fact is a list, and an empty list means "None":
  - **Hooks**: event, matcher, kind, and the command, address or text. Read hooks of the plugin and of each skill and
    command. A hook in an agent file is not shown, because Claude Code ignores it.
  - **MCP servers**: name, and the command with its arguments, or the address.
  - The data keeps codes and values. The texts for them are in `strings.ts`.
  - **Agent tools**: the `tools` list, a code for "All tools", or the list for "All tools except …".
  - **Agent model**: only agents with `model`.
  - **Skill start**: from `disable-model-invocation` and `user-invocable`. Do the same for commands: they use the same
    fields.
  - **Script files**: files with a script extension (`.sh`, `.js`, `.mjs`, `.cjs`, `.ts`, `.py`, `.rb`, `.pl`, `.ps1`,
    `.bat`, `.cmd`), with the executable bit, or with `#!` at the start.
  - **Other parts**: monitors and language servers with their commands, themes, output styles, workflows, channels,
    files in `bin/`, mods (`modules` in a hooks file), values that the plugin asks the user for (`userConfig`), and
    npm packages from the plugin's `package.json`, which Claude Code also installs. Every manifest field that the
    script does not know is listed by its name.
  - **Other plugins**: all plugins from `dependencies`, also indirect ones, with their paths. An unknown one is an error.
  - `data/words.txt`: one line for each word, sorted, with artifact numbers. A word is `/[\p{L}\p{N}]+/gu` in lower case.
- Test: `cd site && npm test` — AC-14: every row for `complete-tools`, with real values; empty lists for
  `simple-skill`; `needs-others` lists `simple-skill`. AC-4: a word that is only in the full text is in the word list.

### 5. Development server and build
- AC: AC-3, AC-12
- Files: `site/vite.config.ts` (new), `site/vite/plugins.ts` (new), `site/vite/plugins.test.ts` (new), `site/scripts/serve.mjs` (new), `site/README.md` (new)
- Do:
  - Config: `base: '/dev-digest-ai-marketplace/'`, `appType: 'mpa'`, React plugin, and every `site/*.html` file as an
    entry. New entries of packages C and D then need no edit here. Mode `sample` changes the data folder and the build
    folder.
  - Plugin `catalogData`:
    - build: run `buildIndex` and emit the files. An error stops the build.
    - development: create the data before the server starts and keep it in memory. Watch
      `.claude-plugin/marketplace.json` and `plugins/` of the selected marketplace. After a change, create the data
      again and reload the page. On an error, keep the server running and show the message in the browser (Vite overlay).
  - Plugin `artifactPages`:
    - development: serve `artifact.html` for `plugins/…/`, and `404.html` with the status 404 for unknown addresses.
    - build: for each artifact, write a copy of `artifact.html` as `<path>/index.html` with its own title and
      description. Escape both. Then remove `artifact.html`. If there is no `artifact.html` (before package D), do nothing.
  - The titles of `index.html` and `404.html` come from `strings.ts`. The HTML files have only a placeholder.
  - Plugin `contentSecurityPolicy`, build only: add a `<meta>` tag with `default-src 'none'; script-src 'self';
    style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'`.
    This is a second lock: also after a mistake in the code, the page cannot run foreign code or call another host.
  - `serve.mjs`: a small static server that works like GitHub Pages: base path, `index.html` in folders, a redirect to
    the address with `/` at the end, `404.html` with the status 404, gzip, `Cache-Control: max-age=600`. It listens only on
    `localhost` and does not serve files outside its folder. Vite's own preview does not do the 404 part.
  - `site/README.md`: the commands from "Sample or real data", and how to run one browser test.
- Test: `cd site && npm run typecheck && npm test` — AC-12: a page gets its title, and `<`, `"` and `&` in a
  description are escaped. AC-3: `catalogData` passes the error of `buildIndex` on.

### 6. Shared look and the "not found" page
- AC: AC-18 (row 3, and the message of row 4)
- Files: `site/404.html` (new), `site/src/not-found/main.tsx` (new), `site/src/shared/styles.css` (new), `site/src/shared/Shell.tsx` (new), `site/src/shared/load.tsx` (new), `site/src/shared/strings.ts` (new), `site/src/shared/strings.test.ts` (new), `site/public/` (new folder)
- Do:
  - `strings.ts`: all interface texts of the site, also for packages C and D. Take them from the spec and the design.
    The file is complete here, because C and D are made at the same time and must not change one file.
    A text with a value is a function, for example `results(count)`.
  - `strings.test.ts`: read all `.tsx` files in `site/src/` and fail on a text between tags, or in `aria-label`,
    `placeholder`, `title` or `alt`, that is written in the component.
  - `styles.css`: colours, sizes and common classes from the design. Use `prefers-color-scheme` for the dark theme.
    Import both fonts from the packages. Put their licence files and a small icon in `site/public/`.
  - `Shell.tsx`: header, "View on GitHub", page width, and the coloured type label.
  - `load.tsx`: `useJson(url)` with the states loading, ready and failed. It uses `fetch(url, { cache: 'no-cache' })`,
    because GitHub Pages lets browsers keep a file for 10 minutes and AC-2 allows only 10 minutes in total. A wrong
    `schema` number is also a failure. The failure view has "The catalog could not be loaded." and "Try again".
  - `404.html`: "This artifact does not exist or was removed." with "Open the full catalog".
- Test: `cd site && npm run typecheck && npm test` — no component has its own text. For the page, see step 7.

### 7. Browser tests setup
- AC: AC-18 (row 3)
- Files: `site/playwright.config.ts` (new), `site/e2e/not-found.spec.ts` (new)
- Do: Chromium only. Playwright starts `npm run preview:sample` and waits for it. Every test fails on a script error in
  the page.
- Test: `cd site && npx playwright install chromium && npm run test:e2e -- not-found` — AC-18: an unknown address has
  the status 404, the text and a link to the catalog, in light and dark themes.

### 8. Search
- AC: AC-4, AC-5, AC-6, AC-7, AC-20
- Files: `site/src/search/search.ts` (new), `site/src/search/search.test.ts` (new)
- Do: pure functions, no React. Start from the prototype in the design (`project/Main.dc.html`) and correct the
  differences from "Recommendations".
  - `parseQuery(text)` → `{ kind: 'all' }`, `{ kind: 'types', types }` or `{ kind: 'words', words }`:
    - an empty query is `all`;
    - only filler words, with at least one type name → `types` (AC-20);
    - only other filler words → `words` with all of them (AC-5);
    - in other cases → `words` without filler words, each word once;
    - text without any letter or digit, for example `&#`, is `words` with an empty list, and finds nothing.
  - `matches(token, word)`: the token starts with the word. From five letters, also one wrong, missing or extra letter
    at the start of the token (AC-7).
  - `search(catalog, wordList, query)`: number of different words matched, then best field, then name (AC-6). For
    `all`: plugins first, then by name. For `types`: by name.
  - Read the word list once into a `Map`.
- Test: `cd site && npm run typecheck && npm test` — every example from the spec for these five ACs, and: a
  Ukrainian query finds nothing; the query `constructor` works; `mcp server` and `MCP servers` show MCP servers;
  a word in two fields uses the better field; equal results are sorted by name.

### 9. Highlight, filters and address
- AC: AC-9, AC-10, AC-11
- Files: `site/src/search/highlight.ts` (new), `site/src/search/highlight.test.ts` (new), `site/src/search/view.ts` (new), `site/src/search/view.test.ts` (new)
- Do:
  - `highlight.ts`: `parts(text, words)` splits a text into hit and not hit. `snippet(text, words)` returns about 160
    characters around the first match and cuts at word borders. Both use `matches` from step 8.
  - `view.ts`: `applyFilters` (OR inside a group, AND between groups), `countOptions` for the numbers next to the
    filters, `readAddress` and `writeAddress`. The query is cut at 200 characters, also when it comes from the address.
    An unknown filter value stays in the address and finds nothing, as the spec says.
- Test: `cd site && npm run typecheck && npm test` — AC-9: a match at the start, middle and end of a long text.
  AC-10: two types; a type and a plugin; an artifact without a category. AC-11: `readAddress(writeAddress(x))` equals
  `x`, also with `&`, `#`, quotes and Ukrainian letters.

### 10. Catalog page with cards and search
- AC: AC-8, AC-9
- Files: `site/index.html` (new), `site/src/catalog/main.tsx` (new), `site/src/catalog/CatalogPage.tsx` (new), `site/src/catalog/Card.tsx` (new), `site/src/catalog/catalog.css` (new), `site/e2e/catalog.spec.ts` (new)
- Do:
  - Layout and texts from the design, `Main` and `Phone`. The field has `maxlength="200"`.
  - The card shows type, name, plugin name and description. A plugin card shows its own name as the plugin name.
    Without a description: "No description".
  - Highlight in the name and the description. If the best match is a keyword, add the line "Keywords: …". If it is only
    in the full text, add "In the text: …" with a snippet. The design has no keywords line; use the same style.
  - Load the full text for a snippet only when the card is on the screen (`IntersectionObserver`). Keep loaded texts in
    memory. If the load fails, show the card without a snippet.
  - The number of results is in an element with `role="status"`.
- Test: `cd site && npm run typecheck && npm run test:e2e -- catalog` — AC-8: one card of each type with all four
  values. AC-9: a word that is only in the full text is highlighted with the words around it; the same for a keyword.

### 11. Filters and shared address
- AC: AC-10, AC-11
- Files: `site/src/catalog/Filters.tsx` (new), `site/src/catalog/CatalogPage.tsx` (edit), `site/e2e/catalog.spec.ts` (edit)
- Do:
  - Three groups of checkboxes: Type, Plugin, Category. Below 760 px they are behind "Show filters".
  - Change the address with `history.replaceState`, 200 ms after the last change and also when the visitor leaves the
    page. Safari blocks too many changes in a short time.
  - At the start, read the state from the address. The Back button then returns to the same list.
- Test: `cd site && npm run typecheck && npm run test:e2e -- catalog` — AC-10: both examples from the spec. AC-11: a
  query and two filters, then the same address in a new tab gives the same list; the same after a card and Back.

### 12. Nothing to show, and the request link
- AC: AC-18 (rows 1, 2 and 4), AC-19
- Files: `site/src/catalog/Empty.tsx` (new), `site/src/catalog/CatalogPage.tsx` (edit), `site/e2e/catalog.spec.ts` (edit)
- Do:
  - "Nothing found." with "Clear search and filters" and "Request it on GitHub". "No plugins yet." for an empty catalog.
    The failure view comes from `load.tsx`.
  - Request link: `https://github.com/vkiriushkin/dev-digest-ai-marketplace/issues/new?` with
    `new URLSearchParams({ title: 'Request: ' + query })`. Do not use `encodeURIComponent`: it throws an error when the
    200-character limit cuts an emoji in two.
- Test: `cd site && npm run typecheck && npm run test:e2e -- catalog` — AC-18: rows 1, 2 and 4 with their actions (the
  test replaces the data with an empty catalog, or blocks it once and then clicks "Try again"). AC-19: the title for a
  query with `&`, `#` and quotes.

### 13. Safe Markdown
- AC: AC-12 ("Untrusted inputs")
- Files: `site/src/artifact/Markdown.tsx` (new), `site/src/artifact/links.ts` (new), `site/src/artifact/links.test.ts` (new)
- Do:
  - `react-markdown` with `remark-gfm`. Do not add `rehype-raw`.
  - Raw HTML and HTML comments are shown as text, not removed. They can hold instructions for the AI model, and the
    visitor must see them.
  - `safeLink(url)` allows only `http:`, `https:` and `#anchor`. Every other link, a relative one too, becomes plain
    text. Links to other sites get `rel="noopener noreferrer"`.
  - Headings get an `id` with the prefix `text-`, and `#anchor` links use the same prefix. Text from a file then cannot
    take an `id` of the page.
  - An image is never loaded. Show "Image: " and its description.
  - Headings start at level 3, because the page has its own levels 1 and 2. Wide tables and code scroll inside their box
    and can get keyboard focus.
- Test: `cd site && npm run typecheck && npm test` — `javascript:`, `data:`, `mailto:`, `//host`, `JaVaScRiPt:` and
  addresses with control characters are refused; `https:` and `#a` are accepted.

### 14. Artifact page
- AC: AC-12, AC-13, AC-18 (row 4)
- Files: `site/artifact.html` (new), `site/src/artifact/main.tsx` (new), `site/src/artifact/ArtifactPage.tsx` (new), `site/src/artifact/artifact.css` (new), `site/e2e/artifact.spec.ts` (new)
- Do: layout and texts from the design, `Skill` and `Plugin`: "Back to the catalog", type, name, description, source
  link, full text. The page finds its data file from its own address. Hooks and MCP servers show their JSON as code.
- Test: `cd site && npm run typecheck && npm run test:e2e -- artifact` — AC-12: open an address
  directly: status 200 and the full text; two skills with one name have two pages. AC-13: links of a skill and a
  plugin. AC-18: a failed load and "Try again". `untrusted-text`: no script runs, no request goes to another host, and
  the raw HTML is visible as text.

### 15. "What it does on your machine"
- AC: AC-14
- Files: `site/src/artifact/Facts.tsx` (new), `site/src/artifact/ArtifactPage.tsx` (edit), `site/e2e/artifact.spec.ts` (edit)
- Do: a list with all rows of AC-14: Hooks, MCP servers, Agent tools, Agent model, Skill start, Script files, Other
  parts, and the new row Other plugins. An empty row shows "None". Each other plugin links to its page, where its own
  facts are.
- Test: `cd site && npm run typecheck && npm run test:e2e -- artifact` — AC-14: every row with real values for
  `complete-tools`; "None" for `simple-skill`; `needs-others` links to `simple-skill`.

### 16. Install
- AC: AC-15, AC-16, AC-17
- Files: `site/src/artifact/Install.tsx` (new), `site/src/artifact/ArtifactPage.tsx` (edit), `site/e2e/artifact.spec.ts` (edit)
- Do:
  - Two commands in this order: `/plugin marketplace add vkiriushkin/dev-digest-ai-marketplace`, then
    `/plugin install <plugin>@<marketplace name>`.
  - Copy changes its label to "Copied" for two seconds and tells screen readers. If the browser blocks it, the label
    stays "Copy".
  - On a component page: "This installs the whole plugin …, not only this skill." and "Also in this plugin" with the
    other components. On a plugin page: only "In this plugin" with its components.
- Test: `cd site && npm run typecheck && npm run test:e2e -- artifact` — AC-15: names and order. AC-16: the clipboard
  text equals the command, and the label changes; a blocked clipboard does not show "Copied". AC-17: both page kinds.

### 17. Workflow
- AC: AC-2, AC-3
- Files: `.github/workflows/pages.yml` (new), `.github/dependabot.yml` (new), `scripts/pages-workflow.test.mjs` (new)
- Do:
  - Create the workflow:

    ```yaml
    name: site
    on:
      pull_request:
      push:
        branches: [main]
      workflow_dispatch:
    permissions:
      contents: read
    concurrency:
      group: site-${{ github.ref }}
      cancel-in-progress: true
    defaults:
      run:
        working-directory: site
    jobs:
      build-site:
        runs-on: ubuntu-latest
        timeout-minutes: 5
        steps:
          - uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5
            with:
              persist-credentials: false
          - uses: actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5
            with:
              node-version: 24
              cache: npm
              cache-dependency-path: site/package-lock.json
          - run: npm ci --ignore-scripts
          - run: npm run typecheck
          - run: npm run build
          - if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main' && !github.event.repository.private
            uses: actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf # v5.0.1
            with:
              path: site/dist
      test-site:
        runs-on: ubuntu-latest
        timeout-minutes: 8
        steps:
          - uses: actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5
            with:
              persist-credentials: false
          - uses: actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5
            with:
              node-version: 24
              cache: npm
              cache-dependency-path: site/package-lock.json
          - run: npm ci --ignore-scripts
          - run: npm test
          - run: npx playwright install --with-deps --only-shell chromium
          - run: npm run test:e2e
      publish-site:
        needs: [build-site, test-site]
        if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main' && !github.event.repository.private
        runs-on: ubuntu-latest
        timeout-minutes: 10
        permissions:
          pages: write
          id-token: write
        environment:
          name: github-pages
          url: ${{ steps.deploy.outputs.page_url }}
        steps:
          - id: deploy
            uses: actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5.0.1
    ```

  - **The build is its own check.** GitHub shows these lines on a PR, each with its own green or red mark:

    | Check | What it tells |
    |---|---|
    | `validate / validate` | The marketplace and its plugins follow the rules. It exists today and does not change |
    | `site / build-site` | The index and the site can be built from this commit |
    | `site / test-site` | Search and pages work |
    | `site / publish-site` | The site is published. Skipped on a PR |

  - `validate.yml` gets no site steps, and `pages.yml` does not start `check.mjs`. One rule is in both: `buildIndex` uses
    the file rules of `check.mjs` (step 3), so a plugin that breaks them makes both checks red.
  - `checkout` and `setup-node` use the same commits as `validate.yml`.
  - **While the repository is private**, `publish-site` is skipped and the run is green. Build and tests still run. After the
    repository is public, the same file publishes without a change.
  - A pull request never publishes. Do not use `pull_request_target`: it gives more rights to code from a fork.
  - There is no `paths` filter, because a required check that does not start blocks the PR.
  - A newer merge stops the older run, so an old version cannot replace a newer one.
  - `dependabot.yml`: npm in `/site` and GitHub Actions, once a month, one group for each.
- Test: `cd site && npm test` — the test reads `pages.yml`: `publish-site` needs `build-site` and `test-site` (AC-3); only `publish-site` has
  `pages: write` and `id-token: write`; the private check is there; every action has a 40-character commit SHA; only
  `site/dist` is uploaded. `validate.yml` has no site steps. Then look at the PR: `build-site` and
  `test-site` are separate green checks, and `publish-site` is skipped.

### 18. Whole path, accessibility and small screens
- AC: AC-12, and "Non-functional requirements" (accessibility, screens)
- Files: `site/e2e/journey.spec.ts` (new), `site/e2e/accessibility.spec.ts` (new)
- Do: add the tests. Correct what they find in a separate commit of the same PR.
  - The whole path: search, open a card, open the same address in a new tab. It is here because packages C and D are
    made at the same time, and neither can test it alone.
  - axe with the WCAG 2.1 A and AA rules on the catalog, a plugin page, a skill page, an MCP page, "Nothing found." and
    the 404 page, each in light and dark.
  - Keyboard only: search, select a filter, open a card, copy a command. Focus is always visible.
  - The number of results changes inside `role="status"`.
  - At 360 px there is no horizontal scroll of the page.
- Test: `cd site && npm run test:e2e -- journey accessibility` — AC-12: the card and the direct address show the same
  full text. All pages and both themes have no axe errors.

### 19. Limits and privacy
- AC: enabling ("Non-functional requirements": performance, limits, privacy)
- Files: `site/e2e/limits.spec.ts` (new), `site/e2e/large-marketplace.ts` (new)
- Do: `large-marketplace.ts` creates a temporary marketplace with 500 artifacts. Each text has about 8,300 characters
  (the measured average), from a list of 10,000 words. The test serves its data in place of the sample data.
- Test: `cd site && npm run test:e2e -- limits` — the first load is at most 1 MB compressed, fonts and code included;
  the results change within 100 ms after the last key; a query is cut at 200 characters; the site sets no cookies; no
  page makes a request to another host.

### 20. Documentation
- AC: enabling (the pages must agree with the new site)
- Files: `docs/SITE-SPEC.md` (edit), `docs/SECURITY.md` (edit), `AGENTS.md` (edit), `CONTRIBUTING.md` (edit)
- Do:
  - `docs/SITE-SPEC.md`: remove "not built yet" and the text about PR 1. Add `scripts/read-plugin.mjs`, the
    links to this plan and to `site/README.md`.
  - `docs/SECURITY.md`, "Repository settings": add the required checks `build-site` and `test-site`.
  - `AGENTS.md`: add the site commands. In "Read when", send work on the site to `site/README.md`.
  - `CONTRIBUTING.md`: Node.js 24 for work on the site; the optional `category` and `tags` in the catalog entry; "see
    your plugin in the catalog: `npm run dev:real`"; the page of a plugin shows its hooks, scripts and dependencies.
  - `CODEOWNERS` needs no change: `*` already covers the new folders.
- Test: `node scripts/check.mjs --base origin/main` — all checks pass. Open each changed link by hand.

### 21. Public README and licence
- AC: AC-15 (visitors can install without access rights)
- Files: `README.md` (edit), `LICENSE` (new)
- Do: `README.md`: remove "private", the read access and the `gh auth` commands. Add the address of the catalog and the
  licence. `LICENSE`: the text of the licence that the owner chose. Merge this PR right before the visibility change.
- Test: `node scripts/check.mjs --base origin/main` — all checks pass. "Manual checks", 2, proves the install text.

## Execution mode
Recommended: single — almost all packages change `site/`. The user chose parallel. It is safe here because no file is
in two packages, and each package has its own worktree, branch and PR.

| Package | Depends-on | Steps | Files | Test command |
|---|---|---|---|---|
| 0 | — | 1–4 | `site/package.json`, `site/package-lock.json`, `site/tsconfig.json`, `site/src/shared/types.ts`, `.gitignore`, `site/fixtures/marketplace/`, `scripts/build-index.mjs`, `scripts/read-plugin.mjs`, `scripts/build-index.test.mjs` | `cd site && npm run typecheck && npm test` |
| A | 0 | 5–7 | `site/vite.config.ts`, `site/vite/plugins.ts`, `site/vite/plugins.test.ts`, `site/scripts/serve.mjs`, `site/README.md`, `site/404.html`, `site/src/not-found/main.tsx`, `site/src/shared/styles.css`, `site/src/shared/Shell.tsx`, `site/src/shared/load.tsx`, `site/src/shared/strings.ts`, `site/src/shared/strings.test.ts`, `site/public/`, `site/playwright.config.ts`, `site/e2e/not-found.spec.ts` | `cd site && npm run typecheck && npm test && npm run test:e2e` |
| B | 0 | 8, 9 | `site/src/search/search.ts`, `site/src/search/search.test.ts`, `site/src/search/highlight.ts`, `site/src/search/highlight.test.ts`, `site/src/search/view.ts`, `site/src/search/view.test.ts` | `cd site && npm run typecheck && npm test` |
| C | A, B | 10–12 | `site/index.html`, `site/src/catalog/main.tsx`, `site/src/catalog/CatalogPage.tsx`, `site/src/catalog/Card.tsx`, `site/src/catalog/Filters.tsx`, `site/src/catalog/Empty.tsx`, `site/src/catalog/catalog.css`, `site/e2e/catalog.spec.ts` | `cd site && npm run typecheck && npm test && npm run test:e2e -- catalog` |
| D | A | 13–16 | `site/artifact.html`, `site/src/artifact/main.tsx`, `site/src/artifact/ArtifactPage.tsx`, `site/src/artifact/Markdown.tsx`, `site/src/artifact/links.ts`, `site/src/artifact/links.test.ts`, `site/src/artifact/Facts.tsx`, `site/src/artifact/Install.tsx`, `site/src/artifact/artifact.css`, `site/e2e/artifact.spec.ts` | `cd site && npm run typecheck && npm test && npm run test:e2e -- artifact` |
| E | A | 17 | `.github/workflows/pages.yml`, `.github/dependabot.yml`, `scripts/pages-workflow.test.mjs` | `cd site && npm test` |
| F | C, D, E | 18–20 | `site/e2e/journey.spec.ts`, `site/e2e/accessibility.spec.ts`, `site/e2e/limits.spec.ts`, `site/e2e/large-marketplace.ts`, `docs/SITE-SPEC.md`, `docs/SECURITY.md`, `AGENTS.md`, `CONTRIBUTING.md` | `cd site && npm run test:e2e` |
| G | F | 21 | `README.md`, `LICENSE` | `node scripts/check.mjs --base origin/main` |

Order: 0 → A and B → C, D and E → F → G. Package A has 15 files, more than the usual 10. They are small, and the server
cannot be tried without a page.

A fix that F finds can touch files of C or D. This is safe, because both are finished then.

What each PR gives to try:

| PR | Try it |
|---|---|
| 0 | `node scripts/build-index.mjs` prints "0 artifacts". With `--root site/fixtures/marketplace` it prints the sample |
| A | `npm run dev`, then open any unknown address: the "not found" page in both themes. Change a sample plugin: the page reloads |
| B | `npm test`: each search rule of the spec is a named test |
| C | `npm run dev`: search and filter the sample. `npm run dev:real`: "No plugins yet." |
| D | `npm run preview:sample`: open an artifact address directly |
| E | The PR shows `build-site` and `test-site` next to `validate`. `publish-site` is skipped |
| F | The PR shows the accessibility and limit tests |
| G | The new README on the branch |

Integration step, after each group of parallel packages, on updated `main`:
`cd site && npm ci --ignore-scripts && npm run typecheck && npm test && npm run test:e2e && npm run build`, then
`node scripts/check.mjs`.

## Test plan

| Package | Command | Why |
|---|---|---|
| 0, B, E | `cd site && npm test` | Data, search rules, workflow rules |
| A, C, D, F | `cd site && npm run test:e2e` | Behaviour in a real browser, on the production build |
| all | `cd site && npm run typecheck` | The build and the site agree on the data |
| all | `node --test scripts/check.test.mjs` and `node scripts/check.mjs --base origin/main` | The checks of the repository still pass |

### Manual checks after publishing

1. **AC-2**: merge a changed description. Find the new text on the site within 10 minutes.
2. **AC-15**: on a machine without GitHub access rights, run both commands from the site in Claude Code. This needs the
   first released plugin.
3. Open an artifact link in a private window. Then open an unknown address.
4. Use a screen reader (VoiceOver) for one search and one copy. Try 200% zoom. Automatic tests do not find everything.
5. Open the site in Safari and Firefox. The automatic tests use only Chromium.

## Steps of the owner

Only the owner can do these. Do them in this order, after package F.

1. **Look for secrets** in all files and in the full history. Tool: [gitleaks](https://github.com/gitleaks/gitleaks).

   ```bash
   gitleaks git --redact --verbose --log-opts="--all" .
   ```

   If it finds a real secret, revoke it first. Then clean the history before the repository becomes public.
2. **Check what else becomes public**: old branches, PR texts, comments, workflow logs, and the author email addresses
   in the commits. On 2026-12-22 there are two addresses, and one is a work address. See them with:

   ```bash
   git log --all --format='%an %ae' | sort -u
   ```

   To hide them, the history must be rewritten before step 5. After that it is too late.
3. **Choose a licence.** The spec has this question open. MIT is short and lets people reuse the plugins. Check that
   you may publish each text under it.
4. Merge package G.
5. **Make the repository public**: Settings → General → Danger Zone → Change visibility.
6. **Turn on Pages**: Settings → Pages → Build and deployment → Source: **GitHub Actions**. Do it right after step 5.
   A merge between the two steps gives a red `publish-site`.
7. Start the workflow: Actions → `site` → Run workflow, branch `main`.
8. Settings → Environments → `github-pages`: only `main` may deploy.
9. Create the ruleset from `docs/SECURITY.md`, with the checks `validate`, `build-site` and `test-site`.
10. Do the "Manual checks".

## Out of scope

- A change of the spec. The new AC-14 row has its own PR.
- The first plugins and their releases.
- Everything in "Non-goals" of the spec: other languages, collections, RSS, ratings, AI search.
- A custom domain.

## Risks

- **The first load grows over 1 MB.** Estimate for 500 artifacts: words 200 KB, fonts 90 KB, plus code and cards.
  The test in step 19 stops a PR that breaks the limit.
- **GitHub Pages keeps files for 10 minutes** (`Cache-Control: max-age=600`, checked). The data request asks the server
  each time, but the GitHub network can also keep a copy. Only manual check 1 can prove AC-2. If it fails, put the
  commit number into the data addresses.
- **An open page after a new publish.** Its old script files can be gone, so a page from the browser cache can stay
  empty for up to 10 minutes. A reload helps. Accepted for now.
- **The plugin format changes.** Claude Code adds fields often. Unknown manifest fields are shown by name under "Other
  parts", so a visitor still sees them. A new kind of file outside the manifest can be missed: check the manifest
  reference when `CLAUDE_CODE_VERSION` in `validate.yml` changes.
- **A strict build stops all updates.** One plugin that the script cannot read blocks the publish for everyone. The same
  build runs on the PR, so the author sees it before the merge.
- **Parallel packages.** C and D use the shared files of A. If they need a change there, stop, change it in its own small
  PR, and update both branches.
- **The spec row is late.** Steps 1, 4 and 15 use it. Merge the spec PR before package 0.

## Open decisions

- Language of the site code: TypeScript or JavaScript (recommended: TypeScript, because it checks the data shape
  between the build and the site). → answer: TypeScript
- Address format of artifact pages: one HTML file for each artifact, an address with `#`, or only `404.html`
  (recommended: one HTML file for each artifact). → answer: one HTML file for each artifact
- Dependencies: `claude plugin install` also installs and enables the plugins from `dependencies`
  ([docs](https://code.claude.com/docs/en/plugins/install#plugins-with-dependencies)), but AC-14 covers only the plugin
  itself. Proposed new row for the AC-14 table: "Other plugins | each plugin that the install also adds, because of
  `dependencies`, with a link to its page". Options: add the row, do it later, or forbid `dependencies` (recommended:
  add the row, in a separate spec PR before package 0). → answer: add the row
- Execution mode: single or parallel (recommended: single, because almost all packages change `site/`).
  → answer: parallel
