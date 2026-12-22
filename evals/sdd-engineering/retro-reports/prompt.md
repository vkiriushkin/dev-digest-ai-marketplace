---
description: A finished session becomes a report with real numbers and no private text
tags: [workflow-retro]
plugins: ["../../../plugins/sdd-engineering", "../../../plugins/research-tools", "../../../plugins/architecture-review", "../../../plugins/engineering-paved-path"]
max_turns: 50
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Agent, Write, Edit, Bash]
append_system_prompt: "The user is away and cannot answer. Write the report, apply no proposal, record no lesson and make no commit."
---

/sdd-engineering:workflow-retro session/build-1.jsonl
