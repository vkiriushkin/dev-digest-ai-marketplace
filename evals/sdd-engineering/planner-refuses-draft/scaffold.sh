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
perl -pi -e 's/^Status: approved/Status: draft/; s/round it to the nearest cent\./round it [NEEDS CLARIFICATION: up, down or to the nearest cent?]./' specs/SPEC-01-discount.md
git init -q -b main
git config user.name eval
git config user.email eval@example.com
git config commit.gpgsign false
git add .
git commit -qm "start"
