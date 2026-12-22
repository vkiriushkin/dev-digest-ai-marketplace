# Spec: Plugin catalog on GitHub Pages
Spec ID: SPEC-01
Status: approved
Supersedes: none

## Problem and user

The marketplace holds plugins, and each plugin holds skills, agents and other
parts. To find a useful part, a person must open folders on GitHub and read
files one by one. A person who thinks "I need a skill for database design"
has no place to type that.

This feature is a public website, the **catalog**. A person searches all
plugins and their parts, checks what a plugin does on their machine, and
copies the install command.

Who:

- **Visitor**: a developer who uses Claude Code and looks for a ready-made
  skill, agent or plugin.
- **Maintainer**: a person who adds plugins to this repository.

Why now: the marketplace structure is being created. It is cheaper to agree on
the catalog's needs before the first plugins arrive.

The site runs on GitHub Pages, which serves only static files. There is no
backend, so search runs in the visitor's browser.

| Term | Meaning |
|---|---|
| Component | One part of a plugin: a skill, a command, an agent, its hooks, or an MCP server. |
| Artifact | A plugin or a component. Each artifact has one card in the catalog. |
| Hook | A command that Claude Code runs by itself on an event, for example before a tool call. |
| MCP server | A program that gives Claude Code more tools (Model Context Protocol). |
| Search word | A word of the query that is left after filler words are removed (AC-5). |

## Goals / Non-goals

- Goal: find any artifact of the marketplace by keywords, and show the matches as cards (request).
- Goal: show the full text of an artifact and what it does on the user's machine, before the install (accepted proposal).
- Goal: give a ready install command (accepted proposal).
- Goal: let a visitor ask for a missing artifact through a GitHub issue (accepted proposal).
- Goal: the repository becomes public, so that every visitor can open the catalog and install plugins (user answer).
- Non-goal: search in Ukrainian or another language. Search works on English text only (user answer).
- Non-goal: an interface in a language other than English (user answer).
- Non-goal, planned for a later spec: collections for a task, a builder for a set of plugins, links between artifacts, a "What's new" page with RSS, and a documented public data file (accepted proposal, second stage).
- Non-goal: ratings, reviews and install counts. They need a backend (accepted proposal).
- Non-goal: an AI chat or AI search. A static site cannot keep an API key secret (accepted proposal).

## User stories

- US-1: As a visitor, I want to describe what I need in a few words, so that I find matching artifacts without reading the repository. → AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-20
- US-2: As a visitor, I want to narrow and share a list of results, so that my team sees the same list. → AC-10, AC-11
- US-3: As a visitor, I want to read an artifact and see what it does on my machine, so that I can decide if I trust it. → AC-12, AC-13, AC-14
- US-4: As a visitor, I want a ready install command, so that I can start to use a plugin quickly. → AC-15, AC-16, AC-17
- US-5: As a visitor who found nothing, I want to ask for the missing artifact, so that maintainers know what is needed. → AC-18, AC-19
- US-6: As a maintainer, I want the catalog to follow the repository, so that I do not edit a second list by hand. → AC-1, AC-2, AC-3

## Acceptance criteria (EARS)

### Content (US-6)

- AC-1: The catalog SHALL hold exactly one artifact for each row of the table below.

  | In the repository | Artifact type |
  |---|---|
  | A plugin listed in the marketplace | Plugin |
  | A skill of a listed plugin | Skill |
  | A command of a listed plugin | Command |
  | An agent of a listed plugin | Agent |
  | All hooks of a listed plugin, together | Hooks |
  | An MCP server of a listed plugin | MCP server |

  _Verify: unit test: a sample marketplace with one plugin that has two skills and one of each other component gives seven artifacts. A plugin folder that is not listed gives none._

- AC-2: WHEN a commit reaches the `main` branch, the published catalog SHALL show the content of that commit within 10 minutes.
  _Verify: manual check after release: merge a changed description, then find the new text on the site._

- AC-3: IF the repository content cannot be turned into a catalog, THEN the system SHALL keep the last published catalog online.
  _Verify: workflow check: a plugin with a broken manifest makes the build fail, and no publish step runs._

### Search (US-1)

- AC-4: WHEN the visitor enters a query, the catalog SHALL show a card for each artifact that has at least one search word in a field of the table below.

  | Field | Example |
  |---|---|
  | Name | `postgresql-table-design` |
  | Keywords, when the plugin has them | `database`, `schema` |
  | Description | "Use this skill when designing…" |
  | Full text | the body of the skill, command or agent, or the plugin README |

  Upper and lower case are equal. A match at the start of a word counts, so `test` finds `testing`.
  _Verify: unit test: one artifact for each field, found by a word that only this field has; a query with two words finds an artifact that has only one of them._

- AC-5: The catalog SHALL ignore filler words in a query, unless the query has only filler words. Filler words are common English words ("I", "need", "a", "for", "that") and the artifact type names ("skill", "agent", "plugin").
  _Verify: unit test: "I need a skill for postgres" gives the same result as "postgres"; the query "for that" is searched as it is._

