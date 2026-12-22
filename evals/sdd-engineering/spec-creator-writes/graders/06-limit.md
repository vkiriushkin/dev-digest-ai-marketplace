---
type: regex
target: { source: file, path: specs/SPEC-01-order-export.md }
pattern: '^- \**AC-\d+(?:(?!_Verify|\n- |\n\n)[\s\S])*?5[,. ]?000'
flags: im
---

A criterion covers the limit of 5,000 orders.
