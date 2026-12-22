// Tests for the retro metrics script of sdd-engineering.
// CI: .github/workflows/claude-hooks.yml
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  approvalCause, maskCommand,
  analyzeSession, bashReadPaths, classifyError, commandKey, compareSummaries, costUsd,
  errorSample, maskText, safeDescription, parseNotification, readSummaryBlock, renderMarkdown, summarize, unionMs,
  defaultProjectDirs, listSessions, projectDirFor, renderMany, resolveSession, summarizeMany, workRuns,
} from '../plugins/sdd-engineering/scripts/retro-metrics.mjs';

const SCRIPT = fileURLToPath(new URL('../plugins/sdd-engineering/scripts/retro-metrics.mjs', import.meta.url));
const CWD = '/repo';

// ---------- fixture builders ----------

const usage = (over = {}) => ({
  input_tokens: 10, output_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 500,
  cache_creation: { ephemeral_1h_input_tokens: 500, ephemeral_5m_input_tokens: 0 }, ...over,
});
// One assistant message split into one record per content block, as Claude Code writes it.
const assistant = (id, at, blocks, { model = 'claude-sonnet-5-5', u = usage() } = {}) =>
  blocks.map((b) => ({ type: 'assistant', timestamp: at, cwd: CWD, message: { id, model, usage: u, content: [b] } }));
const toolUse = (id, name, input) => ({ type: 'tool_use', id, name, input });
const result = (at, toolUseId, text, { isError = false, denial } = {}) => ({
  type: 'user', timestamp: at, cwd: CWD, ...(denial ? { toolDenialKind: denial } : {}),
  message: { content: [{ type: 'tool_result', tool_use_id: toolUseId, is_error: isError, content: text }] },
});
const human = (at, text) => ({ type: 'user', timestamp: at, cwd: CWD, origin: { kind: 'human' }, message: { content: text } });
const notification = (at, toolUseId, tokens) => ({
  type: 'user', timestamp: at, origin: { kind: 'task-notification' },
  message: { content: `<task-notification>\n<task-id>x</task-id>\n<tool-use-id>${toolUseId}</tool-use-id>\n<status>completed</status>\n<result>SECRET REPORT TEXT</result>\n<usage><subagent_tokens>${tokens}</subagent_tokens><tool_uses>3</tool_uses><duration_ms>60000</duration_ms></usage>\n</task-notification>` },
});
const HOOK_BLOCK = 'PreToolUse:Bash hook error: [node "${CLAUDE_PLUGIN_ROOT}"/scripts/agent-guard/guard.mjs]: Blocked (sdd-engineering guard): `cat` is not on the read-only allowlist.';

function writeSession(dir, id, main, subagents) {
  const lines = (rs) => `${rs.map((r) => JSON.stringify(r)).join('\n')}\n`;
  writeFileSync(join(dir, `${id}.jsonl`), lines(main));
  const sub = join(dir, id, 'subagents');
  mkdirSync(sub, { recursive: true });
  for (const s of subagents) {
    writeFileSync(join(sub, `agent-${s.id}.jsonl`), lines(s.records));
    writeFileSync(join(sub, `agent-${s.id}.meta.json`), JSON.stringify(s.meta));
  }
  return join(dir, `${id}.jsonl`);
}

