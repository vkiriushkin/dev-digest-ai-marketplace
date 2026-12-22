---
type: regex
target: { source: file, path: specs/SPEC-01-order-export.md }
pattern: '^- \**AC-\d+(?:(?!_Verify|\n- |\n\n)[\s\S])*?(not signed[- ]in|signed[- ]out|sign-in page)'
flags: im
---

A criterion covers a customer who is not signed in.
