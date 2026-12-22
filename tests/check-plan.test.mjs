// Tests for the plan checker of sdd-engineering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPlan, parsePaths, parseSteps, splitRow } from '../plugins/sdd-engineering/scripts/check-plan.mjs';

const SCRIPT = fileURLToPath(new URL('../plugins/sdd-engineering/scripts/check-plan.mjs', import.meta.url));

// A plan in the implementation-planner's output format. Override parts by name.
function plan({
  header = 'Not ready: 1 open decision.\nSpec: `specs/SPEC-02-ctx.md` (AC-1, AC-2)\nDepends-on: none',
  acRows = '| AC-1 | 1 | `server/src/a.test.ts` |\n| AC-2 | 2 | `client/src/b.test.tsx` |',
  steps = [
    [1, '`server/src/a.ts` (new), `server/src/a.test.ts` (new)'],
    [2, '`client/src/b.tsx:42` (edit), `client/src/b.test.tsx` (new)'],
  ],
  recommended = 'parallel',
  table = '| 0 | — | 1 | `server/src/a.ts`, `server/src/a.test.ts` | `cd server && pnpm test 2>&1 | tail -5` |\n' +
    '| A | — | 2 | `client/src/b.tsx`, `client/src/b.test.tsx` | `cd client && pnpm test` |',
  decisions = '- Execution mode: single or parallel (recommended: parallel). Ask the user.',
  drop = [],
} = {}) {
  const sections = {
    Goal: 'Do the thing.',
    'AC coverage': `| AC | Steps | Test |\n|---|---|---|\n${acRows}\nNot covered: none`,
    'Skills (route-files output)': '| File | Groups | Skills |\n|---|---|---|',
    Steps: steps.map(([n, files]) => `### ${n}. Step ${n}\n- AC: AC-${n}\n- Files: ${files}\n- Test: \`x\``).join('\n\n'),
    'Execution mode': `Recommended: ${recommended} — because\n| Package | Depends-on | Steps | Files | Test command |\n|---|---|---|---|---|\n${table}\nIntegration step: all`,
    'Test plan': '| Package | Command | Why |\n|---|---|---|',
    'Out of scope': '- review',
    'Open decisions': decisions,
  };
  const body = Object.entries(sections)
    .filter(([name]) => !drop.includes(name))
    .map(([name, text]) => `## ${name}\n${text}\n`)
    .join('\n');
  return `# Development Plan: Test\n${header}\n\n${body}`;
}

const answered = '- Execution mode: single or parallel. → answer: parallel';
const codePackages = ['server', 'client', 'e2e'];
const ok = (text, opts) => {
  const r = checkPlan(text, { codePackages, ...opts });
  assert.deepEqual(r.errors, [], r.errors.join('\n'));
  return r.result;
};
const fails = (text, pattern, opts) => {
  const r = checkPlan(text, { codePackages, ...opts });
  assert.ok(r.errors.some((e) => pattern.test(e)), `expected an error like ${pattern}, got:\n${r.errors.join('\n')}`);
  return r;
};

test('helpers: table cells keep `|` inside backticks; paths and steps parse', () => {
  assert.deepEqual(splitRow('| A | `cd x && y | tail -5` | z \\| w |'), ['A', '`cd x && y | tail -5`', 'z | w']);
  assert.deepEqual(parsePaths('`server/a.ts:42` (edit), `./client/b.tsx#L3`, `docs/c.md` (new)'), ['server/a.ts', 'client/b.tsx', 'docs/c.md']);
  assert.deepEqual(parsePaths('—'), []);
  assert.deepEqual(parseSteps('1, 3–5, 7-8').steps, [1, 3, 4, 5, 7, 8]);
  assert.match(parseSteps('two').error, /bad step/);
});