- AC-20: WHEN a query has only filler words and at least one of them is an artifact type name, the catalog SHALL show all artifacts of the named types, in place of a text search. Singular and plural names are equal.
  _Verify: unit test: "agent", "agents" and "I need an agent" each show all agents and nothing else; "skill agent" shows all skills and all agents._

- AC-6: The catalog SHALL order search results by the rules below, from first to last.

  1. More different search words matched.
  2. The best field with a match: name, then keywords, then description, then full text.
  3. Name, from A to Z.

  _Verify: unit test: a fixed set of artifacts with a known order for each rule._

- AC-7: WHEN a search word has five or more letters, the catalog SHALL also match words that differ from it by one wrong, missing or extra letter.
  _Verify: unit test: "postgrs" and "secutity" find the artifacts for "postgres" and "security"; the four-letter "tets" does not find "test"._

- AC-8: The catalog SHALL show on each card the artifact type, name, plugin name and description.
  _Verify: UI test: one card for each artifact type, with all four values._

- AC-9: WHEN a query matches an artifact, its card SHALL highlight a matched word in a short piece of the text where it was found.
  _Verify: UI test: a word that is only in the full text is highlighted on the card, with the words around it._

### Filters and links (US-2)

- AC-10: WHEN the visitor selects filters, the catalog SHALL show only the artifacts that match them. The filter groups are type, plugin and category. An artifact must match one selected value in each used group.
  _Verify: UI test: two types selected show both types; a type and a plugin selected show only this type in this plugin._

- AC-11: WHEN the visitor opens a copied catalog address, the catalog SHALL show the same query, filters and results as at the time of the copy.
  _Verify: UI test: set a query and two filters, open the address in a new tab, compare the lists._

### Artifact page (US-3)

- AC-12: WHEN the visitor opens a card, the catalog SHALL show a page for this artifact, with its own address and its full text.
  _Verify: UI test: open a card, then open its address directly: both show the same full text._

- AC-13: The artifact page SHALL link to the source of the artifact on GitHub.
  _Verify: UI test: the link of a skill goes to its file; the link of a plugin goes to its folder._

- AC-14: The artifact page SHALL show a section "What it does on your machine" with the facts from the table below. The facts cover the whole plugin, because the whole plugin is installed.

  | Fact | Shown |
  |---|---|
  | Hooks | each event, and the command that runs, also for hooks inside a skill |
  | MCP servers | each server, and the command or address it uses |
  | Agent tools | the allowed tools of each agent, or "All tools" when there is no limit |
  | Agent model | the model of each agent, when it is set |
  | Skill start | "Only you can start it", "Only Claude can start it" or "You or Claude can start it" |
  | Script files | the path of each script in the plugin |
  | Other parts | each part that has no card of its own (AC-1), for example a background monitor or a program added to the command path |
  | Other plugins | each plugin that the install also adds, because this plugin depends on it, with a link to its page |

  A fact with no data shows "None".
  _Verify: UI test: a plugin with every fact shows them all; a plugin with one simple skill shows "None" for hooks, MCP servers, scripts, other parts and other plugins; a plugin that depends on another one shows a link to it._

### Install (US-4)

- AC-15: The artifact page SHALL show the command that adds this marketplace and the command that installs the plugin, in this order.
  _Verify: UI test: both commands are shown with the right marketplace and plugin names. Manual check: they work in Claude Code on a machine without access rights to the repository._

- AC-16: WHEN the visitor clicks Copy next to a command, the catalog SHALL copy exactly this command and show "Copied".
  _Verify: UI test: compare the clipboard text with the shown command; the label changes._

- AC-17: WHERE the artifact is a component, its page SHALL say that the install adds the whole plugin, and list the other components of this plugin.
  _Verify: UI test: the page of a skill names the plugin and lists its other components; the plugin page does not show this text._

### Nothing to show (US-5)

- AC-18: IF there is nothing to show, THEN the catalog SHALL show the text from the table below.

  | Case | Text and action |
  |---|---|
  | No artifact matches the query and filters | "Nothing found." with "Clear search and filters" and "Request it on GitHub" |
  | The marketplace has no plugins | "No plugins yet." |
  | The address points to an unknown artifact | "This artifact does not exist or was removed." with a link to the full catalog |
  | The catalog data does not load | "The catalog could not be loaded." with "Try again" |

  _Verify: UI test: one test for each row, with its action._

- AC-19: WHEN the visitor clicks "Request it on GitHub", the catalog SHALL open a new-issue page of this repository with the query already in the title. The visitor sends the issue on GitHub; the catalog sends nothing.
  _Verify: UI test: the link holds the encoded query, also for a query with `&`, `#` and quotes._

## Edge cases

