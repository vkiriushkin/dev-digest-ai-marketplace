#!/usr/bin/env node
// PreToolUse hook. It checks the tool calls of this plugin's own agents.
//
// Claude Code ignores `hooks` in the file of a plugin agent, so the hook is in
// hooks/hooks.json and runs for every session. It reads `agent_type`
// (`<plugin>:<agent>`) and does nothing for the main session and for agents of
// other plugins. What each agent may do is in hooks/guard-profiles.json.
//
// Exit 0 = allow (the normal permission rules still apply), exit 2 = block.
// An error blocks the call of an own agent. If Claude Code cannot start this
// script at all, the call is NOT blocked: the guard is not a security boundary.
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = process.env.CLAUDE_PLUGIN_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const WRITE_TOOLS = { Edit: 'file_path', Write: 'file_path', MultiEdit: 'file_path', NotebookEdit: 'notebook_path' };
const AGENT_TOOLS = ['Agent', 'Task'];
// Test runner options that only choose tests or the output format. A reporter
// can be a module that runs as code, so only built-in names are allowed.
const FILTER_OPTIONS = ['-t', '--testNamePattern', '--exclude', '--reporter', '-k', '-run'];
const REPORTERS = ['default', 'verbose', 'dot', 'basic', 'json', 'tap', 'tap-flat', 'junit'];

const real = (path) => {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
};

/** Returns null if `args` only filter tests, else a reason. */
function filterReason(args) {
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--' || !a.startsWith('-')) continue;
    const eq = a.startsWith('--') ? a.indexOf('=') : -1;
    const option = eq < 0 ? a : a.slice(0, eq);
    if (!FILTER_OPTIONS.includes(option)) return `the test option \`${option}\` is not allowed (allowed: ${FILTER_OPTIONS.join(', ')})`;
    const value = eq < 0 ? args[++i] : a.slice(eq + 1);
    if (!value || value.startsWith('-')) return `the test option \`${option}\` needs a value`;
    if (option === '--reporter' && !REPORTERS.includes(value)) return `the reporter \`${value}\` is not allowed (allowed: ${REPORTERS.join(', ')})`;
  }
  return null;
}

const same = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);
const startsWith = (words, prefix) => prefix.every((w, i) => words[i] === w);

/** Extra commands of a profile: the plugin's own scripts and the project's test commands. */
function extraCommands(profile, settings, scripts) {
  return (words, dir, realRoot) => {
    if (words[0] === 'node' && scripts.has(real(words[1] ?? ''))) return true;
    if (!profile.tests) return null;
    const rel = relative(realRoot, realpathSync(dir)).split('\\').join('/');
    const pkg = Object.hasOwn(settings.packages, rel) ? settings.packages[rel] : null;
    if (!pkg) return null;
    if (pkg.exact.some((c) => same(words, c))) return true;
    if (profile.generate && pkg.generate.some((c) => same(words, c))) return true;
    for (const c of pkg.filtered) if (startsWith(words, c)) return filterReason(words.slice(c.length)) ?? true;
    return null;
  };
}

/** Returns null if the profile allows the call, else a reason. */
export async function checkCall(profile, { tool, input, cwd, projectDir, pluginRoot = PLUGIN_ROOT }) {
  if (AGENT_TOOLS.includes(tool)) {
    const type = input?.subagent_type ?? 'general-purpose';
    return (profile.agents ?? []).includes(type)
      ? null
      : `this agent may start only: ${(profile.agents ?? []).join(', ') || 'no other agent'} (got \`${type}\`)`;
  }
  const isWrite = Object.hasOwn(WRITE_TOOLS, tool);
  if (tool !== 'Bash' && !isWrite) return null;

  const { projectRoot, loadSettings, matchesAny } = await import('./project.mjs');
  const root = projectRoot(cwd, projectDir);
  const settings = loadSettings(root);
  if (isWrite) {
    if (!profile.writes) return `${tool} is not allowed: this agent is read-only`;
    const { checkWrite } = await import('./write-policy.mjs');
    return checkWrite(profile.writes, input?.[WRITE_TOOLS[tool]], { root, cwd, settings });
  }

  const { checkCommand } = await import('./bash-policy.mjs');
  const { realTarget } = await import('./write-policy.mjs');
  const { resolve } = await import('node:path');
  const scripts = new Set((profile.scripts ?? []).map((s) => real(join(pluginRoot, 'scripts', s))).filter(Boolean));
  const blocked = (word, dir, realRoot) => {
    const path = word.replace(/^[^:]+:(?=[^:]*\/)/, ''); // `HEAD:path` in git commands
    const rel = relative(realRoot, realTarget(resolve(dir, path))).split('\\').join('/');
    return rel && (matchesAny(rel, settings.protected) || matchesAny(`${rel}/x`, settings.protected))
      ? `the project protects \`${word}\` ("protected" in the settings file)`
      : null;
  };
  const reason = checkCommand(input?.command, {
    root,
    cwd,
    extra: extraCommands(profile, settings, scripts),
    trusted: (w) => w.startsWith('/') && scripts.has(real(w)),
    blocked,
  });
  if (!reason || !profile.tests) return reason;
  const known = Object.keys(settings.packages).map((p) => p || '.');
  return `${reason}. Test commands come from "packages" in the settings file (${known.length ? `known: ${known.join(', ')}` : 'none are set'})`;
}

const HINT =
  'Do not look for a way around it. Read files with Read, search with `git grep -n -e \'<pattern>\' -- <paths>` and ' +
  '`git ls-files \'<glob>\'`. If the task needs this call, report it.';

async function main() {
  let own = true; // until the input says otherwise, an error blocks
  try {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;
    const { agent_type: type, tool_name: tool, tool_input: input, cwd } = JSON.parse(raw);
    if (typeof type !== 'string') return 0; // the main session
    const plugin = JSON.parse(readFileSync(join(PLUGIN_ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).name;
    own = type.startsWith(`${plugin}:`);
    if (!own) return 0;
    const profiles = JSON.parse(readFileSync(join(PLUGIN_ROOT, 'hooks', 'guard-profiles.json'), 'utf8'));
    const name = type.slice(plugin.length + 1);
    const reason = Object.hasOwn(profiles, name)
      ? await checkCall(profiles[name], { tool, input, cwd })
      : `the agent \`${type}\` has no guard profile`;
    if (!reason) return 0;
    console.error(`Blocked (${plugin} guard): ${reason}. ${HINT}`);
    return 2;
  } catch (err) {
    console.error(`Blocked (guard error): ${err?.message ?? err}. ${HINT}`);
    return own ? 2 : 0;
  }
}

if (process.argv[1] && real(process.argv[1]) === real(fileURLToPath(import.meta.url))) process.exitCode = await main();