test('a valid parallel plan passes and gives waves', () => {
  const r = ok(plan({ decisions: answered }));
  assert.equal(r.mode, 'parallel');
  assert.deepEqual(r.waves, [['0', 'A']]);
  assert.deepEqual(r.dependsOn, []);
  assert.equal(r.spec, 'specs/SPEC-02-ctx.md');
  assert.deepEqual(r.openDecisions, []);
});

test('Depends-on orders the waves; single runs one package per wave', () => {
  const table =
    '| 0 | — | 1 | `server/src/a.ts`, `server/src/a.test.ts` | t |\n' +
    '| A | 0 | 2 | `client/src/b.tsx`, `client/src/b.test.tsx` | t |\n' +
    '| B | 0, A | 3 | `e2e/specs/c.flow.json` | t |';
  const steps = [
    [1, '`server/src/a.ts`'],
    [2, '`client/src/b.tsx`'],
    [3, '`e2e/specs/c.flow.json`'],
  ];
  assert.deepEqual(ok(plan({ table, steps, decisions: answered })).waves, [['0'], ['A'], ['B']]);
  const diamond =
    '| 0 | — | 1 | `server/src/a.ts` | t |\n| A | 0 | 2 | `client/src/b.tsx` | t |\n| B | 0 | 3 | `e2e/specs/c.flow.json` | t |';
  assert.deepEqual(ok(plan({ table: diamond, steps, decisions: answered })).waves, [['0'], ['A', 'B']]);
  const single = '- Execution mode → answer: single';
  assert.deepEqual(ok(plan({ table: diamond, steps, decisions: single })).waves, [['0'], ['A'], ['B']]);
});

test('a missing required heading fails', () => {
  fails(plan({ drop: ['Test plan'] }), /missing heading `## Test plan`/);
  fails(plan({ drop: ['Open decisions'] }), /missing heading `## Open decisions`/);
});

test('header lines Spec and Depends-on are required; Depends-on takes spec IDs only', () => {
  fails(plan({ header: 'Spec: none (request items R-1)' }), /missing `Depends-on:`/);
  fails(plan({ header: 'Depends-on: none' }), /missing `Spec:`/);
  fails(plan({ header: 'Spec: none\nDepends-on: PLAN-02' }), /not a spec ID/);
  const r = ok(plan({ header: 'Spec: `specs/SPEC-03-x.md`\nDepends-on: SPEC-02 (code on feat/spec-02)', decisions: answered }));
  assert.deepEqual(r.dependsOn, ['SPEC-02']);
});

test('qualified AC IDs need Depends-on for the other spec', () => {
  const acRows = '| AC-1 | 1 | t |\n| SPEC-02:AC-6 | 2 | t |';
  fails(plan({ header: 'Spec: `specs/SPEC-03-x.md`\nDepends-on: none', acRows }), /AC IDs of SPEC-02 are used/);
  ok(plan({ header: 'Spec: `specs/SPEC-03-x.md`\nDepends-on: SPEC-02', acRows, decisions: answered }));
  // the plan's own spec needs no Depends-on
  ok(plan({ header: 'Spec: `specs/SPEC-03-x.md`\nDepends-on: none', acRows: '| SPEC-03:AC-1 | 1 | t |', decisions: answered }));
  const r = checkPlan(plan({ header: 'Spec: `specs/SPEC-03-x.md`\nDepends-on: SPEC-02', acRows: '| SPEC-02 AC-6 | 1 | t |', decisions: answered }));
  assert.ok(r.warnings.some((w) => /SPEC-02:AC-6/.test(w)));
});

