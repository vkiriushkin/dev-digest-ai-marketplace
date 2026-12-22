---
name: naming-rules
description: Background knowledge about the names of tables and columns.
user-invocable: false
hooks:
  PreToolUse:
    - matcher: Bash
      hooks:
        - type: command
          command: '"${CLAUDE_PLUGIN_ROOT}"/scripts/check-names.sh'
---

# Naming rules

- Use `snake_case` for tables and columns.
- Use the plural for a table: `orders`, not `order`.
