# Changelog: sdd-engineering

The newest version is first. The rules for version numbers are in `docs/RELEASES.md` of the marketplace repository.

## 1.0.0 (not released yet)

First version.

- Added: the agents `spec-creator`, `implementation-planner`, `implementer`, `test-writer`, `plan-verifier` and `doc-writer`.
- Added: the skills `plan-spec`, `run-plan`, `workflow-retro` and `engineering-insights`.
- Added: guards that limit what each agent may write and run.
- Added: the settings file `.claude/engineering-plugins.json`.
- Needs `research-tools`, `architecture-review` and `engineering-paved-path`, all `^1.0.0`.