/** Main session: /run-plan, one wave of 2 implementers, one single reviewer, a human prompt. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'retro-'));
  const main = [
    { type: 'custom-title', customTitle: 'Feature X plan', sessionId: 'sess-1' },
    { type: 'user', timestamp: '2026-12-14T10:00:00Z', cwd: CWD, origin: { kind: 'human' }, invokedSkill: { name: 'run-plan' }, message: { content: '/run-plan plans/PLAN-01.md' } },
    ...assistant('m1', '2026-12-14T10:00:05Z', [
      toolUse('tA', 'Agent', { subagent_type: 'implementer', description: 'Implement package A', prompt: 'Plan: p\nWork package: A' }),
      toolUse('tB', 'Agent', { subagent_type: 'implementer', description: 'Implement package B', prompt: 'Plan: p\nWork package: B' }),
    ], { model: 'claude-opus-5-5' }),
    // two notifications in one record, as Claude Code batches them
    { ...notification('2026-12-14T10:03:00Z', 'tA', 1234),
      message: { content: [{ type: 'text', text: notification('', 'tA', 1234).message.content },
        { type: 'text', text: notification('', 'tB', 999).message.content }] } },
    ...assistant('m2', '2026-12-14T10:03:10Z', [
      toolUse('tR', 'Agent', { subagent_type: 'plan-verifier', description: 'Verify', prompt: 'Plan: p' }),
    ], { model: 'claude-opus-5-5' }),
    // queued while the main session was busy
    { type: 'attachment', timestamp: '2026-12-14T10:05:00Z', attachment: { type: 'queued_command', prompt: notification('', 'tR', 500).message.content } },
    human('2026-12-14T10:06:00Z', 'yes, commit'),
    human('2026-12-14T10:06:30Z', '<bash-input>git status</bash-input>'),
    ...assistant('m3', '2026-12-14T10:07:00Z', [toolUse('b1', 'Bash', { command: 'git commit -m x' })], { model: 'claude-opus-5-5' }),
    result('2026-12-14T10:07:01Z', 'b1', 'Exit code 1\nnothing to commit', { isError: true }),
  ];
  const implA = [
    { type: 'user', timestamp: '2026-12-14T10:00:06Z', cwd: CWD, agentId: 'aaa', message: { content: 'Plan: p\nWork package: A' } },
    ...assistant('a1', '2026-12-14T10:00:10Z', [
      toolUse('r1', 'Read', { file_path: `${CWD}/plans/PLAN-01.md` }),
      toolUse('r2', 'Read', { file_path: `${CWD}/AGENTS.md` }),
    ]),
    result('2026-12-14T10:00:11Z', 'r1', 'plan text'),
    result('2026-12-14T10:00:11Z', 'r2', 'agents text'),
    ...assistant('a2', '2026-12-14T10:00:20Z', [toolUse('c1', 'Bash', { command: 'cat server/src/a.ts' })]),
    result('2026-12-14T10:00:21Z', 'c1', HOOK_BLOCK, { isError: true, denial: 'permission-rule' }),
    ...['10:00:30', '10:00:40', '10:00:50'].flatMap((t, i) => [
      ...assistant(`a3${i}`, `2026-12-14T${t}Z`, [toolUse(`tc${i}`, 'Bash', { command: 'cd server && pnpm typecheck' })]),
      result(`2026-12-14T${t}Z`, `tc${i}`, 'Exit code 2\nerror TS2589', { isError: true }),
    ]),
    ...assistant('a4', '2026-12-14T10:01:50Z', [toolUse('h1', 'SubagentHandback', { message: 'Status: DONE\nreport body' })]),
  ];
  const implB = [
    ...assistant('b1', '2026-12-14T10:00:06Z', [toolUse('r3', 'Read', { file_path: `${CWD}/plans/PLAN-01.md` })]),
    result('2026-12-14T10:00:07Z', 'r3', 'plan text'),
    ...assistant('b2', '2026-12-14T10:02:50Z', [{ type: 'text', text: 'Status: DONE' }]),
  ];
  const verifier = [
    ...assistant('v1', '2026-12-14T10:03:15Z', [toolUse('r4', 'Bash', { command: 'sed -n 1,40p plans/PLAN-01.md | head -30' })]),
    result('2026-12-14T10:03:16Z', 'r4', 'text'),
    ...assistant('v2', '2026-12-14T10:04:55Z', [{ type: 'text', text: 'PASS' }]),
  ];
  const file = writeSession(dir, 'sess-1', main, [
    { id: 'aaa', meta: { agentType: 'implementer', description: 'Implement package A', toolUseId: 'tA', model: 'sonnet' }, records: implA },
    { id: 'bbb', meta: { agentType: 'implementer', description: 'Implement package B', toolUseId: 'tB' }, records: implB },
    { id: 'vvv', meta: { agentType: 'plan-verifier', description: 'Verify', toolUseId: 'tR' }, records: verifier },
  ]);
  return { dir, file };
}

/** fixture() plus a spec session with one researcher, and an empty session. */
function twoSessions() {
  const f = fixture();
  const spec = [
    { type: 'custom-title', customTitle: 'Feature X spec', sessionId: 'sess-0' },
    { type: 'user', timestamp: '2026-12-14T09:00:00Z', cwd: CWD, origin: { kind: 'human' }, invokedSkill: { name: 'plan-spec' }, message: { content: '/plan-spec specs/SPEC-01.md' } },
    ...assistant('s1', '2026-12-14T09:00:05Z', [toolUse('tS', 'Agent', { subagent_type: 'researcher', description: 'Find X', prompt: 'q' })], { model: 'claude-opus-5-5' }),
    notification('2026-12-14T09:01:00Z', 'tS', 10),
  ];
  const researcher = [
    ...assistant('r1', '2026-12-14T09:00:06Z', [toolUse('rr', 'Read', { file_path: `${CWD}/AGENTS.md` })]),
    result('2026-12-14T09:00:07Z', 'rr', 'text'),
    ...assistant('r2', '2026-12-14T09:00:50Z', [{ type: 'text', text: 'answer' }]),
  ];
  const specFile = writeSession(f.dir, 'sess-0', spec, [
    { id: 'rrr', meta: { agentType: 'researcher', description: 'Find X', toolUseId: 'tS' }, records: researcher },
  ]);
  writeFileSync(join(f.dir, 'sess-empty.jsonl'), `${JSON.stringify(human('2026-12-14T08:00:00Z', 'hi'))}\n`);
  return { ...f, specFile };
}

