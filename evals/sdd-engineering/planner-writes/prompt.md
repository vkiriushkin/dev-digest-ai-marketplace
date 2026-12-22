---
description: An approved spec becomes a plan that the plan checker accepts
tags: [implementation-planner]
plugins: ["../../../plugins/sdd-engineering", "../../../plugins/research-tools", "../../../plugins/architecture-review", "../../../plugins/engineering-paved-path"]
max_turns: 40
timeout_seconds: 1500
allowed_tools: [Read, Glob, Grep, Skill, Agent, Write, Edit, Bash]
---

Start the agent sdd-engineering:implementation-planner with this task, unchanged. Then give me its full reply, word for word.

Spec: specs/SPEC-01-discount.md
Plan file: plans/PLAN-01-discount.md
Write the plan to the plan file and check it with check-plan.mjs --draft, as your instructions say. Return the plan text and the check result.
