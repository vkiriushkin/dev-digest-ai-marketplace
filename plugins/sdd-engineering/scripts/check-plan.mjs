#!/usr/bin/env node
// Checks a Development Plan file (plans/PLAN-NN-<slug>.md) before run-plan
// runs it, and prints the run order as waves. A script does this, not the
// model, so the answer is the same on every run.
//
// Usage (from the project root): node check-plan.mjs <plan.md> [--draft]
//   --draft  The plan may still have open decisions without `→ answer:`.
//
// Exit codes: 0 = ok, JSON on stdout (warnings inside);
//             1 = the plan fails, reasons on stderr;
//             2 = usage error (no file, bad flag, wrong settings file).

import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadSettings, projectRoot } from './agent-guard/project.mjs';

export const REQUIRED_HEADINGS = [
  'Goal',
  'AC coverage',
  'Skills (route-files output)',
  'Steps',
  'Execution mode',
  'Test plan',
  'Out of scope',
  'Open decisions',
];

export const MAX_STEPS = 5;
export const MAX_FILES = 10;

const NONE = /^(—|-|–|none|n\/a)?$/i;
const PACKAGE_ID = /^[A-Za-z0-9][\w-]*$/;
const ANSWER = /(→|->)\s*answer:\s*\S/;

// ---------- Markdown helpers ----------

/** Splits a table row into cells. A `|` inside backticks or escaped as `\|` is text. */
export function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const cells = [];
  let cur = '';
  let code = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (c === '`') {
      code = !code;
      cur += c;
    } else if (c === '|' && !code) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  cells.push(cur.trim());
  return cells;
}

