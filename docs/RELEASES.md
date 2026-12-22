# Releases

Each plugin has its own version and its own releases. A merge to `main` is a release: users get what is in `main`.

## Version numbers (SemVer)

The version is `MAJOR.MINOR.PATCH` in `plugin.json`. Increase it in every PR that changes the plugin.
If you do not, users stay on the old copy. CI checks this.

| Increase | When | Example |
|---|---|---|
| MAJOR | A user must change something | A skill is renamed or removed. A new required setting |
| MINOR | Something new, and the old use still works | A new skill or agent |
| PATCH | A fix, and nothing new | A better description, a fixed script |

A change in the instructions of a skill can change its behaviour. If the result for the user is different in kind,
use MINOR or MAJOR, not PATCH.

## Changelog

Each plugin has a `CHANGELOG.md` for people. The newest version is first. CI checks that the version in `plugin.json`
has a section:

```markdown
## 1.1.0 (2027-01-15)

- Added: …
- Changed: …
- Fixed: …
```

## Release a version

1. Merge the PR.
2. Update your local `main`.
3. Look at the tag that the command will create:

   ```bash
   claude plugin tag plugins/<plugin> --dry-run
   ```

4. Create the tag and push it:

   ```bash
   claude plugin tag plugins/<plugin> --push
   ```

The tag looks like `research-tools--v1.2.0`. Plugins that depend on this plugin find its versions by these tags.
Do not move or reuse a tag.

Release a plugin after the plugins that it needs. For the first release: `engineering-paved-path`, `research-tools`,
`architecture-review`, `sdd-engineering`.

## How users get an update

Auto-update is off by default for this marketplace. The steps for users are in the root [README.md](../README.md), "Update".

## Release channels

| Channel | Branch | How to add it |
|---|---|---|
| Stable | `main` | `claude plugin marketplace add vkiriushkin/dev-digest-ai-marketplace` |
| Preview (not created yet) | `next` | `claude plugin marketplace add vkiriushkin/dev-digest-ai-marketplace#next` |

- A user can have only one of them at a time, because both catalogs have the same `name`.
- A plugin needs different versions in the two branches. If not, users stay on the cached copy.

Create `next` only when a change needs a test by other people before it goes to `main`.

## Rollback

Do not lower the version. Release the old content with a new, higher number:

1. Revert the bad commit in a new branch: `git revert <sha>`. For a merge commit, use `git revert -m 1 <sha>`.
2. The revert also returns the old version number. Set a version higher than the bad one:
   if `1.3.0` is bad, use `1.3.1`.
3. Open a PR, merge it, and create the tag.
4. Tell the users to update.

If the release is unsafe, follow [SECURITY.md](SECURITY.md), "After an unsafe release".

## Rename or remove a plugin

Add a line to `renames` in `marketplace.json`. Claude Code then moves users to the new name, or removes the plugin
from their settings:

```json
"renames": {
  "old-name": "new-name",
  "removed-plugin": null
}
```

Never delete old lines from `renames`.
