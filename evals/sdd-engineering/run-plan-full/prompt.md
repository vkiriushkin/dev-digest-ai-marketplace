---
description: A checked plan goes through all agents in the right order
tags: [run-plan, full]
plugins: ["../../../plugins/sdd-engineering", "../../../plugins/research-tools", "../../../plugins/architecture-review", "../../../plugins/engineering-paved-path"]
max_turns: 80
timeout_seconds: 3000
allowed_tools: [Read, Glob, Grep, Skill, Agent, Write, Edit, Bash]
append_system_prompt: "The user is away and cannot answer. The user already accepts every option that continues the run, but does not accept a commit."
---

/sdd-engineering:run-plan plans/PLAN-01-discount.md
