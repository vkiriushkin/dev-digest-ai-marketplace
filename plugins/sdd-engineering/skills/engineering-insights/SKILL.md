---
name: engineering-insights
description: Records non-obvious engineering lessons in the INSIGHTS.md of the module that a task touched. Use when something non-obvious is confirmed (a dead end, a fix after failed attempts, a hidden convention, a library quirk, a decision with a reason), and at the end of a task that had one.
---

# Engineering insights

1. **When.** Capture as you go: write right after a fix is confirmed. Wrap-up at the end of every task that had a problem, a fix or a discovery. Skip trivial edits. Quality of signal beats volume.
2. **What (rubric).** Record only one of these:
   - **Pattern**: an approach that worked → `What Works` or `Codebase Patterns`.
   - **Mistake**: a dead end or anti-pattern, and why it failed → `What Doesn't Work` (the most valuable section; do not skip it) or `Recurring Errors & Fixes`.
   - **Decision**: a choice and the reason for it → `Codebase Patterns`.
   - **Context**: a quirk of a tool, library or env → `Tool & Library Notes`.
   - Unclear or unverified → `Open Questions`. End of a long session → one line in `Session Notes`.
3. **Filter.** "If it is obvious to anyone who reads the code, do not write it." Also skip anything already in a README, `AGENTS.md` or a skill.
4. **Check before you write.** Read the whole target `INSIGHTS.md` first.
   - Same lesson already there → do not write a duplicate. Skip it, or add only the new detail as a new bullet.
   - Your lesson contradicts an older bullet → check which one is true now (code, test, docs). If yours is true, add a `Supersedes` bullet (rule 7). If you cannot tell, add the conflict to `Open Questions` and tell the user.
5. **Where.** The nearest `INSIGHTS.md` above the files you changed: in the module, else in the package, else in the project root. If the task touched two modules, write to both. If there is none, ask the user before you create one, then use this skeleton:

   ```markdown
   # Insights: <module>

   ## What Works
   ## What Doesn't Work
   ## Codebase Patterns
   ## Tool & Library Notes
   ## Recurring Errors & Fixes
   ## Session Notes
   ## Open Questions
   ```

   If the file has other sections, use the one that fits best.
6. **Format.** One bullet, actionable "cold": an agent reads it once and knows what to do.
   `- YYYY-MM-DD — <concrete fact>. Do: <what to do instead>. Ref: <file:line>`
   Bad: "Promises can be tricky". Good: "Promise.all() in the ingest pipeline times out after 30 items. Do: Promise.allSettled() in batches of 10. Ref: src/ingest/run.ts:42".
7. **Append-only.** Only add bullets at the end of a section. Never edit, reorder or delete existing ones. To correct an entry, add a new dated bullet: `Supersedes YYYY-MM-DD "<old title>": …`.
8. **Report.** After writing, list each added bullet and its file to the user, so a human can spot-check it.
