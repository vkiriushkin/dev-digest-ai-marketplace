# Catalog site

The public catalog of the marketplace. It uses Vite, React and TypeScript. The build creates the data from the files
of the marketplace, and GitHub Pages serves the result.

- What it must do: [SPEC-01](../specs/SPEC-01-plugin-catalog.md)
- How it is built, and why: [PLAN-01](../plans/PLAN-01-plugin-catalog.md)

## Start

You need Node.js 24.15 or later. Run all commands in `site/`.

```bash
npm ci --ignore-scripts
```

```bash
npm run dev
```

The server shows its address. It uses the sample marketplace in `fixtures/marketplace/`. After a change in the
marketplace, the page reloads. If a file is broken, the server keeps running and the page shows the error.

## Commands

| Command | Data |
|---|---|
| `npm run dev` | The sample marketplace |
| `npm run dev:real` | This repository |
| `npm run build` | This repository → `dist/`. The only folder that is published |
| `npm run build:sample` | The sample → `dist-sample/` |
| `npm run preview`, `npm run preview:sample` | Builds, then serves the result at `http://localhost:4173/dev-digest-ai-marketplace/` |

The preview works like GitHub Pages: an unknown address shows the "not found" page with the status 404.
To use another port, set `PORT`: `PORT=4200 npm run preview:sample`.

## Checks

```bash
npm run typecheck
```

```bash
npm test
```

The browser tests need Chromium. Install it once:

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

The browser tests build the sample and start the preview server. The port 4173 must be free, or set `PORT`.

Run one file, or one test by a part of its name:

```bash
npm run test:e2e -- not-found
```

```bash
npm run test:e2e -- -g "AC-18"
```

In a browser test, import `test` and `expect` from `../playwright.config.ts`. This `test` fails on a script error in the
page and on a request that the content security policy blocks.

## Rules

- **Texts.** All interface texts are in `src/shared/strings.ts`. A test fails when a component has its own text.
- **Text from plugins is not trusted.** Show it as text. Never use `dangerouslySetInnerHTML`.
- **No other hosts.** Fonts, icons and data are files of the site. The build adds a content security policy that blocks
  everything else. It also blocks `<style>` elements and `style="…"` in HTML. The React `style` property works.
- **Pages.** Each `*.html` file in this folder is a page. Copy `404.html` for a new one and change only its script.
  Leave `<title>` empty: the text comes from `strings.ts`.
- **Artifact pages.** The build copies `artifact.html` for each artifact. The published site has no `artifact.html`.
- **Shared parts.** `Shell.tsx` has the page frame, the type label and the "nothing to show" box. `load.tsx` loads data.
  `styles.css` has the colours and the common classes. Styles for one page go into the CSS file of this page.