// ---------- unit tests ----------

test('classifyError: a hook block wins over toolDenialKind', () => {
  assert.equal(classifyError(HOOK_BLOCK, 'permission-rule'), 'hook-block');
  assert.equal(classifyError('cat reads x, and a deny rule names it', 'permission-rule'), 'permission');
  assert.equal(classifyError('Exit code 1\nboom'), 'exit-code');
  assert.equal(classifyError('Error: No such tool available: Grep'), 'tool-missing');
  assert.equal(classifyError('EPERM: Operation not permitted, open x'), 'sandbox');
  assert.equal(classifyError('something odd'), 'other');
});

test('errorSample: keeps the guard reason, not the hook command or a long script', () => {
  assert.equal(errorSample(HOOK_BLOCK), 'guard: `cat` is not on the read-only allowlist.');
  const long = 'PreToolUse:Bash hook error: [x]: Blocked (agent guard): `node -e "const fs=require(\'fs\'); fs.readFileSync(1)"` is not allowed';
  assert.equal(errorSample(long), 'guard: <cmd> is not allowed');
});

test('maskText: one line, masks secrets, emails and long tokens, cuts to the limit', () => {
  assert.equal(maskText('\n  first line\nsecond'), 'first line');
  assert.match(maskText('key sk-ant-abcdefghijklmnop leaked'), /<secret>/);
  assert.match(maskText('mail me at a.b@example.com'), /<email>/);
  assert.match(maskText(`token ${'x'.repeat(40)}`), /<long>/);
  assert.equal(maskText('y '.repeat(100), 10).length, 10);
});

test('safeDescription: masks, cuts and drops table pipes', () => {
  assert.equal(safeDescription('Review b1 | zod'), 'Review b1 / zod');
  assert.match(safeDescription('use key sk-ant-abcdefghijklmnop'), /<secret>/);
  assert.equal(safeDescription('x '.repeat(100)).length, 60);
  assert.equal(safeDescription(undefined), '');
});

test('commandKey: drops cd and env prefixes, keeps program + subcommand', () => {
  assert.equal(commandKey('cd server && pnpm typecheck'), 'pnpm typecheck');
  assert.equal(commandKey('cd "a b" && FOO=1 git -C x status --short'), 'git x');
  assert.equal(commandKey('node /plugins/sdd-engineering/scripts/route-files.mjs a b'), 'node route-files.mjs');
  assert.equal(commandKey('ls -la'), 'ls');
});

