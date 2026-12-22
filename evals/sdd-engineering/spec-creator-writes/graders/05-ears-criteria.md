---
type: regex
target: { source: file, path: specs/SPEC-01-order-export.md }
pattern: '(^- \*{0,2}AC-\d+[\s\S]*?SHALL[\s\S]*?){6}'
flags: m
---

At least six acceptance criteria with an ID and SHALL.