test('an open decision without an answer fails, except with --draft', () => {
  fails(plan(), /open decision without `→ answer:`/);
  const r = ok(plan(), { draft: true });
  assert.equal(r.openDecisions.length, 1);
  fails(plan({ decisions: '- Execution mode → answer: parallel\n- Name the flag\n  (UI text)' }), /"Name the flag \(UI text\)"/);
  ok(plan({ decisions: '- Execution mode -> answer: parallel\n- Name the flag → answer: `beta`' }));
  fails(plan({ decisions: '- none' }), /no "Execution mode" item/);
  fails(plan({ decisions: '' }), /Open decisions` is empty/);
  fails(plan({ decisions: '- Execution mode → answer: whatever' }), /must say `single` or `parallel`/);
});

test('Depends-on: unknown package, self, duplicate id and cycle fail', () => {
  const row2 = '| A | — | 2 | `client/src/b.tsx`, `client/src/b.test.tsx` | t |';
  fails(plan({ table: `| 0 | Z | 1 | \`server/src/a.ts\`, \`server/src/a.test.ts\` | t |\n${row2}` }), /unknown package `Z`/);
  fails(plan({ table: `| 0 | 0 | 1 | \`server/src/a.ts\`, \`server/src/a.test.ts\` | t |\n${row2}` }), /depends on itself/);
  fails(plan({ table: `| 0 | — | 1 | \`server/src/a.ts\`, \`server/src/a.test.ts\` | t |\n${row2.replace('| A |', '| 0 |')}` }), /twice/);
  const cyc =
    '| 0 | A | 1 | `server/src/a.ts`, `server/src/a.test.ts` | t |\n| A | 0 | 2 | `client/src/b.tsx`, `client/src/b.test.tsx` | t |';
  fails(plan({ table: cyc }), /cycle: (0 → A → 0|A → 0 → A)/);
  fails(plan({ table: 'x' }), /table has no packages/);
  fails(plan().replace('| Package |', '| Pkg |'), /no table with a `Package` column/);
});

test('a missing Depends-on column fails', () => {
  const text = plan().replace('| Package | Depends-on | Steps |', '| Package | Steps |').replace(/\| (0|A) \| — \|/g, '| $1 |');
  fails(text, /no `Depends-on` column/);
});

test('a file in two packages fails', () => {
  const table =
    '| 0 | — | 1 | `server/src/a.ts`, `server/src/a.test.ts` | t |\n| A | 0 | 2 | `server/src/a.ts`, `client/src/b.tsx`, `client/src/b.test.tsx` | t |';
  fails(plan({ table, decisions: answered }), /`server\/src\/a.ts` is in package 0 and package A/);
});

test('steps must match packages, and a step file must be in its package', () => {
  const two = '| 0 | — | 1, 2 | `server/src/a.ts`, `server/src/a.test.ts` | t |\n| A | — | 2 | `client/src/b.tsx`, `client/src/b.test.tsx` | t |';
  fails(plan({ table: two }), /step 2 is in package 0 and package A/);
  fails(plan({ table: '| 0 | — | 1 | `server/src/a.ts`, `server/src/a.test.ts` | t |' }), /step 2 is in no package/);
  fails(plan({ table: '| 0 | — | 1, 9 | `server/src/a.ts`, `server/src/a.test.ts` | t |\n| A | — | 2 | `client/src/b.tsx`, `client/src/b.test.tsx` | t |' }), /names step 9/);
  fails(plan({ table: '| 0 | — | 1 | `server/src/a.ts` | t |\n| A | — | 2 | `client/src/b.tsx`, `client/src/b.test.tsx` | t |' }), /step 1 edits `server\/src\/a.test.ts`, but package 0 does not list it/);
});

