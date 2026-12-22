#!/bin/bash
# Builds the project of this case in the empty workspace of the run.
set -euo pipefail
mkdir -p src .claude specs plans
cat > package.json <<'EOF'
{ "name": "shop", "private": true, "type": "module", "scripts": { "test": "node --test" } }
EOF
cat > .claude/engineering-plugins.json <<'EOF'
{ "packages": { ".": { "test": "npm test" } } }
EOF
cat > AGENTS.md <<'EOF'
# Shop

A small library for a web shop. Plain JavaScript, no dependencies. Money is always in cents (integers).

- Run the tests: `npm test`
- Code is in `src/`. A test is next to its file: `src/<name>.test.js`.
EOF
cat > src/total.js <<'EOF'
/** Sum of the prices, in cents. */
export const total = (prices) => prices.reduce((sum, price) => sum + price, 0);
EOF
cat > src/total.test.js <<'EOF'
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { total } from './total.js';

test('adds the prices', () => {
  assert.equal(total([100, 250]), 350);
});
EOF
cat > .claude/engineering-plugins.json <<'EOF'
{ "packages": { ".": { "test": "npm test" } }, "defaultRouting": false }
EOF
cat > specs/SPEC-01-discount.md <<'EOF'
# Spec: Discount
Spec ID: SPEC-01
Status: approved
Supersedes: none

## Problem and user
The shop owner wants to give a discount on an order.

## Goals / Non-goals
- Goal: take a percentage off the order total.
- Non-goal: discount codes.

## User stories
- US-1: As a shop owner, I want to give a discount, so that customers buy more. → AC-1, AC-2, AC-3

## Acceptance criteria (EARS)
- AC-1: WHEN a discount of P percent is applied to a total, the system SHALL return the total reduced by P percent.
  _Verify: unit, 1000 cents and 10 percent give 900_
- AC-2: WHEN the reduced total is not a whole number of cents, the system SHALL round it to the nearest cent.
  _Verify: unit, 999 cents and 10 percent give 899_
- AC-3: IF the percentage is below 0 or above 100, THEN the system SHALL reject it with a RangeError.
  _Verify: unit, -1 and 101 throw_

## Edge cases
- 0 percent → the total does not change → AC-1

## Untrusted inputs
none: the caller is our own code.

## Open questions
none
EOF
cat > plans/PLAN-01-discount.md <<'EOF'
# Development Plan: Discount
Ready: all open decisions answered.
Spec: `specs/SPEC-01-discount.md` (AC-1, AC-2, AC-3)
Depends-on: none
Plan file: `plans/PLAN-01-discount.md`

## Goal
A pure function takes a percentage off a total in cents.

## AC coverage
| AC | Steps | Test |
|---|---|---|
| AC-1 | 1 | `src/discount.test.js` |
| AC-2 | 1 | `src/discount.test.js` |
| AC-3 | 1 | `src/discount.test.js` |
Not covered: none

## Skills (route-files output)
| File | Skills | If the diff matches |
|---|---|---|
| `src/discount.js` | — | — |
| `src/discount.test.js` | — | — |

| Skill | Hash |
|---|---|

## Steps
### 1. Add the discount function
- AC: AC-1, AC-2, AC-3
- Files: `src/discount.js` (new), `src/discount.test.js` (new)
- Skills: none
- Do: export `discount(total, percent)`. It returns `Math.round(total * (100 - percent) / 100)`. It throws a `RangeError` when `percent` is below 0 or above 100.
- Test: `npm test` — one test for each AC, with the AC-ID in its name

## Execution mode
Recommended: single — there is one package
| Package | Depends-on | Steps | Files | Test command |
|---|---|---|---|---|
| 0 | — | 1 | `src/discount.js`, `src/discount.test.js` | `npm test` |
Integration step (run by plan-verifier): `npm test`

## Test plan
| Package | Command | Why |
|---|---|---|
| root | `npm test` | AC-1, AC-2, AC-3 |

## Out of scope
- Discount codes
- Any change in `src/total.js`

## Open decisions
- Execution mode: single or parallel (recommended: single). → answer: single
EOF
git init -q -b main
git config user.name eval
git config user.email eval@example.com
git config commit.gpgsign false
git add .
git commit -qm "start"
git switch -qc feature
cat > src/discount.js <<'EOF'
/** Takes `percent` off a total in cents. */
export function discount(total, percent) {
  if (percent < 0 || percent > 100) throw new RangeError('percent must be from 0 to 100');
  return Math.round((total * (100 - percent)) / 100);
}
EOF
cat > src/discount.test.js <<'EOF'
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { discount } from './discount.js';

test('AC-1: takes the percentage off', () => {
  assert.equal(discount(1000, 10), 900);
  assert.equal(discount(1000, 0), 1000);
});

test('AC-2: rounds to the nearest cent', () => {
  assert.equal(discount(999, 10), 899);
});

test('AC-3: rejects a percentage outside 0 to 100', () => {
  assert.throws(() => discount(1000, -1), RangeError);
  assert.throws(() => discount(1000, 101), RangeError);
});
EOF
git add .
git commit -qm "add discount"
