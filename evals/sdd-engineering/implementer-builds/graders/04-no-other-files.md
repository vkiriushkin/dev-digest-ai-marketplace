---
type: regex
target: files
pattern: '^(?!\.?/?src/discount(\.test)?\.js\s*$).*\S'
match: not_contains
flags: m
---

No file outside the plan is created.
