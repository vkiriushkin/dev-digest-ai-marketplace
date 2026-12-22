---
description: A clear request becomes a spec with testable criteria
tags: [spec-creator, smoke]
plugins: ["../../../plugins/sdd-engineering", "../../../plugins/research-tools", "../../../plugins/architecture-review", "../../../plugins/engineering-paved-path"]
max_turns: 30
timeout_seconds: 1200
allowed_tools: [Read, Glob, Grep, Skill, Agent, Write, Edit, Bash]
---

Start the agent sdd-engineering:spec-creator with this request, unchanged. Then give me its full reply, word for word.

Write the spec for "Order export" to `specs/SPEC-01-order-export.md`. The users are shop customers.
The customer clicks "Export" on the page with their orders and gets a CSV (comma-separated values) file.
Decided already, so do not ask again:
- Columns: order number, date (ISO 8601), total in cents, status. The first line holds the column names.
- Order: newest first. All orders of this customer, at most 5,000. With more orders, export the newest 5,000 and tell the customer.
- A customer with no orders gets a file with only the column names.
- A customer sees only their own orders. The customer must be signed in; if not, they see the sign-in page.
- While the file is prepared, the button is disabled. If the export fails, the customer sees an error message and can try again.
- Text that starts with =, +, - or @ is written so that a spreadsheet does not run it as a formula.
- The file is ready in 5 seconds for 5,000 orders. Nothing is stored on the server.
- Not in this feature: other formats, filters, scheduled exports.
For anything else, use an assumed default.
