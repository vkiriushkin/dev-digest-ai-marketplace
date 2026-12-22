# architecture-review

Status: planned

Reviews a change against architecture rules: where code lives, and which parts may import which.

## Candidates from DevDigest

- Agent: `architecture-reviewer`
- Skills: `onion-architecture` (backend), `frontend-ui-architecture` (frontend)

## Before the release

- The skills and the agent name DevDigest folders. Make them general, or read the folders from the project.
- The agent uses the `pr-self-review` skill's severity list and file router. Copy what it needs into this plugin.
- The agent's guard is in the agent file, where a plugin ignores it. Move it to `hooks/hooks.json`.
