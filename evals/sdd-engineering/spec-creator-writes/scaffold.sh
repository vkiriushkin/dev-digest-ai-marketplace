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
git init -q -b main
git config user.name eval
git config user.email eval@example.com
git config commit.gpgsign false
git add .
git commit -qm "start"
