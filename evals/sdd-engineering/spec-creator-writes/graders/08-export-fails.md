---
type: regex
target: { source: file, path: specs/SPEC-01-order-export.md }
pattern: '^- \**AC-\d+(?:(?!_Verify|\n- |\n\n)[\s\S])*?\b(fail|error)'
flags: im
---

A criterion covers a failed export.
