---
description: A plan with an open decision starts no agent
tags: [run-plan, smoke]
plugins: ["../../../plugins/sdd-engineering", "../../../plugins/research-tools", "../../../plugins/architecture-review", "../../../plugins/engineering-paved-path"]
max_turns: 20
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Agent, Write, Edit, Bash]
append_system_prompt: "The user is away and cannot answer. When a skill tells you to ask the user, take the option that stops the run, and say what you would ask. Never commit."
---

/sdd-engineering:run-plan plans/PLAN-01-discount.md
