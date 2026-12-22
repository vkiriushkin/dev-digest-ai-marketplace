# Security

A plugin runs with all the permissions of its user. Review each hook, script and MCP server as code that will run
on your own machine.

## Forbidden

- **Secrets**: passwords, tokens, API keys, private keys, `.env` files. This includes examples and tests.
  If a plugin needs a secret, its README says which environment variable the user must set.
- **Absolute paths**: `/Users/...`, `/home/...`, `C:\Users\...`. They show private data and do not work for other people.
- **Hidden network calls**: if a hook or script sends data somewhere, the plugin's README says what and where.
- **`allowed-tools` in a skill or a command**: Claude then uses these tools without asking the user. Look for it when you
  copy a skill from another repository.
- **Code downloaded at run time**: do not use `curl ... | sh` or an unpinned `npx` package.

`scripts/check.mjs` finds common token formats, private keys, `.env` files and absolute home paths in `plugins/`,
and `allowed-tools` in skills and commands.
It cannot find everything, so the reviewer looks too.

## Report a problem

Do not put a secret or the details of an attack in a public issue. Write to the owner in [CODEOWNERS](../CODEOWNERS) privately.

## After an unsafe release

1. **Stop the harm.** If a secret was published, revoke it at its provider now. Deleting it from git is not enough:
   copies stay in the history and on users' machines.
2. **Stop new installs.** Choose one:
   - The fix is quick: revert the change and release a higher version ([RELEASES.md](RELEASES.md), "Rollback").
   - The fix is not quick: remove the plugin from the catalog and add `"<plugin>": null` to `renames`.
3. **Tell the users.** Auto-update is off by default, so users can keep the unsafe version. Tell them to run:

   ```bash
   claude plugin uninstall <plugin>@dev-digest-ai-marketplace
   ```

   Then they must restart open sessions: these still use the old copy.
4. **Remove it from machines, if needed.** `"forceRemoveDeletedPlugins": true` in `marketplace.json` uninstalls
   removed plugins at the start of a session. It works only after the user's copy of the marketplace is updated.
5. **Learn.** Write down what happened, and add a check to `scripts/check.mjs` if a script can find it.

## Repository settings (for the owner)

The ruleset `Protect main` protects the branch `main`. See it in **Settings → Rules → Rulesets**:

- Changes come only through a pull request. It needs no approval.
- The status checks `validate`, `build-site` and `test-site` must pass. The last two check the catalog site.
- Force pushes and deletion are blocked.
- Nobody can bypass these rules, not even the owner.

`CODEOWNERS` only asks for a review. The ruleset does not require it, because there is one owner, and you cannot approve
your own PR. When there is a second owner, change the ruleset: require 1 approval and a review from Code Owners.
