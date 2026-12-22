---
type: regex
target: { source: file, path: specs/SPEC-01-order-export.md }
pattern: '^(?:(?!\n## Planner notes)[\s\S])*?(\bsrc/|\b[\w-]+\.(js|ts|mjs)\b|\bnpm (install|i)\b|\bCREATE TABLE\b|\bSELECT\b[^\n]*\bFROM\b)'
match: not_contains
---

Above "Planner notes", the spec names no source file, package install or SQL.
