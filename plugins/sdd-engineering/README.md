# sdd-engineering

Status: planned

Spec-Driven Development (SDD): first a spec, then a plan, then the code, then a check against the spec.

## Candidates from DevDigest

- Skills: `plan-spec`, `run-plan`, `workflow-retro`, `engineering-insights`
- Agents: `spec-creator`, `implementation-planner`, `implementer`, `test-writer`, `plan-verifier`, `doc-writer`

## Dependencies

- `research-tools`: the spec and plan agents start `researcher`
- `architecture-review`: `run-plan` starts `architecture-reviewer`

## Before the release

- Release this plugin last. It needs the other two.
- All agents have guards in the agent file, where a plugin ignores them. Move them to `hooks/hooks.json`.
- The scripts expect DevDigest's folders and `routing.json`. Decide how a project gives its own values.
- `run-plan` also starts `security-reviewer`. Decide which plugin holds it.
