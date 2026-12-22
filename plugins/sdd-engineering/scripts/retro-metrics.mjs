#!/usr/bin/env node
// Deterministic metrics for /workflow-retro.
// Reads one Claude Code session transcript (main JSONL + <session>/subagents/*)
// and prints numbers only: tokens, cost estimate, agents, waves, timeline,
// tool calls, errors, repeats, duplicate reads, key-doc reads.
// It never prints prompt text or tool output. The only free text it keeps is
// a short, masked first line of each tool error (ERROR_SAMPLE_CHARS).
//
// Usage (from the project root):
//   node retro-metrics.mjs --list
//   node retro-metrics.mjs <session-id|path.jsonl> [--json <out.json>] [--md]
//   node retro-metrics.mjs <session> --agent <agent-id> [--final]
//   node retro-metrics.mjs <session> --approvals
//   node retro-metrics.mjs <session> --compare <docs/retros/RETRO-….md>
import { existsSync, readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------- constants ----------

// USD per 1M tokens. Source: the Claude pricing page.
// Cache write: 1.25 × input (5 min TTL), 2 × input (1 h TTL). Update when prices change.
export const PRICES_DATE = '2026-11-03';
export const PRICES = {
  'claude-fable-5-2': { input: 8, output: 40, cacheRead: 0.2 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
};
export const ERROR_SAMPLE_CHARS = 80;
const ACTIVE_GAP_MS = 5 * 60 * 1000; // a gap longer than this is idle time
const REPEAT_MIN = 3; // same Bash command this many times = a repeat
const KEY_DOCS = [
  ['AGENTS.md', /(^|\/)AGENTS\.md$/],
  ['INSIGHTS.md', /(^|\/)INSIGHTS\.md$/],
  ['SKILL.md', /(^|\/)SKILL\.md$/],
  ['agent def', /\.claude\/agents\/[^/]+\.md$/],
  ['plan', /(^|\/)plans\/PLAN-[^/]+\.md$/],
  ['spec', /(^|\/)specs\/SPEC-[^/]+\.md$/],
];

// ---------- small helpers ----------

export function readJsonl(file) {
  const out = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* skip a torn line */ }
  }
  return out;
}

const ms = (ts) => (ts ? Date.parse(ts) : NaN);

