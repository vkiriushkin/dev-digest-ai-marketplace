# Retro report format

File: `docs/retros/RETRO-YYYY-MM-DD-<slug>.md`. The date is the day of the
run (of the first session when there are several), not of the retro. Short
sentences, plain words, tables. No quotes from transcripts, prompts or tool
output.

```markdown
# Retro: <what ran> (<plan, spec or PR>)

Sessions: `<id>` "<title>", `<id>` "<title>" · Run: <date> · Retro: <date> · Skills: plan-spec, run-plan

With several sessions, the Summary also says which session cost what share
(from the "Sessions" table), for example "spec 16%, implementation 84%".

## Summary

- <3–6 bullets, conclusion first: total cost, the biggest waste, the biggest
  win, the top proposal>

## Numbers

<paste the tables of the script's --md output: Totals, Cost by agent type,
Timeline, Agents. Keep "Tool errors", "Repeated commands", "Files read by
several agents" and "Key-doc reads" only when they back a finding below.>

### Compared with <earlier report>     ← only when --compare ran

<the --compare table>

## Findings

### Cost and time
- <finding> — evidence: <number or digest line>

### Hard for the agents
| Agent type | What was hard | Calls lost | Cause |
|---|---|---|---|

### Easy for the agents
- <what went well, and why>

### Duplicated
- <what was read, sent or checked more than once, by whom, and the cost>

### Missed
- <what an agent should have done or caught, and who caught it instead>

### Handoffs
- <brief and report sizes, gaps that did or did not reach the next agent>

### Approval stops
| Tool and program | Times | Verdict | Why | Cheaper way |
|---|---|---|---|---|
| `run_in_terminal`: `docker exec` | 4 | not needed / once is enough / needed / unclear | it only read data | `scripts/db-read.mjs` |
(or "none", or "not measured" for an older transcript)

## Proposals

| # | File | Change | Evidence | Expected saving | Decision |
|---|---|---|---|---|---|
| 1 | `sdd-engineering`: `agents/implementer.md` | … | 8 guard blocks on `grep` | ~8 calls per run | accepted / dropped / later |

## Lessons recorded

- `<module>/INSIGHTS.md` — <section>: <one line>

## Not measured

- <what the script cannot see: CI time, wall time the user spent outside the
  session, quality of the code>

```json retro-summary
<the summary block of the script, unchanged>
```
```

Rules:

- Every finding has evidence. No evidence → leave it out or put it under
  "Not measured".
- Agent ids: the first 7 characters, as the script prints them.
- The `retro-summary` block stays the last block of the file: `--compare`
  reads it in the next retro.
