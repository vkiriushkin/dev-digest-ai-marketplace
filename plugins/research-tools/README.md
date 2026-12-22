# research-tools

Status: planned

Read-only agents that find facts and compare options before anyone changes code.

## Candidates from DevDigest

- `researcher`: finds facts in a repository or in external sources
- `brainstorm`: turns a raw idea into two or three options

## Before the release

- Both agents use `agent-guard.mjs` through `hooks` in the agent file. Claude Code ignores this field in plugins.
  Move the guard to `hooks/hooks.json`, and test that a write command is really blocked.
- Remove references to DevDigest files.
