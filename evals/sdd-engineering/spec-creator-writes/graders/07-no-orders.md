---
type: regex
target: { source: file, path: specs/SPEC-01-order-export.md }
pattern: '^- \**AC-\d+(?:(?!_Verify|\n- |\n\n)[\s\S])*?\b(no|zero|0|without( any)?) orders\b'
flags: im
---

A criterion covers a customer with no orders.