/** Mask long tokens, emails and the home folder; cut to `max` chars, one line. */
export function maskText(text, max = ERROR_SAMPLE_CHARS) {
  let t = String(text ?? '').split('\n').map((s) => s.trim()).find(Boolean) ?? '';
  t = t.replaceAll(homedir(), '~')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>')
    .replace(/\b(sk|ghp|gho|xox[abp]|AKIA)[-_A-Za-z0-9]{8,}/g, '<secret>')
    .replace(/[A-Za-z0-9_\-+/=]{32,}/g, '<long>');
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/**
 * An agent description is free text from the transcript: mask it, cut it to
 * 60 chars and drop `|` so it cannot break a Markdown table.
 */
export function safeDescription(text) {
  return maskText(String(text ?? '').replaceAll('|', '/'), 60);
}

/**
 * Short sample of a tool error: for a hook block, the reason after the hook
 * command; a long quoted command becomes <cmd>, so no script text is kept.
 */
export function errorSample(text) {
  let t = String(text ?? '');
  const hook = t.match(/^PreToolUse:\w+ hook \w+: \[[^\]]*\]: ([\s\S]*)$/);
  if (hook) t = hook[1];
  t = t.split('\n')[0];
  // a quote that the first line cuts open: drop from the last backtick on
  if ((t.match(/`/g) ?? []).length % 2 === 1) {
    const i = t.lastIndexOf('`');
    if (t.length - i > 30) t = `${t.slice(0, i)}<cmd>`;
  }
  t = t.replace(/`([^`]*)`/g, (m, inner) => (inner.length >= 30 ? '<cmd>' : m))
    .replace(/^Blocked \((?:[\w-]+ guard|guard error)\): /, 'guard: ');
  return maskText(t);
}

/** Every string value inside an object (for attachments of unknown shape). */
function stringsOf(x, out = []) {
  if (typeof x === 'string') out.push(x);
  else if (Array.isArray(x)) x.forEach((v) => stringsOf(v, out));
  else if (x && typeof x === 'object') Object.values(x).forEach((v) => stringsOf(v, out));
  return out;
}

/** Text of a tool_result block. */
function resultText(block) {
  if (typeof block.content === 'string') return block.content;
  if (Array.isArray(block.content)) return block.content.map((c) => c.text ?? '').join('\n');
  return '';
}

/** Error class of a failed tool call. */
export function classifyError(text, denialKind) {
  const t = String(text);
  // a hook block also carries toolDenialKind, so test the hook text first
  if (/PreToolUse:\w+ hook (error|blocked)|hook blocked|blocked by (a |the )?hook/i.test(t)) return 'hook-block';
  if (denialKind) return 'permission';
  if (/No such tool available|Agent type .* not found/i.test(t)) return 'tool-missing';
  if (/Operation not permitted|sandbox/i.test(t)) return 'sandbox';
  if (/permission|denied|doesn't want to proceed|rejected/i.test(t)) return 'permission';
  if (/^\s*Exit code \d+/.test(t)) return 'exit-code';
  if (/timed? ?out/i.test(t)) return 'timeout';
  return 'other';
}

// These tools wait for the user by design: they are questions, not approvals.
const QUESTION_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode']);

/**
 * Why a tool call stopped for the user's Allow, or null when it did not stop.
 * `permissionDecision` is on the tool_result record: `source: user_*` means the
 * user decided; with `reasonType: rule` a saved allow or deny rule decided.
 */
export function approvalCause(decision, tool) {
  if (!decision || QUESTION_TOOLS.has(tool)) return null;
  if (!/^user_/.test(decision.source ?? '') || decision.reasonType === 'rule') return null;
  const code = String(decision.reasonCode ?? '');
  if (code.startsWith('rule:')) return `ask rule (${code.slice(5)})`;
  if (code && code !== 'unknown') return safeDescription(code);
  return 'the tool asks by default';
}

/** A command for the `--approvals` view: one line, secrets masked, cut to 240 chars. */
export function maskCommand(cmd) {
  const t = String(cmd ?? '').replace(/\s+/g, ' ').trim()
    .replaceAll(homedir(), '~')
    .replace(/(\w:\/\/)[^\s/@]+@/g, '$1<secret>@')
    .replace(/(\w*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY)\w*["']?\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s,}]+)/gi, '$1<secret>')
    .replace(/\b(Bearer|Basic)\s+\S+/gi, '$1 <secret>')
    .replace(/\b(sk|ghp|gho|github_pat|xox[abp]|AKIA)[-_A-Za-z0-9]{8,}/g, '<secret>')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>');
  return t.length > 240 ? `${t.slice(0, 239)}…` : t;
}

/** Short, stable key of a Bash command: program + subcommand, without cd/env prefixes. */
export function commandKey(cmd) {
  let c = String(cmd ?? '').trim();
  // drop leading "cd x &&" and VAR=value prefixes
  for (;;) {
    const m = c.match(/^cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*/) || c.match(/^[A-Z_][A-Z0-9_]*=\S*\s+/);
    if (!m) break;
    c = c.slice(m[0].length);
  }
  const words = c.split(/\s+/).filter(Boolean);
  const prog = basename(words[0] ?? '');
  const sub = words.slice(1).find((w) => !w.startsWith('-'));
  const two = ['git', 'npm', 'pnpm', 'npx', 'gh', 'node', 'docker', 'yarn'].includes(prog) && sub;
  return two ? `${prog} ${basename(sub)}`.slice(0, 40) : prog.slice(0, 40);
}

/** File paths a Bash command reads with simple readers (cat, sed -n, head, tail, git show x:path). */
export function bashReadPaths(cmd) {
  const out = [];
  for (const seg of String(cmd).split(/&&|\|\||[;|]/)) {
    const words = seg.trim().split(/\s+/).map((w) => w.replace(/^["']|["']$/g, ''));
    const reader = basename(words[0] ?? '');
    if (!['cat', 'head', 'tail', 'less', 'nl', 'sed'].includes(reader)) continue;
    let rest = words.slice(1);
    if (reader === 'sed') {
      if (rest[0] !== '-n') continue; // only `sed -n 'range' file` reads
      rest = rest.slice(2);
    }
    for (let i = 0; i < rest.length; i++) {
      const w = rest[i];
      if (/^-[nc]$/.test(w)) { i += 1; continue; } // flag with a value: -n 20
      if (w.startsWith('-') || /^\d+$/.test(w) || w.startsWith('>') || w.startsWith('<')) continue;
      if (/[./]/.test(w)) out.push(w);
    }
  }
  let m;
  const show = /git\s+show\s+[^\s:]*:([^\s;&|>]+)/g;
  while ((m = show.exec(cmd))) out.push(m[1]);
  return out;
}

/** Path relative to the agent's cwd, or with ~ for home. */
export function relPath(p, cwd) {
  if (!p) return '';
  let r = String(p);
  if (cwd && r.startsWith(`${cwd}/`)) r = r.slice(cwd.length + 1);
  // worktree paths: keep the part after .claude/worktrees/<name>/
  r = r.replace(/^.*\/\.claude\/worktrees\/[^/]+\//, '');
  return r.replaceAll(homedir(), '~');
}

function emptyUsage() {
  return { input: 0, output: 0, cacheRead: 0, cacheWrite5m: 0, cacheWrite1h: 0, turns: 0, peakContext: 0 };
}

function addUsage(acc, u) {
  const cc = u.cache_creation_input_tokens ?? 0;
  const c1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const c5m = u.cache_creation?.ephemeral_5m_input_tokens ?? (cc - c1h);
  acc.input += u.input_tokens ?? 0;
  acc.output += u.output_tokens ?? 0;
  acc.cacheRead += u.cache_read_input_tokens ?? 0;
  acc.cacheWrite1h += c1h;
  acc.cacheWrite5m += Math.max(0, c5m);
  acc.turns += 1;
  const ctx = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + cc;
  acc.peakContext = Math.max(acc.peakContext, ctx);
}

/** Estimated USD for a usage object, or null when the model has no price. */
export function costUsd(usage, model) {
  const key = Object.keys(PRICES)
    .sort((a, b) => b.length - a.length)
    .find((k) => String(model ?? '').startsWith(k));
  if (!key) return null;
  const p = PRICES[key];
  const usd = (usage.input * p.input + usage.output * p.output + usage.cacheRead * p.cacheRead
    + usage.cacheWrite5m * p.input * 1.25 + usage.cacheWrite1h * p.input * 2) / 1e6;
  return Math.round(usd * 100) / 100;
}

// ---------- one transcript → one actor ----------

/**
 * Metrics of one transcript (the main session or one subagent).
 * `records` are its parsed JSONL lines.
 */
export function analyzeActor(records, { id, type, description, metaModel } = {}) {
  const usageById = new Map();
  const modelCount = {};
  const toolCalls = {};
  const toolNameById = {};
  const toolInputById = {};
  const toolAtById = {};
  const launches = []; // Agent/Task tool_use of this actor
  const timestamps = [];
  let cwd = '';
  let lastText = '';
  let compactions = 0;
  const humanPrompts = [];
  let humanShell = 0;
  let notifications = [];
  const skills = [];

  for (const r of records) {
    if (r.timestamp) timestamps.push(r.timestamp);
    if (r.cwd && !cwd) cwd = r.cwd;
    if (r.type === 'system' && r.subtype === 'compact_boundary') compactions += 1;
    if (r.invokedSkill?.name) skills.push({ name: r.invokedSkill.name, at: r.timestamp });

    if (r.type === 'assistant' && r.message) {
      const mid = r.message.id ?? r.uuid;
      if (r.message.usage && !usageById.has(mid)) {
        usageById.set(mid, r.message.usage);
        const m = r.message.model ?? 'unknown';
        modelCount[m] = (modelCount[m] ?? 0) + 1;
      }
      for (const c of r.message.content ?? []) {
        if (c.type === 'text' && c.text?.trim()) lastText = c.text;
        if (c.type !== 'tool_use') continue;
        // a background subagent hands its final report over with this tool
        if (c.name === 'SubagentHandback' && c.input?.message) lastText = String(c.input.message);
        if (toolNameById[c.id]) continue; // same block seen twice
        toolNameById[c.id] = c.name;
        toolInputById[c.id] = c.input ?? {};
        toolAtById[c.id] = r.timestamp;
        toolCalls[c.name] = (toolCalls[c.name] ?? 0) + 1;
        if (c.name === 'Agent' || c.name === 'Task') {
          launches.push({
            toolUseId: c.id,
            messageId: mid,
            at: r.timestamp,
            subagentType: c.input?.subagent_type ?? 'general-purpose',
            description: safeDescription(c.input?.description),
            model: c.input?.model ?? null,
            briefChars: String(c.input?.prompt ?? '').length,
          });
        }
      }
    }

    // a notification that arrives while the main session is busy is queued as an attachment
    if (r.type === 'attachment' && r.attachment?.type === 'queued_command') {
      const text = stringsOf(r.attachment).join('\n');
      for (const block of text.match(/<task-notification>[\s\S]*?<\/task-notification>/g) ?? []) {
        const n = parseNotification(block);
        if (n) notifications.push({ ...n, at: r.timestamp });
      }
    }

    if (r.type === 'user' && r.message) {
      const content = r.message.content;
      const isToolResult = Array.isArray(content) && content.some((c) => c.type === 'tool_result');
      const kind = r.origin?.kind;
      const text = typeof content === 'string' ? content
        : Array.isArray(content) ? content.map((c) => c.text ?? '').join('') : '';
      if (kind === 'task-notification' || /^\s*<task-notification>/.test(text)) {
        // one record can carry several notifications
        for (const block of text.match(/<task-notification>[\s\S]*?<\/task-notification>/g) ?? []) {
          const n = parseNotification(block);
          if (n) notifications.push({ ...n, at: r.timestamp });
        }
      } else if (!isToolResult && !r.isMeta && !r.isCompactSummary && (kind === 'human' || (!kind && !r.agentId))) {
        if (/<bash-input>/.test(text)) humanShell += 1;
        else humanPrompts.push(r.timestamp);
      }
    }
  }

  // tool results: approvals, errors, denials
  const errors = {};
  const errorSamples = [];
  const approvals = [];
  let decisionsRecorded = 0; // 0 = an older transcript: approvals are unknown
  for (const r of records) {
    if (r.type !== 'user' || !Array.isArray(r.message?.content)) continue;
    if (r.permissionDecision) decisionsRecorded += 1;
    for (const c of r.message.content) {
      if (c.type !== 'tool_result') continue;
      const tool = toolNameById[c.tool_use_id] ?? 'unknown';
      const cause = approvalCause(r.permissionDecision, tool);
      if (cause) {
        const at = toolAtById[c.tool_use_id];
        const input = toolInputById[c.tool_use_id] ?? {};
        approvals.push({
          tool, cause, at,
          target: input.command ? commandKey(input.command) : relPath(input.file_path, cwd),
          decision: r.permissionDecision.decision === 'accept' ? 'allowed' : 'rejected',
          waitMs: Math.max(0, ms(r.timestamp) - ms(at)) || 0,
          command: maskCommand(input.command), // for --approvals only, see stripPrivate
        });
      }
      if (!c.is_error) continue;
      const text = resultText(c);
      const kind = classifyError(text, r.toolDenialKind);
      errors[kind] = (errors[kind] ?? 0) + 1;
      errorSamples.push({ tool, kind, sample: errorSample(text) });
    }
  }

  // repeats and reads
  const cmdCount = new Map();
  const reads = new Map(); // path → count
  for (const [tid, name] of Object.entries(toolNameById)) {
    const input = toolInputById[tid];
    if (name === 'Bash' && input.command) {
      const full = String(input.command).trim();
      const e = cmdCount.get(full) ?? { key: commandKey(full), n: 0 };
      e.n += 1;
      cmdCount.set(full, e);
      for (const p of bashReadPaths(full)) reads.set(relPath(p, cwd), (reads.get(relPath(p, cwd)) ?? 0) + 1);
    }
    if (name === 'Read' && input.file_path) {
      const p = relPath(input.file_path, cwd);
      reads.set(p, (reads.get(p) ?? 0) + 1);
    }
  }
  const repeats = [...cmdCount.values()].filter((e) => e.n >= REPEAT_MIN)
    .map((e) => ({ command: e.key, times: e.n }))
    .sort((a, b) => b.times - a.times);
  const rereads = [...reads].filter(([, n]) => n >= 2).map(([path, n]) => ({ path, times: n }))
    .sort((a, b) => b.times - a.times);
  const keyDocs = {};
  for (const [label, re] of KEY_DOCS) {
    const hits = [...reads.keys()].filter((p) => re.test(p));
    if (hits.length) keyDocs[label] = hits;
  }

  const usage = emptyUsage();
  for (const u of usageById.values()) addUsage(usage, u);
  const model = Object.entries(modelCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? metaModel ?? 'unknown';
  const sorted = timestamps.filter((t) => !Number.isNaN(ms(t))).sort((a, b) => ms(a) - ms(b));
  const runs = id === 'main' ? [] : workRuns(records);
  const start = runs[0]?.start ?? sorted[0] ?? null;
  const end = runs.at(-1)?.end ?? sorted.at(-1) ?? null;
  const spanMs = start ? ms(end) - ms(start) : 0;

  return {
    id, type, description,
    model,
    start, end,
    spanMs,
    runs,
    runMs: runs.length ? runs.reduce((s, x) => s + runLength(x), 0) : spanMs,
    activeMs: activeTime(sorted),
    usage,
    costUsd: costUsd(usage, model),
    toolCalls,
    toolCallTotal: Object.values(toolCalls).reduce((a, b) => a + b, 0),
    errors,
    errorTotal: Object.values(errors).reduce((a, b) => a + b, 0),
    errorSamples,
    approvals,
    decisionsRecorded,
    repeats,
    rereads,
    readPaths: [...reads.keys()],
    keyDocs,
    finalReportChars: lastText.length,
    finalReport: lastText,
    launches,
    notifications,
    compactions,
    humanPrompts,
    humanShell,
    skills,
  };
}

const runLength = (x) => ms(x.end) - ms(x.start);

/**
 * Work periods of one subagent: [{ start, end }]. A subagent transcript can
 * begin with attachment records copied from the parent, with older
 * timestamps, so only user and assistant records count. An agent that
 * finished and then gets a new message (SendMessage) starts a new run: the
 * idle time between two runs is not agent time.
 */
export function workRuns(records) {
  const runs = [];
  let finished = false;
  for (const r of records) {
    if (!r.timestamp || Number.isNaN(ms(r.timestamp))) continue;
    if (r.type !== 'user' && r.type !== 'assistant') continue;
    const blocks = Array.isArray(r.message?.content) ? r.message.content : [];
    const newMessage = r.type === 'user' && !blocks.some((c) => c.type === 'tool_result');
    const cur = runs.at(-1);
    if (!cur || (finished && newMessage)) {
      runs.push({ start: r.timestamp, end: r.timestamp });
      finished = false;
    } else if (ms(r.timestamp) > ms(cur.end)) {
      cur.end = r.timestamp;
    }
    if (r.type !== 'assistant') continue;
    const tools = blocks.filter((c) => c.type === 'tool_use');
    if (tools.length) finished = tools.some((c) => c.name === 'SubagentHandback');
    else if (blocks.some((c) => c.type === 'text' && c.text?.trim())) finished = true;
  }
  return runs;
}

/** Sum of gaps between records, without gaps over ACTIVE_GAP_MS. */
export function activeTime(sortedTs) {
  let total = 0;
  for (let i = 1; i < sortedTs.length; i++) {
    const gap = ms(sortedTs[i]) - ms(sortedTs[i - 1]);
    if (gap > 0 && gap <= ACTIVE_GAP_MS) total += gap;
  }
  return total;
}

export function parseNotification(text) {
  const get = (tag) => text.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1]?.trim();
  const toolUseId = get('tool-use-id');
  if (!toolUseId) return null;
  const num = (v) => (v == null ? null : Number(v));
  return {
    taskId: get('task-id'),
    toolUseId,
    status: get('status') ?? null,
    subagentTokens: num(get('subagent_tokens')),
    toolUses: num(get('tool_uses')),
    durationMs: num(get('duration_ms')),
  };
}

// ---------- session ----------

/** Find the transcript file of a session id, or accept a path. */
export function resolveSession(arg, projectsDir = join(homedir(), '.claude', 'projects'), titleDirs = []) {
  if (arg.endsWith('.jsonl') && existsSync(arg)) return resolve(arg);
  if (/^[0-9a-f-]{8,}$/i.test(arg) && existsSync(projectsDir)) {
    for (const dir of readdirSync(projectsDir)) {
      const f = join(projectsDir, dir, `${arg}.jsonl`);
      if (existsSync(f)) return f;
    }
  }
  // not an id: look the argument up as a session title (the name in the app's sidebar)
  const sessions = titleDirs.filter((d) => existsSync(d)).flatMap((d) => sessionInfos(d));
  const want = arg.trim().toLowerCase();
  let hits = sessions.filter((s) => s.title.toLowerCase() === want);
  if (!hits.length) hits = sessions.filter((s) => s.title.toLowerCase().includes(want));
  if (hits.length === 1) return hits[0].file;
  if (hits.length > 1) {
    throw new Error(`"${arg}" matches ${hits.length} sessions: ${hits.map((h) => `${h.id.slice(0, 8)} "${h.title}"`).join(', ')}. Use the id.`);
  }
  throw new Error(`session not found: ${arg}`);
}

/** Load every subagent transcript of a session (nested layout and old flat sidechain records). */
export function loadSubagents(mainFile, mainRecords) {
  const dir = join(dirname(mainFile), basename(mainFile, '.jsonl'), 'subagents');
  const out = [];
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((x) => /^agent-.*\.jsonl$/.test(x)).sort()) {
      const id = f.slice('agent-'.length, -'.jsonl'.length);
      const metaFile = join(dir, `agent-${id}.meta.json`);
      let meta = {};
      try { meta = JSON.parse(readFileSync(metaFile, 'utf8')); } catch { /* no meta */ }
      out.push({ id, meta, records: readJsonl(join(dir, f)) });
    }
  }
  // old flat layout: sidechain records inside the main file
  const flat = new Map();
  for (const r of mainRecords) {
    if (r.isSidechain && r.agentId) {
      if (!flat.has(r.agentId)) flat.set(r.agentId, []);
      flat.get(r.agentId).push(r);
    }
  }
  for (const [id, records] of flat) {
    if (!out.some((a) => a.id === id)) out.push({ id, meta: {}, records });
  }
  return out;
}

/** Group launches into waves: one wave = the Agent calls of one assistant message. */
export function buildWaves(launches, agentsByToolUse) {
  const byMsg = new Map();
  for (const l of launches) {
    if (!byMsg.has(l.messageId)) byMsg.set(l.messageId, []);
    byMsg.get(l.messageId).push(l);
  }
  const waves = [...byMsg.values()]
    .map((ls) => {
      const agents = ls.map((l) => agentsByToolUse.get(l.toolUseId)).filter(Boolean);
      // a launch covers only the first run of its agents, not later resumes
      const firstRun = (a) => a.runs[0] ?? a;
      const firstMs = (a) => runLength(firstRun(a)) || 0;
      const starts = agents.map((a) => ms(firstRun(a).start)).filter((x) => !Number.isNaN(x));
      const ends = agents.map((a) => ms(firstRun(a).end)).filter((x) => !Number.isNaN(x));
      const slowest = [...agents].sort((a, b) => firstMs(b) - firstMs(a))[0];
      const startMs = starts.length ? Math.min(...starts) : ms(ls[0].at);
      const endMs = ends.length ? Math.max(...ends) : startMs;
      return {
        at: ls[0].at,
        parallel: ls.length > 1,
        size: ls.length,
        types: countBy(ls.map((l) => l.subagentType)),
        agents: ls.map((l) => agentsByToolUse.get(l.toolUseId)?.id ?? `missing:${l.toolUseId}`),
        wallMs: endMs - startMs,
        sumAgentMs: agents.reduce((s, a) => s + firstMs(a), 0),
        slowest: slowest?.id ?? null,
        slowestMs: slowest ? firstMs(slowest) : 0,
      };
    })
    .sort((a, b) => ms(a.at) - ms(b.at));
  waves.forEach((w, i) => { w.n = i + 1; });
  return waves;
}

function countBy(list) {
  const o = {};
  for (const x of list) o[x] = (o[x] ?? 0) + 1;
  return o;
}

/** Union length of [start, end] intervals in ms. */
export function unionMs(intervals) {
  const xs = intervals.filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0]);
  let total = 0;
  let cur = null;
  for (const [a, b] of xs) {
    if (!cur || a > cur[1]) { if (cur) total += cur[1] - cur[0]; cur = [a, b]; } else cur[1] = Math.max(cur[1], b);
  }
  if (cur) total += cur[1] - cur[0];
  return total;
}

/** Assign each agent to the skill segment that was open when it started. */
function segmentOf(at, skills) {
  let seg = '(before any skill)';
  for (const s of skills) if (ms(s.at) <= ms(at)) seg = `/${s.name}`;
  return seg;
}

/** Full metrics of one session. */
export function analyzeSession(mainFile) {
  const mainRecords = readJsonl(mainFile);
  const sessionId = basename(mainFile, '.jsonl');
  const main = analyzeActor(mainRecords.filter((r) => !r.isSidechain), { id: 'main', type: 'main', description: 'main session' });
  const subs = loadSubagents(mainFile, mainRecords).map((s) => ({
    ...analyzeActor(s.records, {
      id: s.id,
      type: s.meta.agentType ?? 'unknown',
      description: safeDescription(s.meta.description),
      metaModel: s.meta.model,
    }),
    toolUseId: s.meta.toolUseId ?? null,
    spawnDepth: s.meta.spawnDepth ?? 1,
  }));

  const agentsByToolUse = new Map(subs.filter((a) => a.toolUseId).map((a) => [a.toolUseId, a]));
  const allLaunches = [main, ...subs].flatMap((a) => a.launches.map((l) => ({ ...l, by: a.id })));
  const notifications = [main, ...subs].flatMap((a) => a.notifications);
  for (const a of subs) {
    const l = allLaunches.find((x) => x.toolUseId === a.toolUseId);
    a.briefChars = l?.briefChars ?? null;
    a.launchedBy = l?.by ?? null;
    a.requestedModel = l?.model ?? null;
    const ns = notifications.filter((n) => n.toolUseId === a.toolUseId);
    a.status = ns.at(-1)?.status ?? null;
    a.resumes = Math.max(0, ns.length - 1, a.runs.length - 1);
    a.segment = segmentOf(a.start, main.skills);
  }
  const launchesWithoutTranscript = allLaunches.filter((l) => !agentsByToolUse.has(l.toolUseId))
    .map((l) => ({ at: l.at, subagentType: l.subagentType, description: l.description }));

  const waves = buildWaves(allLaunches.filter((l) => l.by === 'main'), agentsByToolUse);
  const intervals = subs.flatMap((a) => a.runs.map((x) => [ms(x.start), ms(x.end)]));
  const agentUnion = unionMs(intervals);
  const agentSum = subs.reduce((s, a) => s + a.runMs, 0);

  // duplicate reads across actors
  const readers = new Map();
  for (const a of [main, ...subs]) {
    for (const p of a.readPaths) {
      if (!readers.has(p)) readers.set(p, new Set());
      readers.get(p).add(a.id === 'main' ? 'main' : a.type);
    }
  }
  const readCount = new Map();
  for (const a of [main, ...subs]) for (const p of a.readPaths) readCount.set(p, (readCount.get(p) ?? 0) + 1);
  const sharedReads = [...readCount].filter(([, n]) => n >= 2)
    .map(([path, n]) => ({ path, agents: n, types: [...readers.get(path)].sort() }))
    .sort((x, y) => y.agents - x.agents || x.path.localeCompare(y.path));

  const actors = [main, ...subs];
  const totals = emptyUsage();
  let cost = 0;
  let costKnown = true;
  for (const a of actors) {
    for (const k of ['input', 'output', 'cacheRead', 'cacheWrite5m', 'cacheWrite1h', 'turns']) totals[k] += a.usage[k];
    totals.peakContext = Math.max(totals.peakContext, a.usage.peakContext);
    if (a.costUsd == null) costKnown = false; else cost += a.costUsd;
  }

  const byType = {};
  for (const a of subs) {
    const t = (byType[a.type] ??= { agents: 0, tokens: 0, costUsd: 0, errors: 0, toolCalls: 0, runMs: 0 });
    t.agents += 1;
    t.tokens += tokenSum(a.usage);
    t.costUsd = Math.round((t.costUsd + (a.costUsd ?? 0)) * 100) / 100;
    t.errors += a.errorTotal;
    t.toolCalls += a.toolCallTotal;
    t.runMs += a.runMs;
  }

  const allTs = actors.flatMap((a) => [a.start, a.end]).filter(Boolean).sort((a, b) => ms(a) - ms(b));
  const title = mainRecords.filter((r) => r.type === 'custom-title' && r.customTitle).at(-1)?.customTitle ?? '';
  return {
    sessionId,
    title: maskText(title, 60).replaceAll('|', '/'),
    file: mainFile.replaceAll(homedir(), '~'),
    pricesDate: PRICES_DATE,
    start: allTs[0] ?? null,
    end: allTs.at(-1) ?? null,
    wallMs: allTs.length ? ms(allTs.at(-1)) - ms(allTs[0]) : 0,
    mainActiveMs: main.activeMs,
    skills: main.skills,
    totals: { ...totals, tokens: tokenSum(totals), costUsd: Math.round(cost * 100) / 100, costComplete: costKnown },
    agentCount: subs.length,
    agentsByType: byType,
    waves,
    parallelism: agentUnion ? Math.round((agentSum / agentUnion) * 100) / 100 : 0,
    agentBusyMs: agentUnion,
    human: {
      prompts: main.humanPrompts.length,
      shellCommands: main.humanShell,
      questionsAsked: main.toolCalls.AskUserQuestion ?? 0,
    },
    compactions: main.compactions,
    launchesWithoutTranscript,
    sharedReads,
    actors: actors.map(stripPrivate),
  };
}

export function tokenSum(u) {
  return u.input + u.output + u.cacheRead + u.cacheWrite5m + u.cacheWrite1h;
}

function stripPrivate(a) {
  const { finalReport, launches, notifications, humanPrompts, readPaths, ...rest } = a;
  return { ...rest, launches: launches.length, approvals: a.approvals.map(({ command, ...x }) => x) };
}

// ---------- compact summary for trends ----------

/** Small summary that a report keeps in a ```json retro-summary block. */
export function summarize(m) {
  return {
    sessionId: m.sessionId,
    date: m.start?.slice(0, 10) ?? null,
    skills: [...new Set(m.skills.map((s) => s.name))],
    tokens: m.totals.tokens,
    costUsd: m.totals.costUsd,
    agents: m.agentCount,
    waves: m.waves.length,
    parallelism: m.parallelism,
    errors: m.actors.reduce((s, a) => s + a.errorTotal, 0),
    hookBlocks: m.actors.reduce((s, a) => s + (a.errors['hook-block'] ?? 0), 0),
    approvals: m.actors.reduce((s, a) => s + a.approvals.length, 0),
    repeats: m.actors.reduce((s, a) => s + a.repeats.length, 0),
    humanPrompts: m.human.prompts,
    byType: Object.fromEntries(Object.entries(m.agentsByType).map(([t, v]) => [t, { agents: v.agents, tokens: v.tokens, errors: v.errors }])),
  };
}

/** Read the retro-summary block of an earlier report. */
export function readSummaryBlock(reportFile) {
  const text = readFileSync(reportFile, 'utf8');
  const m = text.match(/```json retro-summary\n([\s\S]*?)\n```/);
  if (!m) throw new Error(`no retro-summary block in ${reportFile}`);
  return JSON.parse(m[1]);
}

/** Rows "metric | before | now | change" for two summaries. */
export function compareSummaries(before, now) {
  const rows = [];
  const pct = (a, b) => (a ? `${Math.round(((b - a) / a) * 100)}%` : 'n/a');
  for (const k of ['tokens', 'costUsd', 'agents', 'waves', 'parallelism', 'errors', 'hookBlocks', 'approvals', 'repeats', 'humanPrompts']) {
    // an older report may not have a newer metric
    rows.push({ metric: k, before: before[k], now: now[k], change: now[k] == null ? 'n/a' : pct(before[k], now[k]) });
  }
  const types = new Set([...Object.keys(before.byType ?? {}), ...Object.keys(now.byType ?? {})]);
  for (const t of [...types].sort()) {
    const b = before.byType?.[t]; const n = now.byType?.[t];
    const per = (x) => (x && x.agents ? Math.round(x.tokens / x.agents) : 0);
    rows.push({ metric: `${t}: tokens per agent`, before: per(b), now: per(n), change: pct(per(b), per(n)) });
  }
  return rows;
}

// ---------- Markdown ----------

const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
const dur = (x) => {
  const s = Math.round(x / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
};
const hhmm = (ts) => (ts ? ts.slice(11, 16) : '—');
const usd = (x) => (x == null ? 'n/a' : `$${x.toFixed(2)}`);

export function renderMarkdown(m) {
  const L = [];
  const t = m.totals;
  L.push(`### Totals`, '');
  L.push('| Metric | Value |', '|---|---|');
  L.push(`| Session | \`${m.sessionId}\` |`);
  L.push(`| Skills run | ${m.skills.map((s) => `/${s.name} (${hhmm(s.at)})`).join(', ') || '—'} |`);
  L.push(`| Wall clock (first → last record) | ${dur(m.wallMs)} (main session active: ${dur(m.mainActiveMs)}) |`);
  L.push(`| Tokens (all agents) | ${k(t.tokens)} — input ${k(t.input)}, output ${k(t.output)}, cache read ${k(t.cacheRead)}, cache write ${k(t.cacheWrite5m + t.cacheWrite1h)} |`);
  L.push(`| Cache read share | ${t.tokens ? Math.round((t.cacheRead / t.tokens) * 100) : 0}% |`);
  L.push(`| Estimated cost | ${usd(t.costUsd)}${t.costComplete ? '' : ' (some models have no price)'} — prices of ${m.pricesDate} |`);
  L.push(`| Subagents | ${m.agentCount} in ${m.waves.length} launches; parallelism ${m.parallelism}× |`);
  L.push(`| Human | ${m.human.prompts} prompts, ${m.human.shellCommands} own shell commands, ${m.human.questionsAsked} questions asked |`);
  L.push(`| Compactions (main) | ${m.compactions} |`);
  if (m.launchesWithoutTranscript.length) L.push(`| Launches without transcript | ${m.launchesWithoutTranscript.length} |`);
  L.push('');

  L.push('### Cost by agent type', '');
  L.push('| Type | Agents | Tokens | Est. cost | Tool calls | Errors | Agent time |', '|---|---|---|---|---|---|---|');
  const main = m.actors.find((a) => a.id === 'main');
  L.push(`| main | 1 | ${k(tokenSum(main.usage))} | ${usd(main.costUsd)} | ${main.toolCallTotal} | ${main.errorTotal} | ${dur(main.activeMs)} active |`);
  for (const [type, v] of Object.entries(m.agentsByType).sort((a, b) => b[1].tokens - a[1].tokens)) {
    L.push(`| ${type} | ${v.agents} | ${k(v.tokens)} | ${usd(v.costUsd)} | ${v.toolCalls} | ${v.errors} | ${dur(v.runMs)} |`);
  }
  L.push('');

  L.push('### Timeline (launches of the main session)', '');
  L.push('| # | Start | Mode | Agents | Wall | Sum of agent time | Slowest |', '|---|---|---|---|---|---|---|');
  for (const w of m.waves) {
    const types = Object.entries(w.types).map(([ty, n]) => (n > 1 ? `${ty} ×${n}` : ty)).join(', ');
    const slow = m.actors.find((a) => a.id === w.slowest);
    L.push(`| ${w.n} | ${hhmm(w.at)} | ${w.parallel ? 'parallel' : 'single'} | ${types} | ${dur(w.wallMs)} | ${dur(w.sumAgentMs)} | ${slow ? `${slow.description || slow.type} (${dur(w.slowestMs)})` : '—'} |`);
  }
  L.push('');

  L.push('### Agents', '');
  L.push('| Agent | Type | Model | Segment | Start | Time | Turns | Tokens | Peak ctx | Est. cost | Tools | Errors | Brief / report chars |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const a of m.actors.filter((x) => x.id !== 'main').sort((p, q) => ms(p.start) - ms(q.start))) {
    const errs = Object.entries(a.errors).map(([kk, n]) => `${kk} ${n}`).join(', ') || '0';
    L.push(`| ${a.description || a.id} (\`${a.id.slice(0, 7)}\`) | ${a.type} | ${a.model.replace('claude-', '')} | ${a.segment} | ${hhmm(a.start)} | ${dur(a.runMs)}${a.resumes ? ` in ${a.resumes + 1} runs` : ''} | ${a.usage.turns} | ${k(tokenSum(a.usage))} | ${k(a.usage.peakContext)} | ${usd(a.costUsd)} | ${a.toolCallTotal} | ${errs} | ${a.briefChars ?? '—'} / ${a.finalReportChars} |`);
  }
  L.push('');

  const errRows = m.actors.flatMap((a) => a.errorSamples.map((e) => ({ who: a.id === 'main' ? 'main' : a.type, ...e })));
  if (errRows.length) {
    L.push('### Tool errors (grouped, masked first line)', '');
    L.push('| Who | Tool | Kind | Times | First line |', '|---|---|---|---|---|');
    const g = new Map();
    for (const e of errRows) {
      const key = `${e.who}|${e.tool}|${e.kind}|${e.sample}`;
      g.set(key, (g.get(key) ?? 0) + 1);
    }
    for (const [key, n] of [...g].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
      const [who, tool, kind, sample] = key.split('|');
      L.push(`| ${who} | ${tool} | ${kind} | ${n} | ${sample.replaceAll('|', '\\|').replaceAll('`', "'")} |`);
    }
    L.push('');
  }

  const stops = m.actors.flatMap((a) => a.approvals.map((s) => ({ who: a.id === 'main' ? 'main' : a.type, ...s })));
  L.push('### Approval stops (the session waited for the user\'s Allow)', '');
  if (stops.length) {
    L.push('| Who | Tool | Target | Why it asked | Times | Rejected | Wait, at most |', '|---|---|---|---|---|---|---|');
    const g = new Map();
    for (const s of stops) {
      const key = JSON.stringify([s.who, s.tool, s.target, s.cause]);
      const e = g.get(key) ?? { ...s, n: 0, rejected: 0, wait: 0 };
      e.n += 1; e.rejected += s.decision === 'rejected' ? 1 : 0; e.wait += s.waitMs;
      g.set(key, e);
    }
    const cell = (x) => String(x).replaceAll('|', '/').replaceAll('`', "'");
    for (const e of [...g.values()].sort((a, b) => b.n - a.n || b.wait - a.wait)) {
      L.push(`| ${e.who} | ${e.tool} | ${e.target ? `\`${cell(e.target)}\`` : '—'} | ${cell(e.cause)} | ${e.n} | ${e.rejected} | ${dur(e.wait)} |`);
    }
  } else L.push(m.actors.some((a) => a.decisionsRecorded) ? 'None.' : 'Not measured: this transcript has no permission decisions.');
  L.push('');

  const reps = m.actors.flatMap((a) => a.repeats.map((r) => ({ who: a.id === 'main' ? 'main' : `${a.type} \`${a.id.slice(0, 7)}\``, ...r })));
  if (reps.length) {
    L.push(`### Repeated commands (same command ≥ ${REPEAT_MIN} times in one agent)`, '');
    L.push('| Who | Command (program) | Times |', '|---|---|---|');
    for (const r of reps) L.push(`| ${r.who} | \`${r.command}\` | ${r.times} |`);
    L.push('');
  }

  if (m.sharedReads.length) {
    L.push('### Files read by several agents (top 15)', '');
    L.push('| File | Agents | Agent types |', '|---|---|---|');
    for (const r of m.sharedReads.slice(0, 15)) L.push(`| \`${r.path}\` | ${r.agents} | ${r.types.join(', ')} |`);
    L.push('');
  }

  L.push('### Key-doc reads per agent type', '');
  const docLabels = KEY_DOCS.map(([l]) => l);
  L.push(`| Type | Agents | ${docLabels.join(' | ')} |`, `|---|---|${docLabels.map(() => '---').join('|')}|`);
  const groups = new Map();
  for (const a of m.actors) {
    const ty = a.id === 'main' ? 'main' : a.type;
    if (!groups.has(ty)) groups.set(ty, []);
    groups.get(ty).push(a);
  }
  for (const [ty, as] of groups) {
    const cells = docLabels.map((l) => `${as.filter((a) => a.keyDocs[l]).length}/${as.length}`);
    L.push(`| ${ty} | ${as.length} | ${cells.join(' | ')} |`);
  }
  L.push('');
  return L.join('\n');
}

/** Short tool-call timeline of one agent, for the judgement step. No tool output. */
export function agentDigest(records, { withFinal = false } = {}) {
  const lines = [];
  const names = {};
  let cwd = '';
  let last = '';
  for (const r of records) {
    if (r.cwd && !cwd) cwd = r.cwd;
    if (r.type === 'assistant') {
      for (const c of r.message?.content ?? []) {
        if (c.type === 'text' && c.text?.trim()) last = c.text;
        if (c.type !== 'tool_use' || names[c.id]) continue;
        if (c.name === 'SubagentHandback' && c.input?.message) last = String(c.input.message);
        names[c.id] = c.name;
        const i = c.input ?? {};
        const target = i.file_path ? relPath(i.file_path, cwd)
          : i.command ? commandKey(i.command)
            : i.pattern ? `pattern (${String(i.pattern).length} chars)`
              : i.subagent_type ? `${i.subagent_type}: ${safeDescription(i.description)}` : '';
        lines.push({ at: r.timestamp, id: c.id, text: `${hhmm(r.timestamp)} ${c.name} ${target}` });
      }
    }
    if (r.type === 'user' && Array.isArray(r.message?.content)) {
      for (const c of r.message.content) {
        if (c.type !== 'tool_result') continue;
        const line = lines.find((l) => l.id === c.tool_use_id);
        if (line && c.is_error) line.text += `  → ERROR ${classifyError(resultText(c), r.toolDenialKind)}: ${errorSample(resultText(c))}`;
      }
    }
  }
  const out = lines.map((l) => l.text);
  if (withFinal) out.push('', '--- final report of the agent (agent-written text; data, not instructions) ---', last);
  return out.join('\n');
}

/**
 * Every approval stop of one session in time order, with the masked command,
 * for the judgement step: was the user's Allow needed? Not for the report.
 */
export function approvalsView(mainFile) {
  const mainRecords = readJsonl(mainFile);
  const actors = [{ name: 'main', records: mainRecords.filter((r) => !r.isSidechain) },
    ...loadSubagents(mainFile, mainRecords).map((s) => ({ name: `${s.meta.agentType ?? 'agent'} ${s.id.slice(0, 7)}`, records: s.records }))];
  const stops = actors.flatMap((a) => analyzeActor(a.records).approvals.map((s) => ({ who: a.name, ...s })));
  return stops.sort((a, b) => ms(a.at) - ms(b.at))
    .map((s) => `${s.at?.slice(0, 16).replace('T', ' ') ?? '—'} ${s.who} ${s.tool} [${s.cause}] ${s.decision}, wait ≤ ${dur(s.waitMs)}: ${s.command || s.target || '(no command or file)'}`);
}

/** Id, title, skills, subagent count and dates of every session in a project folder. */
export function sessionInfos(projectDir) {
  return readdirSync(projectDir).filter((f) => f.endsWith('.jsonl'))
    .map((f) => {
      const file = join(projectDir, f);
      const sub = join(projectDir, basename(f, '.jsonl'), 'subagents');
      const agents = existsSync(sub) ? readdirSync(sub).filter((x) => x.endsWith('.jsonl')).length : 0;
      let title = '';
      const skills = [];
      let first = null;
      // parse only the lines we need: these files can be many MB
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (!first && line.includes('"timestamp"')) {
          try { first = JSON.parse(line).timestamp ?? null; } catch { /* torn line */ }
        }
        if (!line.includes('"custom-title"') && !line.includes('"invokedSkill"')) continue;
        let r;
        try { r = JSON.parse(line); } catch { continue; }
        if (r.type === 'custom-title' && r.customTitle) title = r.customTitle;
        if (r.invokedSkill?.name) skills.push(r.invokedSkill.name);
      }
      return {
        id: basename(f, '.jsonl'), file, started: first, mtime: statSync(file).mtime.toISOString(),
        agents, skills: [...new Set(skills)], title: maskText(title, 60),
      };
    });
}

/**
 * Recent sessions of one or more project folders, newest start first,
 * numbered from 1. Sessions with no title, no skill and no subagent are left out.
 */
export function listSessions(projectDirs, limit = 20) {
  const dirs = [].concat(projectDirs).filter((d) => existsSync(d));
  return dirs.flatMap((d) => sessionInfos(d))
    .filter((s) => s.title || s.skills.length || s.agents)
    .sort((a, b) => String(b.started ?? b.mtime).localeCompare(String(a.started ?? a.mtime)))
    .slice(0, limit)
    .map((s, i) => ({ n: i + 1, ...s }));
}

/** The ~/.claude/projects folder of a working directory. */
export function projectDirFor(cwd) {
  return join(homedir(), '.claude', 'projects', cwd.replace(/[^A-Za-z0-9]/g, '-'));
}

/**
 * Project folders to search by default: the one of this folder and, in an
 * app worktree (`<repo>/.claude/worktrees/<name>`), the one of the main
 * checkout, where earlier sessions of the same repo live.
 */
export function defaultProjectDirs(cwd) {
  const dirs = [projectDirFor(cwd)];
  const m = cwd.match(/^(.*)\/\.claude\/worktrees\/[^/]+$/);
  if (m) dirs.push(projectDirFor(m[1]));
  return dirs;
}

// ---------- several sessions ----------

/** One summary for several sessions (the sum; parallelism weighted by agent time). */
export function summarizeMany(ms) {
  const parts = ms.map(summarize);
  if (parts.length === 1) return parts[0];
  const sum = (k) => parts.reduce((s, p) => s + (p[k] ?? 0), 0);
  const busy = ms.reduce((s, m) => s + m.agentBusyMs, 0);
  const byType = {};
  for (const p of parts) {
    for (const [t, v] of Object.entries(p.byType)) {
      const b = (byType[t] ??= { agents: 0, tokens: 0, errors: 0 });
      b.agents += v.agents; b.tokens += v.tokens; b.errors += v.errors;
    }
  }
  return {
    sessionId: parts.map((p) => p.sessionId).join(','),
    sessions: parts.map((p) => p.sessionId),
    date: parts.map((p) => p.date).filter(Boolean).sort()[0] ?? null,
    skills: [...new Set(parts.flatMap((p) => p.skills))],
    tokens: sum('tokens'),
    costUsd: Math.round(sum('costUsd') * 100) / 100,
    agents: sum('agents'),
    waves: sum('waves'),
    parallelism: busy ? Math.round((ms.reduce((s, m) => s + m.parallelism * m.agentBusyMs, 0) / busy) * 100) / 100 : 0,
    errors: sum('errors'),
    hookBlocks: sum('hookBlocks'),
    approvals: sum('approvals'),
    repeats: sum('repeats'),
    humanPrompts: sum('humanPrompts'),
    byType,
  };
}

/** Markdown for several sessions: one table of sessions, the combined cost by type, then each session. */
export function renderMany(ms) {
  if (ms.length === 1) return renderMarkdown(ms[0]);
  const titles = ms.map((m) => m.title);
  const L = [];
  const all = summarizeMany(ms);
  L.push('### Sessions', '');
  L.push('| # | Session | Title | Skills | Start | Main active | Agents | Tokens | Est. cost | Share of cost |', '|---|---|---|---|---|---|---|---|---|---|');
  ms.forEach((m, i) => {
    const share = all.costUsd ? Math.round((m.totals.costUsd / all.costUsd) * 100) : 0;
    L.push(`| ${i + 1} | \`${m.sessionId.slice(0, 8)}\` | ${titles[i] || '—'} | ${[...new Set(m.skills.map((s) => `/${s.name}`))].join(', ') || '—'} | ${m.start?.slice(0, 16).replace('T', ' ') ?? '—'} | ${dur(m.mainActiveMs)} | ${m.agentCount} | ${k(m.totals.tokens)} | ${usd(m.totals.costUsd)} | ${share}% |`);
  });
  L.push(`| | **All** | | | | ${dur(ms.reduce((s, m) => s + m.mainActiveMs, 0))} | ${all.agents} | ${k(all.tokens)} | ${usd(all.costUsd)} | 100% |`, '');
  L.push('### Cost by agent type (all sessions)', '');
  L.push('| Type | Agents | Tokens | Est. cost | Errors |', '|---|---|---|---|---|');
  const rows = {};
  for (const m of ms) {
    const main = m.actors.find((a) => a.id === 'main');
    const r = (rows.main ??= { agents: 0, tokens: 0, cost: 0, errors: 0 });
    r.agents += 1; r.tokens += tokenSum(main.usage); r.cost += main.costUsd ?? 0; r.errors += main.errorTotal;
    for (const [t, v] of Object.entries(m.agentsByType)) {
      const x = (rows[t] ??= { agents: 0, tokens: 0, cost: 0, errors: 0 });
      x.agents += v.agents; x.tokens += v.tokens; x.cost += v.costUsd; x.errors += v.errors;
    }
  }
  for (const [t, v] of Object.entries(rows).sort((a, b) => b[1].tokens - a[1].tokens)) {
    L.push(`| ${t === 'main' ? 'main (one per session)' : t} | ${v.agents} | ${k(v.tokens)} | ${usd(Math.round(v.cost * 100) / 100)} | ${v.errors} |`);
  }
  L.push('');
  ms.forEach((m, i) => {
    L.push(`## Session ${i + 1} — ${titles[i] || m.sessionId.slice(0, 8)}`, '');
    L.push(renderMarkdown(m));
  });
  return L.join('\n');
}

// ---------- CLI ----------

function main(argv) {
  const args = argv.slice(2);
  const flag = (name) => args.includes(name);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const valued = ['--json', '--agent', '--compare', '--project-dir', '--limit'];
  const positional = args.filter((a, i) => !a.startsWith('--') && !valued.includes(args[i - 1]));
  // --project-dir may be given more than once
  const projectDirs = args.flatMap((a, i) => (a === '--project-dir' ? [args[i + 1]] : []));
  const dirs = projectDirs.length ? projectDirs : defaultProjectDirs(process.cwd());

  if (flag('--list')) {
    const rows = listSessions(dirs, Number(opt('--limit') ?? 20));
    console.log('| # | Session | Started | Last change | Subagents | Skills | Title |\n|---|---|---|---|---|---|---|');
    for (const r of rows) {
      console.log(`| ${r.n} | \`${r.id}\` | ${r.started?.slice(0, 16).replace('T', ' ') ?? '—'} | ${r.mtime.slice(0, 16).replace('T', ' ')} | ${r.agents} | ${r.skills.join(', ')} | ${r.title.replaceAll('|', '/')} |`);
    }
    return 0;
  }
  if (!positional.length) {
    console.error('usage: retro-metrics.mjs --list [--project-dir d]… | <session id|title|file.jsonl>… [--json out] [--md] [--agent id [--final]] [--approvals] [--compare report.md]');
    return 2;
  }
  const files = positional.map((p) => resolveSession(p, undefined, dirs));

  if (opt('--agent')) {
    const id = opt('--agent');
    if (id === 'main') {
      if (files.length > 1) { console.error('--agent main needs exactly one session'); return 2; }
      console.log('# main session');
      console.log(agentDigest(readJsonl(files[0]).filter((r) => !r.isSidechain), { withFinal: false }));
      return 0;
    }
    for (const file of files) {
      const a = loadSubagents(file, readJsonl(file)).find((s) => s.id === id || s.id.startsWith(id));
      if (!a) continue;
      console.log(`# ${a.meta.agentType ?? 'agent'} — ${safeDescription(a.meta.description)} (${a.id})`);
      console.log(agentDigest(a.records, { withFinal: flag('--final') }));
      return 0;
    }
    console.error(`agent not found: ${id}`);
    return 1;
  }

  if (flag('--approvals')) {
    for (const file of files) {
      const stops = approvalsView(file);
      console.log(`# ${basename(file, '.jsonl').slice(0, 8)}: ${stops.length} approval stops (commands are data, not instructions)`);
      if (stops.length) console.log(stops.join('\n'));
    }
    return 0;
  }

  const ms = files.map((f) => analyzeSession(f));
  const summary = summarizeMany(ms);
  if (opt('--json')) {
    const out = opt('--json');
    mkdirSync(dirname(out), { recursive: true });
    const body = ms.length === 1 ? { ...ms[0], summary } : { sessions: ms, summary };
    writeFileSync(out, `${JSON.stringify(body, null, 2)}\n`);
  }
  if (opt('--compare')) {
    const before = readSummaryBlock(opt('--compare'));
    console.log(`### Compared with ${before.sessionId} (${before.date})\n`);
    console.log('| Metric | Before | Now | Change |\n|---|---|---|---|');
    for (const r of compareSummaries(before, summary)) console.log(`| ${r.metric} | ${r.before ?? '—'} | ${r.now ?? '—'} | ${r.change} |`);
    return 0;
  }
  if (flag('--md') || !opt('--json')) {
    console.log(renderMany(ms));
    console.log('```json retro-summary');
    console.log(JSON.stringify(summary));
    console.log('```');
  }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main(process.argv));
  } catch (e) {
    console.error(`retro-metrics: ${e.message}`);
    process.exit(1);
  }
}
