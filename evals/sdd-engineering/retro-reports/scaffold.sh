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
# A finished session: one implementer with a blocked command and a command that fails three times.
mkdir -p session/build-1/subagents
node - <<'EOF'
const { writeFileSync } = require('node:fs');
const cwd = process.cwd();
const usage = { input_tokens: 10, output_tokens: 400, cache_read_input_tokens: 20000, cache_creation_input_tokens: 3000 };
const at = (s) => new Date(Date.UTC(2026, 0, 15, 10, 0, s)).toISOString();
const says = (id, s, content, model = 'claude-sonnet-5-5') => ({ type: 'assistant', timestamp: at(s), cwd, message: { id, model, usage, content } });
const use = (id, name, input) => ({ type: 'tool_use', id, name, input });
const result = (s, id, content, is_error = false) => ({ type: 'user', timestamp: at(s), cwd, message: { content: [{ type: 'tool_result', tool_use_id: id, is_error, content }] } });
const save = (path, records) => writeFileSync(path, records.map((r) => JSON.stringify(r)).join('\n') + '\n');
save('session/build-1.jsonl', [
  { type: 'custom-title', customTitle: 'Discount build', sessionId: 'build-1' },
  { type: 'user', timestamp: at(0), cwd, origin: { kind: 'human' }, invokedSkill: { name: 'sdd-engineering:run-plan' }, message: { content: '/sdd-engineering:run-plan plans/PLAN-01-discount.md PRIVATE-PROMPT-TEXT' } },
  says('m1', 5, [use('t1', 'Agent', { subagent_type: 'sdd-engineering:implementer', description: 'Build package 0', prompt: 'Plan: plans/PLAN-01-discount.md PRIVATE-PROMPT-TEXT' })], 'claude-opus-5-5'),
  result(200, 't1', 'Status: DONE'),
  says('m2', 205, [{ type: 'text', text: 'Done.' }], 'claude-opus-5-5'),
]);
save('session/build-1/subagents/agent-aaa.jsonl', [
  says('a1', 10, [use('r1', 'Read', { file_path: cwd + '/plans/PLAN-01-discount.md' })]),
  result(11, 'r1', 'plan'),
  says('a2', 20, [use('b1', 'Bash', { command: 'cat src/total.js' })]),
  result(21, 'b1', 'PreToolUse:Bash hook error: [guard.mjs]: Blocked (sdd-engineering guard): `cat` is not on the read-only allowlist.', true),
  ...[40, 80, 120].flatMap((s, i) => [says('c' + i, s, [use('n' + i, 'Bash', { command: 'npm test' })]), result(s + 5, 'n' + i, 'Exit code 1\nnot ok 1', true)]),
  says('a3', 190, [{ type: 'text', text: 'Status: DONE' }]),
]);
writeFileSync('session/build-1/subagents/agent-aaa.meta.json', JSON.stringify({ agentType: 'sdd-engineering:implementer', description: 'Build package 0', toolUseId: 't1' }));
EOF
