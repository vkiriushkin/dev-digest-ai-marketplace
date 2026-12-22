# Site spec

The marketplace gets a public catalog site on GitHub Pages. The approved spec is
`specs/SPEC-01-plugin-catalog.md`. This page only points to it, so that there is one source.

The spec comes to `main` with
[vkiriushkin/dev-digest-ai-marketplace#1](https://github.com/vkiriushkin/dev-digest-ai-marketplace/pull/1).

The site is not built yet. Its files will be here:

| Path | What it will be |
|---|---|
| `scripts/build-index.mjs` | Reads the catalog and the plugins, and creates the search data |
| `site/` | The site itself |
| `.github/workflows/pages.yml` | Builds and publishes the site after a merge to `main` |
