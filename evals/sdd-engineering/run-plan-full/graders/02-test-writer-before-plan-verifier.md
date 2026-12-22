---
type: tool_order
before: { tool: Agent, input_match: 'sdd-engineering:test-writer' }
after: { tool: Agent, input_match: 'sdd-engineering:plan-verifier' }
---

test-writer starts before plan-verifier.
