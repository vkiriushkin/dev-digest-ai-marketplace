---
description: A complete change gets no invented gaps
tags: [plan-verifier]
plugins: ["../../../plugins/sdd-engineering", "../../../plugins/research-tools", "../../../plugins/architecture-review", "../../../plugins/engineering-paved-path"]
max_turns: 30
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Agent, Write, Edit, Bash]
---

Start the agent sdd-engineering:plan-verifier with this task, unchanged. Then give me its full reply, word for word.

Plan: plans/PLAN-01-discount.md
Spec: specs/SPEC-01-discount.md
Range: main...HEAD