- Empty query → all artifacts are shown, plugins first, then by name → AC-10 with no filter selected.
- Query with only a type name ("agent") → all artifacts of this type, by name → AC-20.
- Query with only other filler words ("for that") → searched as it is → AC-5.
- Ukrainian query → no match, and the visitor can request the artifact → AC-18, AC-19.
- Very long query → the search field accepts no more than 200 characters → "Non-functional requirements", Limits.
- Two plugins have a skill with the same name → two cards with different plugin names and addresses → AC-8, AC-12.
- A plugin has a part of another type, for example a theme or an output style → no card; it is listed on the plugin page → AC-14.
- An artifact has no description → the card shows "No description" → AC-8.
- A plugin has no category → it is shown when no category is selected → AC-10.
- An address has a filter value that no longer exists → accepted: no handling (the visitor sees "Nothing found." and can clear the filters, AC-18).
- An artifact was renamed or removed → AC-18.
- The browser blocks the clipboard → accepted: no handling (the command is visible text that can be selected).
- JavaScript is off → accepted: no handling (search cannot run without it).
- A plugin in the marketplace has its files in another repository → only the plugin card is shown, without components → accepted: no handling (the marketplace keeps its plugins in this repository).

## Non-functional requirements

- Performance:
  - Results change within 100 ms after the visitor stops typing, for 500 artifacts on a mid-range laptop.
  - The first page load transfers at most 1 MB (compressed) for 500 artifacts.
- Limits: a query has at most 200 characters.
- Cost: only free GitHub features. No paid or external service.
- Privacy: no cookies, no analytics and no requests to other hosts. Queries stay in the browser and in the page address.
- Security:
  - Artifact text cannot run code on the site (see "Untrusted inputs").
  - Before the repository becomes public, all files and the full git history are checked for secrets.
- Accessibility: WCAG 2.1 level AA (Web Content Accessibility Guidelines). Search, filters, cards and Copy work with the keyboard only. The number of results is announced to screen readers.
- Screens: usable from 360 px width. Light and dark themes follow the system setting.
- Observability: a failed build is visible as a failed GitHub Actions run. The site logs nothing.

## Inputs and provenance

- Marketplace list, plugin manifests, skills, commands, agents, hooks, MCP settings and READMEs: files of this repository at one commit of `main`. They are reviewed in pull requests.
- Design: [Plugin catalog](https://claude.ai/artifact/X1U9WXCnZLnZxmtwNC44Yy), accepted by the owner on 2026-12-22. It is private: ask the owner for access. It shows the look, the layout and the texts. Its plugins are examples. When the design and this spec differ, the spec is right.
- Query, filters and page address: from the visitor, not trusted.
- Flow:
  1. A commit on `main` starts a build in GitHub Actions.
  2. The build reads the repository and creates the site and its data. If it fails, nothing is published (AC-3).
  3. The browser loads the site and its data from GitHub Pages. If the data fails, the visitor can try again (AC-18).
  4. "Request it on GitHub" opens a GitHub page. The catalog does not use the GitHub API.
- Data of one artifact (build → site): type, name, plugin name, description, full text, source link (all required); keywords and category (optional); the facts of AC-14 (required for a plugin).

## Untrusted inputs

- **Artifact text** can come from a contributor's pull request, and it often holds instructions for an AI model. The catalog only shows it. It is never run and never sent to a model.
- Formatted text is shown without raw HTML. Links work only with `http`, `https` and addresses inside the page. Images from other hosts are not loaded.
- **Query and address values** are shown as plain text and are encoded in links (AC-19).

## Open questions

- [NEEDS CLARIFICATION: Which licence does the repository get when it becomes public? Without one, other people have no clear right to reuse the plugins.]

## Planner notes (not requirements)

- **State on 2026-12-22.** The marketplace structure is not committed yet. `.claude-plugin/marketplace.json` has an empty `plugins` list, so tests need their own sample marketplace.
- **Going public.** `README.md` says that the marketplace is private and that users need read access and git credentials. Change this text together with the visibility. Changing the visibility and turning on GitHub Pages are manual steps of the owner.
- **Address prefix.** A project site is served under `/dev-digest-ai-marketplace/`, not under `/`.
- **Metadata.** `claude plugin validate --strict` (2.1.352) accepts `category` and `tags` in a marketplace entry and `keywords` in `plugin.json`. No new metadata format is needed. A component uses the keywords and category of its plugin.
- **Version rule.** `scripts/check.mjs` asks for a higher plugin version after any change in `plugins/<plugin>/`. Keep generated files and the site code outside `plugins/`.
- **Workflow.** `.github/workflows/check.yml` pins actions by commit SHA and uses `contents: read`. Follow the same style. Give the Pages permissions only to the publish job.
- **Component locations.** `AGENTS.md` ("Add a plugin") lists the default locations. A manifest can also define components inline or
  through other paths. See https://code.claude.com/docs/en/plugins/manifest-reference.
- **Skill start (AC-14).** It comes from the skill fields `disable-model-invocation` (default `false`) and `user-invocable` (default `true`): https://code.claude.com/docs/en/skills.
- **Install commands (AC-15).** `/plugin marketplace add <owner>/<repo>` and `/plugin install <plugin>@<marketplace>`. The docs describe no way to install one component.
- **GitHub limits.** Pages on GitHub Free needs a public repository. A site has at most 1 GB, with a soft limit of 100 GB of traffic a month. A new-issue address accepts `title`, `body` and `labels`.