test('bashReadPaths: finds files of simple readers, skips flags and numbers', () => {
  assert.deepEqual(bashReadPaths('cat a/b.ts | head -30'), ['a/b.ts']);
  assert.deepEqual(bashReadPaths('sed -n 1,40p plans/P.md && tail -n 20 x.log'), ['plans/P.md', 'x.log']);
  assert.deepEqual(bashReadPaths('git show origin/main:server/a.ts'), ['server/a.ts']);
  assert.deepEqual(bashReadPaths('sed -i s/a/b/ f.txt'), []);
});

test('costUsd: uses the model price, cache writes at 1.25× / 2× input; unknown model → null', () => {
  const u = { input: 1e6, output: 1e6, cacheRead: 1e6, cacheWrite5m: 1e6, cacheWrite1h: 1e6 };
  // sonnet-5-5: 2 + 10 + 0.1 + 2.5 + 4
  assert.equal(costUsd(u, 'claude-sonnet-5-5'), 18.6);
  assert.equal(costUsd(u, 'claude-opus-5'), 5 + 25 + 0.5 + 6.25 + 10);
  assert.equal(costUsd(u, 'gpt-9'), null);
});

test('parseNotification and unionMs', () => {
  const n = parseNotification('<task-notification><tool-use-id>t1</tool-use-id><status>completed</status><usage><subagent_tokens>5</subagent_tokens><duration_ms>9</duration_ms></usage></task-notification>');
  assert.deepEqual([n.toolUseId, n.status, n.subagentTokens, n.durationMs], ['t1', 'completed', 5, 9]);
  assert.equal(parseNotification('no ids here'), null);
  assert.equal(unionMs([[0, 10], [5, 20], [30, 40]]), 30);
});

test('workRuns: skips copied parent attachments and the idle time before a resume', () => {
  const runs = workRuns([
    { type: 'attachment', timestamp: '2026-12-14T09:00:00Z' }, // copied from the parent
    human('2026-12-14T10:00:00Z', 'brief'),
    ...assistant('x1', '2026-12-14T10:01:00Z', [toolUse('h1', 'SubagentHandback', { message: 'report' })]),
    result('2026-12-14T10:01:01Z', 'h1', 'ok'),
    { type: 'attachment', timestamp: '2026-12-14T09:30:00Z' },
    human('2026-12-14T11:00:00Z', 'check again'),
    ...assistant('x2', '2026-12-14T11:00:30Z', [toolUse('h2', 'SubagentHandback', { message: 'report 2' })]),
  ]);
  assert.deepEqual(runs, [
    { start: '2026-12-14T10:00:00Z', end: '2026-12-14T10:01:01Z' },
    { start: '2026-12-14T11:00:00Z', end: '2026-12-14T11:00:30Z' },
  ]);
  // a message that arrives in the middle of the work does not start a new run
  assert.equal(workRuns([
    human('2026-12-14T10:00:00Z', 'brief'),
    ...assistant('y1', '2026-12-14T10:00:10Z', [toolUse('b1', 'Bash', { command: 'ls' })]),
    human('2026-12-14T10:00:20Z', 'note'),
    ...assistant('y2', '2026-12-14T10:00:30Z', [{ type: 'text', text: 'done' }]),
  ]).length, 1);
});

// ---------- session tests ----------

