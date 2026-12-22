#!/usr/bin/env node
// SubagentStop hook for the agents of this plugin that write files. It sends
// the agent back to work (exit 2) while it has not loaded every skill that
// route-files.mjs gives for the files it changed. "Loaded" = a Skill tool call,
// or a full Read of the SKILL.md of a project skill.
//
// An error blocks the first stop. If this hook already blocked it
// (`stop_hook_active`), the agent may stop, so there is no endless loop.
import { readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const WRITE_TOOLS = { Edit: 'file_path', Write: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' };
const PROJECT_SKILL = /(?:^|\/)\.claude\/skills\/([^/]+)\/SKILL\.md$/;

/** Files the agent changed and skills it loaded. Only calls that succeeded count. */
export function parseTranscript(text, root) {
  const calls = new Map();
  const failed = new Set();
  for (const line of text.split('\n')) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue; // an empty line, or a last line that is not complete yet
    }
    const content = entry?.message?.content;
    for (const b of Array.isArray(content) ? content : []) {
      if (entry.type === 'assistant' && b?.type === 'tool_use') calls.set(b.id, b);
      if (entry.type === 'user' && b?.type === 'tool_result' && b.is_error) failed.add(b.tool_use_id);
    }
  }
  const edited = new Set();
  const loaded = new Set();
  for (const [id, { name, input = {} }] of calls) {
    if (failed.has(id)) continue;
    if (Object.hasOwn(WRITE_TOOLS, name)) {
      const rel = relative(root, resolve(root, input[WRITE_TOOLS[name]] ?? '')).split('\\').join('/');
      if (rel && !rel.startsWith('..') && !isAbsolute(rel)) edited.add(rel);
    } else if (name === 'Skill' && input.skill) {
      loaded.add(input.skill);
    } else if (name === 'Read' && input.offset === undefined && input.limit === undefined) {
      const skill = PROJECT_SKILL.exec(input.file_path ?? '')?.[1];
      if (skill) loaded.add(skill);
    }
  }
  return { edited: [...edited].sort(), loaded };
}

/** Skills that are routed to the changed files but not loaded: Map(skill → files). */
export function missingSkills({ files, skills }, loaded) {
  const missing = new Map();
  for (const f of files) {
    for (const s of f.skills) {
      if (loaded.has(s) || skills[s] === 'not found') continue;
      missing.set(s, [...(missing.get(s) ?? []), f.path]);
    }
  }
  return missing;
}

async function main() {
  let again = false;
  try {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;
    const input = JSON.parse(raw);
    again = Boolean(input.stop_hook_active);
    if (!input.agent_transcript_path) throw new Error('no agent_transcript_path in the hook input');
    const { projectRoot } = await import('./agent-guard/project.mjs');
    const { routeFiles, workingTreeDiffs } = await import('./route-files.mjs');
    const root = projectRoot(input.cwd);
    const { edited, loaded } = parseTranscript(readFileSync(input.agent_transcript_path, 'utf8'), root);
    if (!edited.length) return 0;
    const diffs = workingTreeDiffs(root);
    const missing = missingSkills(routeFiles(root, edited.filter((p) => diffs.has(p)), { diffs }), loaded);
    if (!missing.size) return 0;
    console.error(
      'Not done yet. These skills apply to the files you changed, and you have not loaded them:\n' +
        [...missing].map(([s, files]) => `- ${s} (for ${files.join(', ')})`).join('\n') +
        '\nLoad each one with the Skill tool, check your change against it, fix what breaks its rules, and update your report. ' +
        'If a skill is not installed, say so in the report.',
    );
    return again ? 0 : 2;
  } catch (err) {
    console.error(`skill-read check error: ${err?.message ?? err}`);
    return again ? 0 : 2;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = await main();
