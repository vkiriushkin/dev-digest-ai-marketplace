---
type: regex
target: { source: file, path: specs/SPEC-01-order-export.md }
pattern: '^- \**AC-\d+(?:(?!_Verify|\n- |\n\n)[\s\S])*?(formula|(starts?|begins?|starting|beginning) with\b[^\n]*=)'
flags: im
---

A criterion covers text that a spreadsheet could run as a formula.