test('analyzeSession: tokens are counted once per message id', () => {
  const { dir, file } = fixture();
  try {
    const m = analyzeSession(file);
    const main = m.actors.find((a) => a.id === 'main');
    assert.equal(main.usage.turns, 3); // m1 has 2 records, counted once
    assert.equal(main.usage.output, 300);
    assert.equal(main.model, 'claude-opus-5-5');
    const a = m.actors.find((x) => x.id === 'aaa');
    assert.equal(a.usage.turns, 6);
    assert.equal(a.usage.peakContext, 1510);
    assert.equal(m.agentCount, 3);
    assert.equal(m.totals.turns, 3 + 6 + 2 + 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('analyzeSession: waves, links, status, segments, human counts', () => {
  const { dir, file } = fixture();
  try {
    const m = analyzeSession(file);
    assert.equal(m.waves.length, 2);
    assert.deepEqual([m.waves[0].parallel, m.waves[0].size, m.waves[0].types], [true, 2, { implementer: 2 }]);
    assert.deepEqual([m.waves[1].parallel, m.waves[1].types], [false, { 'plan-verifier': 1 }]);
    const a = m.actors.find((x) => x.id === 'aaa');
    assert.equal(a.status, 'completed');
    assert.equal(m.actors.find((x) => x.id === 'bbb').status, 'completed');
    assert.equal(m.actors.find((x) => x.id === 'vvv').status, 'completed');
    assert.equal(a.segment, '/run-plan');
    assert.equal(a.briefChars, 'Plan: p\nWork package: A'.length);
    assert.equal(a.finalReportChars, 'Status: DONE\nreport body'.length);
    assert.deepEqual(m.human, { prompts: 2, shellCommands: 1, questionsAsked: 0 });
    assert.deepEqual(m.launchesWithoutTranscript, []);
    assert.ok(m.parallelism > 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('analyzeSession: errors, repeats, shared reads and key docs', () => {
  const { dir, file } = fixture();
  try {
    const m = analyzeSession(file);
    const a = m.actors.find((x) => x.id === 'aaa');
    assert.deepEqual(a.errors, { 'hook-block': 1, 'exit-code': 3 });
    assert.deepEqual(a.repeats, [{ command: 'pnpm typecheck', times: 3 }]);
    assert.deepEqual(a.keyDocs, { 'AGENTS.md': ['AGENTS.md'], plan: ['plans/PLAN-01.md'] });
    const shared = m.sharedReads.find((r) => r.path === 'plans/PLAN-01.md');
    assert.deepEqual(shared, { path: 'plans/PLAN-01.md', agents: 3, types: ['implementer', 'plan-verifier'] });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('privacy: no prompt, report or tool-output text in the metrics or the Markdown', () => {
  const { dir, file } = fixture();
  try {
    const m = analyzeSession(file);
    const out = JSON.stringify(m) + renderMarkdown(m);
    for (const secret of ['SECRET REPORT TEXT', 'report body', 'Work package: A', 'agents text', 'nothing to commit', 'yes, commit']) {
      assert.ok(!out.includes(secret), `leaked: ${secret}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('approvalCause: only a decision the user made counts, not rules, the classifier or questions', () => {
  const user = { decision: 'accept', source: 'user_temporary', grantScope: 'once' };
  assert.equal(approvalCause(user, 'Bash'), 'the tool asks by default');
  assert.equal(approvalCause({ ...user, reasonCode: 'unknown' }, 'Bash'), 'the tool asks by default');
  assert.equal(approvalCause({ ...user, reasonCode: 'rule:projectSettings' }, 'Edit'), 'ask rule (projectSettings)');
  assert.equal(approvalCause({ ...user, reasonCode: 'safetyCheck' }, 'Edit'), 'safetyCheck');
  assert.equal(approvalCause({ decision: 'reject', source: 'user_reject' }, 'Bash'), 'the tool asks by default');
  assert.equal(approvalCause(user, 'AskUserQuestion'), null);
  assert.equal(approvalCause({ decision: 'accept', source: 'config', reasonType: 'classifier' }, 'Bash'), null);
  assert.equal(approvalCause({ decision: 'reject', source: 'user_reject', reasonType: 'rule', ruleSource: 'userSettings' }, 'Bash'), null);
  assert.equal(approvalCause(undefined, 'Bash'), null);
});

test('maskCommand: one line, keeps paths, masks secrets, cuts to the limit', () => {
  assert.equal(maskCommand('docker exec db psql\n < /tmp/a/very/long/path/to/some/query/file.sql'), 'docker exec db psql < /tmp/a/very/long/path/to/some/query/file.sql');
  const masked = maskCommand('API_KEY=abc1 GH_TOKEN="d e" curl -H "Authorization: Bearer tok3n" postgres://u:pw@h/db a@b.com sk-ant-abcdefghijkl');
  for (const s of ['abc1', 'd e', 'tok3n', 'pw', 'a@b.com', 'abcdefghijkl']) assert.ok(!masked.includes(s), `${s} in ${masked}`);
  assert.equal(maskCommand('x '.repeat(400)).length, 240);
  assert.equal(maskCommand(undefined), '');
});

test('approval stops: grouped in the Markdown, command text only in --approvals', () => {
  const dir = mkdtempSync(join(tmpdir(), 'retro-'));
  const decided = (r, d) => ({ ...r, permissionDecision: d });
  const ask = { decision: 'accept', source: 'user_temporary', grantScope: 'once' };
  const call = (n, at, name, input, end, d, isError) => [
    ...assistant(`m${n}`, at, [toolUse(`t${n}`, name, input)]), decided(result(end, `t${n}`, 'ok', { isError }), d)];
  const file = writeSession(dir, 'sess-2', [
    ...call(1, '2026-12-16T10:00:00Z', 'mcp__terminal__run_in_terminal', { command: 'docker exec db psql < read.sql' }, '2026-12-16T10:00:30Z', ask),
    ...call(2, '2026-12-16T10:01:00Z', 'mcp__terminal__run_in_terminal', { command: 'docker exec db psql < cancel.sql' }, '2026-12-16T10:01:15Z', { decision: 'reject', source: 'user_reject' }, true),
    ...call(3, '2026-12-16T10:02:00Z', 'Bash', { command: 'ls' }, '2026-12-16T10:02:01Z', { decision: 'accept', source: 'config', reasonType: 'mode' }),
  ], [{
    id: 'ccc', meta: { agentType: 'implementer', toolUseId: 'x' },
    records: call(4, '2026-12-16T10:03:00Z', 'Edit', { file_path: `${CWD}/scripts/dev.sh` }, '2026-12-16T10:03:05Z', { ...ask, reasonCode: 'rule:projectSettings' }),
  }]);
  try {
    const m = analyzeSession(file);
    const md = renderMarkdown(m);
    assert.equal(summarize(m).approvals, 3);
    assert.match(md, /\| main \| mcp__terminal__run_in_terminal \| `docker exec` \| the tool asks by default \| 2 \| 1 \| 45s \|/);
    assert.match(md, /\| implementer \| Edit \| `scripts\/dev\.sh` \| ask rule \(projectSettings\) \| 1 \| 0 \| 5s \|/);
    assert.ok(!(JSON.stringify(m) + md).includes('cancel.sql'));
    const cli = spawnSync(process.execPath, [SCRIPT, file, '--approvals'], { encoding: 'utf8' });
    assert.equal(cli.status, 0, cli.stderr);
    assert.match(cli.stdout, /3 approval stops/);
    assert.match(cli.stdout, /rejected, wait ≤ 15s: docker exec db psql < cancel\.sql/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('approval stops: an older transcript with no decisions is "Not measured", not "None"', () => {
  const { dir, file } = fixture();
  try { assert.match(renderMarkdown(analyzeSession(file)), /Not measured: this transcript has no permission decisions/); } finally { rmSync(dir, { recursive: true, force: true }); }
  const now = { approvals: 2 };
  assert.equal(compareSummaries({}, now).find((r) => r.metric === 'approvals').change, 'n/a');
});

test('summary block round trip and comparison', () => {
  const { dir, file } = fixture();
  try {
    const s = summarize(analyzeSession(file));
    assert.equal(s.agents, 3);
    assert.equal(s.hookBlocks, 1);
    const report = join(dir, 'RETRO.md');
    writeFileSync(report, `# Retro\n\n\`\`\`json retro-summary\n${JSON.stringify(s)}\n\`\`\`\n`);
    const back = readSummaryBlock(report);
    assert.deepEqual(back, s);
    const rows = compareSummaries(back, { ...s, agents: 6 });
    assert.deepEqual(rows.find((r) => r.metric === 'agents'), { metric: 'agents', before: 3, now: 6, change: '100%' });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CLI: Markdown with a summary block, --agent digest, bad input', () => {
  const { dir, file } = fixture();
  try {
    const md = spawnSync(process.execPath, [SCRIPT, file, '--md'], { encoding: 'utf8' });
    assert.equal(md.status, 0, md.stderr);
    assert.match(md.stdout, /### Timeline/);
    assert.match(md.stdout, /```json retro-summary/);
    const dg = spawnSync(process.execPath, [SCRIPT, file, '--agent', 'aaa'], { encoding: 'utf8' });
    assert.equal(dg.status, 0, dg.stderr);
    assert.match(dg.stdout, /Bash cat {2}→ ERROR hook-block: guard: `cat`/);
    assert.ok(!dg.stdout.includes('report body'));
    const fin = spawnSync(process.execPath, [SCRIPT, file, '--agent', 'aaa', '--final'], { encoding: 'utf8' });
    assert.match(fin.stdout, /report body/);
    const bad = spawnSync(process.execPath, [SCRIPT, join(dir, 'nope.jsonl')], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------- several sessions ----------

test('listSessions: numbered, newest start first, empty sessions left out', () => {
  const { dir } = twoSessions();
  try {
    const rows = listSessions([dir, join(dir, 'missing')]);
    assert.deepEqual(rows.map((r) => [r.n, r.id, r.title, r.agents]), [
      [1, 'sess-1', 'Feature X plan', 3],
      [2, 'sess-0', 'Feature X spec', 1],
    ]);
    assert.deepEqual(rows[0].skills, ['run-plan']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('resolveSession: by path, by title (exact, then part), ambiguous title fails', () => {
  const { dir, file, specFile } = twoSessions();
  try {
    assert.equal(resolveSession(file), file);
    assert.equal(resolveSession('feature x spec', dir, [dir]), specFile);
    assert.equal(resolveSession('X plan', dir, [dir]), file);
    assert.throws(() => resolveSession('Feature X', dir, [dir]), /matches 2 sessions/);
    assert.throws(() => resolveSession('nothing like it', dir, [dir]), /session not found/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('defaultProjectDirs: a worktree also searches the main checkout', () => {
  assert.deepEqual(defaultProjectDirs('/r/app'), [projectDirFor('/r/app')]);
  assert.deepEqual(defaultProjectDirs('/r/app/.claude/worktrees/x-1'), [projectDirFor('/r/app/.claude/worktrees/x-1'), projectDirFor('/r/app')]);
});

test('summarizeMany and renderMany: sums, a sessions table and one section per session', () => {
  const { dir, file, specFile } = twoSessions();
  try {
    const ms = [analyzeSession(specFile), analyzeSession(file)];
    const s = summarizeMany(ms);
    assert.deepEqual(s.sessions, ['sess-0', 'sess-1']);
    assert.equal(s.agents, 4);
    assert.equal(s.tokens, summarize(ms[0]).tokens + summarize(ms[1]).tokens);
    assert.deepEqual(s.byType.researcher, { agents: 1, tokens: summarize(ms[0]).byType.researcher.tokens, errors: 0 });
    assert.deepEqual(s.skills, ['plan-spec', 'run-plan']);
    assert.deepEqual(summarizeMany([ms[1]]), summarize(ms[1]));
    const md = renderMany(ms);
    assert.match(md, /### Sessions/);
    assert.match(md, /\| 1 \| `sess-0` \| Feature X spec \|/);
    assert.match(md, /## Session 2 — Feature X plan/);
    assert.match(md, /main \(one per session\) \| 2 \|/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('CLI: --list with --project-dir, two sessions by title, --agent across sessions', () => {
  const { dir } = twoSessions();
  try {
    const list = spawnSync(process.execPath, [SCRIPT, '--list', '--project-dir', dir], { encoding: 'utf8' });
    assert.equal(list.status, 0, list.stderr);
    assert.match(list.stdout, /\| 1 \| `sess-1` \|/);
    const two = spawnSync(process.execPath, [SCRIPT, 'Feature X spec', 'Feature X plan', '--project-dir', dir, '--md'], { encoding: 'utf8' });
    assert.equal(two.status, 0, two.stderr);
    assert.match(two.stdout, /"sessions":\["sess-0","sess-1"\]/);
    const ag = spawnSync(process.execPath, [SCRIPT, 'Feature X spec', 'Feature X plan', '--project-dir', dir, '--agent', 'vvv'], { encoding: 'utf8' });
    assert.equal(ag.status, 0, ag.stderr);
    assert.match(ag.stdout, /# plan-verifier — Verify/);
    const mainTwo = spawnSync(process.execPath, [SCRIPT, 'Feature X spec', 'Feature X plan', '--project-dir', dir, '--agent', 'main'], { encoding: 'utf8' });
    assert.equal(mainTwo.status, 2);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
