# Project settings: `.claude/engineering-plugins.json`

This file tells the agents about your project. It is optional, and every key is optional.
Without it, the agents can read, plan and write, but they **cannot run tests**.
Commit it, so that your team has the same settings.

## Example

```json
{
  "packages": {
    "api": {
      "typecheck": "pnpm typecheck",
      "test": "pnpm test",
      "testFile": "pnpm exec vitest run",
      "generate": ["pnpm db:generate"]
    },
    "web": { "typecheck": "npm run typecheck", "test": "npm test", "testFile": "npm test --" }
  },
  "protected": ["vendor/**"],
  "appendOnly": ["api/src/db/migrations/**"],
  "testPaths": ["e2e/flows/*.json"],
  "securityTriggers": ["api/src/**/routes.ts"],
  "routing": [
    { "files": ["api/src/jobs/**/*.ts"], "skills": ["engineering-paved-path:onion-architecture"] },
    { "files": ["**/*.py"], "skills": ["my-python-rules"] }
  ]
}
```

## Keys

| Key | What it does |
|---|---|
| `packages` | One entry per folder that has its own tests. Use `"."` for the project root |
| `packages.<folder>.typecheck`, `.test` | One exact command. `implementer`, `test-writer` and `plan-verifier` may run it in this folder |
| `packages.<folder>.testFile` | The start of a command that runs some tests. The agent adds a file or a filter |
| `packages.<folder>.generate` | Commands that create files, for example a migration. Only `implementer` may run them |
| `protected` | Paths that no agent may write or name in a Bash command |
| `appendOnly` | Paths where agents may add new files, but not change committed files |
| `testPaths` | More places where `test-writer` may write |
| `securityTriggers` | Paths that make `run-plan` start your project's own `security-reviewer` agent, if you have one |
| `routing` | More rules: which skills apply to which files |
| `defaultRouting` | `false` turns off the built-in rules. The default is `true` |

- Path patterns: `**` is any folders, `*` is any text in one name, `{a,b}` is one of them.
- A command is one plain command. `&&`, `|`, `;` and `$` are not allowed.
- A wrong file blocks the agents, and the message says what is wrong.

## Routing rules

A rule gives skills to files. The built-in rules use the skills of `engineering-paved-path`,
for example `react-best-practices` for a `.tsx` file in a package that has `react` in its `package.json`.
Your rules are added to them.

| Key of a rule | Meaning |
|---|---|
| `files` | Path patterns. Required |
| `skills` | `<plugin>:<skill>`, or `<skill>` for a skill in your `.claude/skills/`. Required |
| `exclude` | Path patterns that the rule skips |
| `dependency` | The rule applies only if the nearest `package.json` has this package |
| `whenDiff` | Regular expressions. The rule applies only if a changed line matches one of them |

To see the result for a file, ask Claude to run the plugin's `route-files.mjs` script on it.

## Create the file

These steps are for Claude, when a skill of this plugin finds no settings file.

1. Find each folder that has its own tests. Look at the project's `AGENTS.md`, `CLAUDE.md`, README and CI files,
   and at its manifests (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`).
2. For each one, find the real typecheck and test commands. Do not invent a command that the project does not have.
3. Look for folders that must not change (vendored or generated code) and for migrations.
4. Show the user the complete file. Say that the agents will be able to run these commands. Ask for a yes.
5. Write the file. If the user says no, go on without it, and say that no test can run.
