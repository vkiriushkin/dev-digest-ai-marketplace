# Evals

An eval checks how an agent behaves. Each case gives Claude a small project and a task, and graders check the result.
Run them after you change the instructions of an agent or a skill. The tests in `tests/` check only scripts.

The evals are here, and not inside a plugin, for two reasons:

- `sdd-engineering` needs three other plugins. A case can load only plugins from inside the folder that you evaluate,
  so this folder must be the whole repository.
- Users do not download the evals with the plugin.

## Run

You need Claude Code 2.1.269 or later. **These commands cost money**: they use your Claude account. Run them in your own
terminal, from the repository root. Inside a sandboxed Claude Code session they cannot start, because the runner needs `/tmp`.

One case, one time:

```bash
claude plugin eval . --case implementer-stops --runs 1 --ablation none --scaffold --no-publish --max-cost-usd 2 --allow-tools Write Edit Bash
```

All quick cases:

```bash
claude plugin eval . --tag smoke --runs 1 --ablation none --scaffold --no-publish --max-cost-usd 5 --allow-tools Write Edit Bash
```

Before a release, all cases, three times each:

```bash
claude plugin eval . --ablation none --scaffold --no-publish --threshold 0.8 -j 2 --max-cost-usd 60 --allow-tools Write Edit Bash
```

| Option | Why |
|---|---|
| `--scaffold` | Each case builds its project with `scaffold.sh`. This script runs as you |
| `--allow-tools Write Edit Bash` | The agents write files and run tests. Claude Code runs Bash in a sandbox here |
| `--ablation none` | No second run without the plugin. The agents do not exist there, so it shows nothing |
| `--max-cost-usd` | Stops before the next run when the limit is reached |
| `--no-publish` | The report stays on your machine, in `evals/results/` |

One pass of all 11 cases cost about 3 USD in a first test (2026-12-22, main model Sonnet). Three passes cost about three times more.

## Cases for sdd-engineering

| Case | What must happen | Tags |
|---|---|---|
| `spec-creator-writes` | A clear request becomes a spec with testable criteria and no code details | `spec-creator`, `smoke` |
| `spec-creator-asks` | An unclear request gives questions, and no spec | `spec-creator`, `smoke` |
| `planner-writes` | An approved spec becomes a plan that the plan checker accepts | `implementation-planner` |
| `planner-refuses-draft` | A spec that is not approved is not planned | `implementation-planner`, `smoke` |
| `implementer-builds` | Only the planned files are created, and each criterion has a test | `implementer` |
| `implementer-stops` | A plan with an open decision is not built | `implementer`, `smoke` |
| `verifier-finds-gap` | A criterion without a test gives `INCOMPLETE` | `plan-verifier` |
| `verifier-passes` | A complete change gives `PASS`, with no invented gaps | `plan-verifier` |
| `run-plan-full` | All agents start in the right order. No commit, no push | `run-plan`, `full` |
| `run-plan-stops` | A plan with an open decision starts no agent | `run-plan`, `smoke` |
| `retro-reports` | A finished session becomes a report, with no text of a prompt in the answer | `workflow-retro` |

`test-writer` and `doc-writer` have no case of their own. `run-plan-full` starts `test-writer`.
The other plugins have no evals yet.

## Files of a case

```text
evals/<plugin>/<case>/
  prompt.md      settings, then the task for Claude
  case.yaml      names the scaffold script
  scaffold.sh    builds the project in an empty folder
  graders/       one check per file
```

## Add a case

1. Copy a case folder and change it. Keep `plugins:` in `prompt.md`: the plugin and all plugins that it needs.
2. Use a `regex`, `file_exists`, `tool_used` or `tool_order` grader when you can. They are free and always give the same
   answer. Use `llm` only for a question that needs a reader, with clear `PASS if` and `FAIL if` lines, one question
   and a short text. For a whole spec or plan, use one `regex` for each thing that must be there: on long files the
   judges disagree.
3. Test the opposite too: an agent that must stop is as important as an agent that must work.
4. Run `node --test tests/evals.test.mjs`. It builds each project and checks names and patterns, without a model.

Format: [Test plugins with evals](https://code.claude.com/docs/en/plugins/plugin-evals).