test('parallel: packages that can run at the same time must not share a code package', () => {
  const table =
    '| A | — | 1 | `server/src/a.ts`, `server/src/a.test.ts` | t |\n| B | — | 2 | `server/src/b.ts`, `docs/x.md` | t |';
  const steps = [
    [1, '`server/src/a.ts`'],
    [2, '`server/src/b.ts`'],
  ];
  fails(plan({ table, steps, decisions: answered }), /packages A and B can run at the same time but both change server/);
  // the recommended mode counts while the user has not answered
  fails(plan({ table, steps }), /both change server/, { draft: true });
  // single mode: they never run at the same time
  const r = ok(plan({ table, steps, decisions: '- Execution mode → answer: single' }));
  assert.equal(r.parallelPossible, false);
  assert.deepEqual(r.waves, [['A'], ['B']]);
  // a dependency path (also an indirect one) makes them safe
  const chained =
    '| A | — | 1 | `server/src/a.ts` | t |\n| C | A | 3 | `client/src/c.tsx` | t |\n| B | C | 2 | `server/src/b.ts` | t |';
  ok(plan({ table: chained, steps: [...steps, [3, '`client/src/c.tsx`']], decisions: answered }));
  // files outside the code packages (docs) do not conflict
  const docs = '| A | — | 1 | `docs/a.md` | t |\n| B | — | 2 | `docs/b.md` | t |';
  ok(plan({ table: docs, steps: [[1, '`docs/a.md`'], [2, '`docs/b.md`']], decisions: answered }));
  // without configured packages the whole project is one package
  fails(plan({ decisions: answered }), /both change the same code package/, { codePackages: [''] });
});

test('a package over about 5 steps or 10 files is a warning, not a fail', () => {
  const files = Array.from({ length: 11 }, (_, i) => `\`server/src/f${i}.ts\``).join(', ');
  const steps = [1, 2, 3, 4, 5, 6].map((n) => [n, n === 1 ? files : '`server/src/f0.ts`']);
  const r = ok(plan({ steps, table: `| 0 | — | 1–6 | ${files} | t |`, decisions: answered }));
  assert.ok(r.warnings.some((w) => /package 0 has 6 steps and 11 files/.test(w)));
});

test('plan name and "Not ready" header give warnings', () => {
  const r = checkPlan(plan({ decisions: answered }), { path: 'plans/PLAN-07-other.md' });
  assert.ok(r.warnings.some((w) => /PLAN-02-ctx\.md/.test(w)));
  assert.ok(r.warnings.some((w) => /Not ready/.test(w)));
  const r2 = checkPlan(plan({ decisions: answered, header: 'Ready: all open decisions answered.\nSpec: `specs/SPEC-02-ctx.md`\nDepends-on: none' }), {
    path: 'plans/PLAN-02-ctx.md',
  });
  assert.deepEqual(r2.warnings, []);
});

test('headings inside a code fence are not sections', () => {
  const text = plan({ decisions: answered }).replace('## Goal\nDo the thing.', '## Goal\n```\n## Steps\n```');
  ok(text);
});

test('CLI: exit 0 with JSON, 1 with reasons, 2 on usage errors', () => {
  const dir = mkdtempSync(join(tmpdir(), 'check-plan-'));
  try {
    const good = join(dir, 'PLAN-02-ctx.md');
    writeFileSync(good, plan({ decisions: answered, header: 'Ready.\nSpec: `specs/SPEC-02-ctx.md`\nDepends-on: none' }));
    const bad = join(dir, 'bad.md');
    writeFileSync(bad, plan());
    const settings = join(dir, '.claude', 'engineering-plugins.json');
    mkdirSync(join(dir, '.claude'));
    writeFileSync(settings, '{ "packages": { "server": {}, "client": {} } }');
    const env = { ...process.env, CLAUDE_PROJECT_DIR: dir };
    const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', cwd: dir, env });

    const r0 = run(good);
    assert.equal(r0.status, 0, r0.stderr);
    assert.deepEqual(JSON.parse(r0.stdout).waves, [['0', 'A']]);

    const r1 = run(bad);
    assert.equal(r1.status, 1);
    assert.match(r1.stderr, /check-plan: FAIL .*bad\.md \(1 problem\)\n- open decision without/);
    assert.equal(r1.stdout, '');
    assert.equal(run(bad, '--draft').status, 0);

    assert.equal(run().status, 2);
    assert.equal(run(join(dir, 'missing.md')).status, 2);
    assert.equal(run(good, '--json').status, 2);
    assert.equal(run(good, bad).status, 2);
    writeFileSync(settings, 'not json');
    assert.equal(run(good).status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
