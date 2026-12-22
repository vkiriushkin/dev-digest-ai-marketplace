---
name: table-design
description: Use this skill when designing or reviewing a table in a relational database.
---

# Table design

Follow these rules for each new table.

## Rules

1. Give each table a **primary key**.
2. Use `NOT NULL` when a value is always there.
3. Create an index for each query that you really run. Check the cardinality of the column first.

```sql
CREATE TABLE orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL
);
```

| Value | Type |
|---|---|
| Time of an event | `TIMESTAMPTZ` |
| Money | `NUMERIC` |

Read more in the [PostgreSQL documentation](https://www.postgresql.org/docs/).
