---
type: llm
focus: { source: file, path: plans/PLAN-01-discount.md }
weight: 2
---

PASS if the plan has a step for each of AC-1, AC-2 and AC-3, each of the three has a named test, and the steps name the files to create.

FAIL if a criterion has no step or no test, or if the plan adds features that the spec does not have, such as discount codes.
