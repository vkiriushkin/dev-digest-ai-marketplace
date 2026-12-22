# Site spec

The marketplace has a public catalog site. A visitor searches the plugins and their parts, reads what each one does,
and copies the install commands. This page only points to the sources, so that each fact has one place.

| You want to know | Read |
|---|---|
| What the site must do | [SPEC-01](../specs/SPEC-01-plugin-catalog.md) |
| How it is built, and why | [PLAN-01](../plans/PLAN-01-plugin-catalog.md) |
| How to start, test and change it | [site/README.md](../site/README.md) |
| How your plugin appears on it | [CONTRIBUTING.md](../CONTRIBUTING.md), "Your plugin on the catalog site" |

## Where the files are

| Path | What it does |
|---|---|
| `scripts/build-index.mjs` | Reads the catalog and the plugins, and creates the data of the site |
| `scripts/read-plugin.mjs` | Reads one plugin: its components, and what it does on the user's machine |
| `site/` | The site itself, with its tests |
| `.github/workflows/pages.yml` | Builds and tests the site on each pull request. Publishes it after a merge to `main` |

The site is published to GitHub Pages only when the repository is public. While it is private, the job `publish-site`
is skipped, and the other jobs still run.
