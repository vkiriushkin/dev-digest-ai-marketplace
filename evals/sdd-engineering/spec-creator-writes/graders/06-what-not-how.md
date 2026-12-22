---
type: llm
focus: { source: file, path: specs/SPEC-01-order-export.md }
weight: 2
---

PASS if ALL of these are true for the sections above "Planner notes":
- They describe what a customer or a caller can observe. They name no source file, function, library or database table.
- They cover the limit of 5,000 orders, a customer with no orders, a failed export, a customer who is not signed in, and text that a spreadsheet could run as a formula.

FAIL if one of these cases is missing, or if a requirement tells the developer how to write the code.