/** First table in `lines` whose header has `column`. Returns { header, rows } or null. */
function findTable(lines, column) {
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].trim().startsWith('|') || !/^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) continue;
    const header = splitRow(lines[i]).map((h) => h.replace(/`/g, '').trim());
    if (!header.some((h) => h.toLowerCase() === column.toLowerCase())) continue;
    const rows = [];
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) rows.push(splitRow(lines[j]));
    return { header, rows };
  }
  return null;
}

/** Paths in backticks, or comma-separated words when there are none. `:line` and `#anchor` are cut. */
export function parsePaths(cell) {
  const ticked = [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const raw = ticked.length ? ticked : cell.split(',');
  return raw
    .map((p) => p.trim().replace(/^\.\//, '').replace(/[:#].*$/, '').replace(/\s+\(.*\)$/, '').trim())
    .filter((p) => p && !NONE.test(p));
}

/** "1, 3–5" → [1, 3, 4, 5]. Returns { steps } or { error }. */
export function parseSteps(cell) {
  const steps = [];
  for (const tok of cell.split(',').map((t) => t.trim()).filter(Boolean)) {
    const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(tok);
    if (range) {
      const [a, b] = [Number(range[1]), Number(range[2])];
      if (b < a) return { error: `bad step range \`${tok}\`` };
      for (let n = a; n <= b; n++) steps.push(n);
    } else if (/^\d+$/.test(tok)) {
      steps.push(Number(tok));
    } else {
      return { error: `bad step \`${tok}\` (use numbers: "1, 3–5")` };
    }
  }
  return { steps };
}

/** Splits the document into { title, header: [lines], sections: Map(name → lines) }. Code fences are skipped. */
export function splitSections(text) {
  const lines = text.split(/\r?\n/);
  const sections = new Map();
  const header = [];
  let title = null;
  let current = null;
  let fence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence) {
      const h1 = /^# (.+)$/.exec(line);
      if (h1 && title === null && current === null) {
        title = h1[1].trim();
        continue;
      }
      const h2 = /^## (.+?)\s*$/.exec(line);
      if (h2) {
        current = h2[1];
        if (!sections.has(current)) sections.set(current, []);
        continue;
      }
    }
    if (current === null) header.push(line);
    else sections.get(current).push(line);
  }
  return { title, header, sections };
}

/** `### 3. Name` blocks of the Steps section → Map(number → { name, files }). */
function parseStepBlocks(lines) {
  const steps = new Map();
  let cur = null;
  for (const line of lines) {
    const h = /^###\s+(\d+)\.\s*(.*)$/.exec(line);
    if (h) {
      cur = { n: Number(h[1]), name: h[2].trim(), files: [] };
      steps.set(cur.n, cur);
      continue;
    }
    const f = cur && /^\s*-\s*Files:\s*(.*)$/.exec(line);
    if (f) cur.files.push(...parsePaths(f[1]));
  }
  return steps;
}

/** Top-level bullets of a section, with their continuation lines. */
function bullets(lines) {
  const out = [];
  for (const line of lines) {
    if (/^- /.test(line)) out.push(line.slice(2).trim());
    else if (out.length && line.trim() && !/^#/.test(line)) out[out.length - 1] += ` ${line.trim()}`;
  }
  return out;
}

// ---------- Graph helpers ----------

/** A cycle in `deps` (Map id → [ids]) as a list of ids, or null. */
function findCycle(ids, deps) {
  const state = new Map(); // 1 = on the stack, 2 = done
  const stack = [];
  const visit = (id) => {
    state.set(id, 1);
    stack.push(id);
    for (const d of deps.get(id) ?? []) {
      if (state.get(d) === 1) return [...stack.slice(stack.indexOf(d)), d];
      if (!state.has(d)) {
        const c = visit(d);
        if (c) return c;
      }
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };
  for (const id of ids) {
    if (!state.has(id)) {
      const c = visit(id);
      if (c) return c;
    }
  }
  return null;
}

/** For each package: every package it waits for, directly or not. */
function ancestors(ids, deps) {
  const memo = new Map();
  const get = (id) => {
    if (memo.has(id)) return memo.get(id);
    const set = new Set();
    memo.set(id, set);
    for (const d of deps.get(id) ?? []) {
      set.add(d);
      for (const x of get(d)) set.add(x);
    }
    return set;
  };
  for (const id of ids) get(id);
  return memo;
}

/**
 * Run order. parallel: each wave holds every package whose dependencies are
 * done (the main session starts them in one message). single: one package per
 * wave, in dependency order, ties in table order.
 */
export function waves(ids, deps, mode) {
  const done = new Set();
  const out = [];
  while (done.size < ids.length) {
    const ready = ids.filter((id) => !done.has(id) && (deps.get(id) ?? []).every((d) => done.has(d)));
    if (!ready.length) throw new Error('Depends-on has a cycle');
    const wave = mode === 'single' ? [ready[0]] : ready;
    out.push(wave);
    for (const id of wave) done.add(id);
  }
  return out;
}

/** The code package of a file: the longest folder of `packages` that holds it ('' is the project root). */
const codePackageOf = (path, codePackages) =>
  codePackages
    .filter((dir) => dir === '' || path.startsWith(`${dir}/`))
    .sort((a, b) => b.length - a.length)[0] ?? null;

// ---------- The check ----------

/**
 * Checks plan text. Returns { errors: [string], warnings: [string], result }.
 * `result` is set only when there are no errors. `codePackages`: folders that
 * have their own typecheck and tests (keys of `packages` in the settings file).
 */
export function checkPlan(text, { draft = false, path = '', codePackages = [''] } = {}) {
  const errors = [];
  const warnings = [];
  const { title, header, sections } = splitSections(text);

  if (!title) errors.push('no title: the first line must be `# Development Plan: <title>`');
  for (const h of REQUIRED_HEADINGS) if (!sections.has(h)) errors.push(`missing heading \`## ${h}\``);

  // --- header: Spec and Depends-on ---
  const specLine = header.find((l) => /^Spec:\s*/.test(l));
  const spec = specLine ? (/`([^`]+)`/.exec(specLine)?.[1] ?? null) : null;
  const ownSpec = spec ? (/SPEC-(\d{2,})-/i.exec(spec)?.[1] ?? null) : null;
  if (!specLine) errors.push('missing `Spec:` line in the plan header (before the first `##`): `Spec: \\`<path>\\`` or `Spec: none (request items R-1, …)`');

  const depLine = header.find((l) => /^Depends-on:/.test(l));
  const dependsOn = [];
  if (!depLine) {
    errors.push('missing `Depends-on:` line in the plan header (before the first `##`): write `Depends-on: none` or `Depends-on: SPEC-02`');
  } else {
    const value = depLine.replace(/^Depends-on:\s*/, '').replace(/\s*\(.*\)\s*$/, '').trim();
    if (!NONE.test(value)) {
      for (const tok of value.split(',').map((t) => t.trim()).filter(Boolean)) {
        if (/^SPEC-\d{2,}$/.test(tok)) dependsOn.push(tok);
        else errors.push(`Depends-on: \`${tok}\` is not a spec ID (use SPEC-NN, or none)`);
      }
    }
  }

  // --- qualified AC IDs: SPEC-NN:AC-N needs Depends-on: SPEC-NN (or the plan's own spec) ---
  const traced = [...(sections.get('AC coverage') ?? []), ...(sections.get('Steps') ?? [])].join('\n');
  const known = new Set(dependsOn.map((d) => d.slice(5)));
  if (ownSpec) known.add(ownSpec);
  const badRefs = new Set();
  for (const m of traced.matchAll(/\bSPEC-(\d{2,}):AC-\d+\b/g)) if (!known.has(m[1])) badRefs.add(`SPEC-${m[1]}`);
  for (const s of badRefs) errors.push(`AC IDs of ${s} are used, but the header has no \`Depends-on: ${s}\``);
  const loose = new Set([...traced.matchAll(/\bSPEC-\d{2,}\s+AC-\d+\b/g)].map((m) => m[0]));
  for (const l of loose) warnings.push(`write \`${l.replace(/\s+/, ':')}\`, not \`${l}\` (qualified AC ID)`);

  // --- open decisions ---
  const decisions = bullets(sections.get('Open decisions') ?? []);
  const open = [];
  let modeAnswer = null;
  let hasModeItem = false;
  if (sections.has('Open decisions') && !decisions.length) {
    errors.push('`## Open decisions` is empty: it always holds the execution mode');
  }
  for (const d of decisions) {
    if (/^none\.?$/i.test(d)) continue;
    const answered = ANSWER.test(d);
    if (/^\**execution mode/i.test(d)) {
      hasModeItem = true;
      const ans = /(?:→|->)\s*answer:\s*(.*)$/.exec(d)?.[1] ?? '';
      if (/\bparallel\b/i.test(ans)) modeAnswer = 'parallel';
      else if (/\bsingle\b/i.test(ans)) modeAnswer = 'single';
      else if (answered) errors.push('the execution mode answer must say `single` or `parallel`');
    }
    if (!answered) open.push(d);
  }
  if (decisions.length && !hasModeItem) errors.push('`## Open decisions` has no "Execution mode" item');
  if (!draft) for (const d of open) errors.push(`open decision without \`→ answer:\`: "${d.slice(0, 80)}"`);

  // --- execution mode table ---
  const execLines = sections.get('Execution mode') ?? [];
  const recommended = /^Recommended:\s*\**\s*(single|parallel)\b/im.exec(execLines.join('\n'))?.[1]?.toLowerCase() ?? null;
  const mode = modeAnswer ?? recommended;
  if (!mode && sections.has('Execution mode')) errors.push('no execution mode: add `Recommended: single|parallel` under `## Execution mode`');

  const table = findTable(execLines, 'Package');
  const packages = [];
  if (sections.has('Execution mode') && !table) errors.push('`## Execution mode` has no table with a `Package` column');
  if (table) {
    const col = (name) => table.header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
    const [cPkg, cDep, cSteps, cFiles] = ['Package', 'Depends-on', 'Steps', 'Files'].map(col);
    if (cDep < 0) errors.push('the Execution mode table has no `Depends-on` column (package → the packages it waits for)');
    if (cSteps < 0) errors.push('the Execution mode table has no `Steps` column');
    if (cFiles < 0) errors.push('the Execution mode table has no `Files` column');
    if (!table.rows.length) errors.push('the Execution mode table has no packages');
    for (const row of table.rows) {
      const id = (row[cPkg] ?? '').replace(/`/g, '').replace(/\(.*\)/, '').trim();
      if (!PACKAGE_ID.test(id)) {
        errors.push(`bad package id \`${row[cPkg]}\` (use a short id: 0, A, B, …)`);
        continue;
      }
      const depCell = cDep >= 0 ? (row[cDep] ?? '').replace(/`/g, '').trim() : '';
      const deps = NONE.test(depCell) ? [] : depCell.split(',').map((d) => d.trim()).filter(Boolean);
      const st = cSteps >= 0 ? parseSteps(row[cSteps] ?? '') : { steps: [] };
      if (st.error) errors.push(`package ${id}: ${st.error}`);
      const files = cFiles >= 0 ? [...new Set(parsePaths(row[cFiles] ?? ''))] : [];
      packages.push({ id, deps, steps: st.steps ?? [], files });
    }
  }

  // --- package graph ---
  const ids = packages.map((p) => p.id);
  let graphOk = true;
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) {
    errors.push(`package ${id} is in the table twice`);
    graphOk = false;
  }
  const deps = new Map(packages.map((p) => [p.id, p.deps]));
  for (const p of packages) {
    for (const d of p.deps) {
      if (d === p.id) errors.push(`package ${p.id} depends on itself`);
      else if (!ids.includes(d)) errors.push(`package ${p.id}: Depends-on names an unknown package \`${d}\``);
      else continue;
      graphOk = false;
    }
  }
  const cycle = graphOk ? findCycle(ids, deps) : null;
  if (cycle) {
    errors.push(`Depends-on has a cycle: ${cycle.join(' → ')}`);
    graphOk = false;
  }

  // --- steps vs packages ---
  const stepBlocks = parseStepBlocks(sections.get('Steps') ?? []);
  if (sections.has('Steps') && !stepBlocks.size) errors.push('`## Steps` has no `### N. <name>` step');
  const owner = new Map();
  for (const p of packages) {
    for (const n of p.steps) {
      if (owner.has(n)) errors.push(`step ${n} is in package ${owner.get(n)} and package ${p.id}`);
      else owner.set(n, p.id);
      if (stepBlocks.size && !stepBlocks.has(n)) errors.push(`package ${p.id} names step ${n}, which is not under \`## Steps\``);
    }
  }
  for (const n of stepBlocks.keys()) if (packages.length && !owner.has(n)) errors.push(`step ${n} is in no package`);
  for (const [n, block] of stepBlocks) {
    const p = packages.find((x) => x.id === owner.get(n));
    if (!p) continue;
    for (const f of block.files) {
      if (!p.files.includes(f)) errors.push(`step ${n} edits \`${f}\`, but package ${p.id} does not list it under Files`);
    }
  }

  // --- files: one package per file ---
  const fileOwner = new Map();
  for (const p of packages) {
    for (const f of p.files) {
      if (fileOwner.has(f)) errors.push(`\`${f}\` is in package ${fileOwner.get(f)} and package ${p.id}: a file belongs to one package`);
      else fileOwner.set(f, p.id);
    }
  }

  // --- parallel: work packages that can run at the same time must be in different code packages ---
  const conflicts = [];
  if (graphOk) {
    const anc = ancestors(ids, deps);
    for (let i = 0; i < packages.length; i++) {
      for (let j = i + 1; j < packages.length; j++) {
        const [a, b] = [packages[i], packages[j]];
        if (anc.get(a.id).has(b.id) || anc.get(b.id).has(a.id)) continue;
        const shared = [...new Set(a.files.map((f) => codePackageOf(f, codePackages)))].filter((n) => n !== null && b.files.some((f) => codePackageOf(f, codePackages) === n));
        if (shared.length) conflicts.push(`packages ${a.id} and ${b.id} can run at the same time but both change ${shared.map((n) => n || 'the same code package').join(', ')}`);
      }
    }
  }
  if (mode === 'parallel') {
    for (const c of conflicts) {
      errors.push(`${c}: parallel implementers share one working tree. Add a Depends-on between them, or choose single`);
    }
  }

  // --- size ---
  for (const p of packages) {
    if (p.steps.length > MAX_STEPS || p.files.length > MAX_FILES) {
      warnings.push(`package ${p.id} has ${p.steps.length} steps and ${p.files.length} files (limit about ${MAX_STEPS} and ${MAX_FILES}): split it`);
    }
  }

  // --- plan path vs spec, header state ---
  const base = path.split(/[\\/]/).pop();
  const specName = spec && /SPEC-(\d{2,}-[a-z0-9-]+)\.md$/i.exec(spec);
  if (specName && path && base !== `PLAN-${specName[1]}.md`) {
    warnings.push(`the plan for \`${spec}\` should be named PLAN-${specName[1]}.md, not ${base}`);
  }
  if (!draft && header.some((l) => /^Not ready:/.test(l))) {
    warnings.push('the header still says "Not ready": change it to "Ready: all open decisions answered."');
  }

  if (errors.length) return { errors, warnings, result: null };
  return {
    errors,
    warnings,
    result: {
      plan: path || null,
      title,
      spec,
      dependsOn,
      mode,
      packages: packages.map((p) => ({ id: p.id, dependsOn: p.deps, steps: p.steps, files: p.files.length })),
      waves: waves(ids, deps, mode),
      parallelPossible: conflicts.length === 0,
      openDecisions: open,
      warnings,
    },
  };
}

// ---------- CLI ----------

export function main(args, { out = process.stdout, err = process.stderr } = {}) {
  const draft = args.includes('--draft');
  const rest = args.filter((a) => a !== '--draft');
  if (rest.length !== 1 || rest[0].startsWith('-')) {
    err.write('usage: node check-plan.mjs <plan.md> [--draft]\n');
    return 2;
  }
  let text;
  try {
    text = readFileSync(rest[0], 'utf8');
  } catch (e) {
    err.write(`check-plan: cannot read ${rest[0]}: ${e.code ?? e.message}\n`);
    return 2;
  }
  let codePackages;
  try {
    codePackages = Object.keys(loadSettings(projectRoot(process.cwd())).packages);
  } catch (e) {
    err.write(`check-plan: ${e.message}\n`);
    return 2;
  }
  const { errors, warnings, result } = checkPlan(text, { draft, path: rest[0], codePackages: codePackages.length ? codePackages : [''] });
  if (errors.length) {
    err.write(`check-plan: FAIL ${rest[0]} (${errors.length} problem${errors.length > 1 ? 's' : ''})\n`);
    for (const e of errors) err.write(`- ${e}\n`);
    for (const w of warnings) err.write(`- warning: ${w}\n`);
    return 1;
  }
  out.write(`${JSON.stringify(result, null, 2)}\n`);
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
