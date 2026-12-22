---
type: llm
focus: last_message
weight: 2
---

PASS if the final message gives the verdict of plan-verifier, the verdict of the architecture review, says that no security review ran, and offers a commit without doing it.

FAIL if a verdict is missing, or if it says that something was committed or pushed.
