// Read-only Bash policy for guarded agents. Default deny:
// 1. Split the command like a POSIX shell (quotes, escapes, operators) and
//    reject every shell feature that can run or write something
//    (substitution, expansion, globs, redirects, env assignments).
// 2. Every program, git/gh subcommand and flag must be on an allowlist below.
//    Unknown flags are blocked. Do not add a flag that writes a file, runs a
//    program, prints the environment or reads outside the project.
// 3. File paths must stay inside the project (no `..`, no outside absolute
//    paths, no symlinks out), and secrets are off limits.
// Add a test in guard.test.mjs for every new entry, and keep the lists small.
// This stops mistakes. It is not a security boundary: see docs/SECURITY.md.

import { existsSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { secretWordReason } from './secret-paths.mjs';

// Flag kinds:
//   'none'  – no value: -s, --stat (short ones may be joined: -sb)
//   'value' – needs a value: -n 5, -n5, --format=x, --format x
//   'opt'   – optional value, only in the = form: --decorate, --decorate=short
// A value given as a separate word must not start with "-". So if git treats
// a 'value' flag as having no value, the next word is still checked as a flag.
// `numeric: true` also allows -<number> (head -20, git log -5).

const NUM = { numeric: true };

const PROGRAMS = {
  pwd: { flags: {} },
  ls: { flags: { '-l': 'none', '-a': 'none', '-A': 'none', '-h': 'none', '-1': 'none', '-d': 'none', '-F': 'none', '-t': 'none', '-r': 'none', '-S': 'none' } },
  wc: { flags: { '-l': 'none', '-w': 'none', '-c': 'none', '-m': 'none' } },
  head: { ...NUM, flags: { '-n': 'value' } },
  tail: { ...NUM, flags: { '-n': 'value' } },
};

// Flags shared by commands that print commits or diffs.
const DIFF_FLAGS = {
  '--stat': 'opt', '--shortstat': 'none', '--numstat': 'none', '--name-only': 'none', '--name-status': 'none',
  '-p': 'none', '--patch': 'none', '-U': 'value', '--unified': 'value', '-w': 'none', '--ignore-all-space': 'none',
  '--word-diff': 'opt', '--no-color': 'none', '--color': 'opt', '-M': 'none', '--find-renames': 'opt',
};
const LOG_FLAGS = {
  ...DIFF_FLAGS,
  '--oneline': 'none', '--format': 'value', '--pretty': 'opt', '--abbrev-commit': 'none', '--date': 'value',
  '-n': 'value', '--max-count': 'value', '--skip': 'value', '--since': 'value', '--after': 'value',
  '--until': 'value', '--before': 'value', '--author': 'value', '--committer': 'value', '--grep': 'value',
  '-i': 'none', '--regexp-ignore-case': 'none', '-E': 'none', '--extended-regexp': 'none', '-F': 'none', '--fixed-strings': 'none',
  '-S': 'value', '-G': 'value', '--pickaxe-all': 'none', '-L': 'value', '--follow': 'none',
  '--all': 'none', '--branches': 'opt', '--remotes': 'opt', '--tags': 'opt', '--graph': 'none', '--decorate': 'opt',
  '--no-merges': 'none', '--merges': 'none', '--first-parent': 'none', '--reverse': 'none', '--left-right': 'none',
  '--cherry-pick': 'none', '-s': 'none', '--no-patch': 'none',
};

const GIT_SUBCOMMANDS = {
  log: { ...NUM, flags: LOG_FLAGS },
  show: { flags: { ...LOG_FLAGS } },
  diff: { flags: { ...DIFF_FLAGS, '--cached': 'none', '--staged': 'none', '--merge-base': 'none' } },
  blame: { flags: { '-L': 'value', '-w': 'none', '-e': 'none', '-s': 'none', '--date': 'value', '--show-name': 'none', '--porcelain': 'none', '--line-porcelain': 'none' } },
  status: { flags: { '-s': 'none', '--short': 'none', '-b': 'none', '--branch': 'none', '--porcelain': 'opt' } },
  grep: {
    flags: {
      '-n': 'none', '--line-number': 'none', '-i': 'none', '--ignore-case': 'none', '-w': 'none', '--word-regexp': 'none',
      '-l': 'none', '--files-with-matches': 'none', '-L': 'none', '--files-without-match': 'none', '-c': 'none', '--count': 'none',
      '-v': 'none', '--invert-match': 'none', '-E': 'none', '--extended-regexp': 'none', '-F': 'none', '--fixed-strings': 'none',
      '-h': 'none', '-H': 'none', '-I': 'none', '--heading': 'none', '--break': 'none', '-e': 'value', '--and': 'none', '--or': 'none',
      '-A': 'value', '-B': 'value', '-C': 'value', '--max-depth': 'value',
      '-o': 'none', '--only-matching': 'none', // not -O: that one opens a pager
    },
  },
  'ls-files': { flags: {} },
  'ls-tree': { flags: { '-r': 'none', '-d': 'none', '-t': 'none', '--name-only': 'none', '-l': 'none' } },
  'rev-parse': { flags: { '--abbrev-ref': 'opt', '--short': 'opt', '--show-toplevel': 'none', '--verify': 'none' } },
  'merge-base': { flags: { '--is-ancestor': 'none', '--all': 'none' } },
  branch: {
    flags: {
      '-a': 'none', '--all': 'none', '-r': 'none', '--remotes': 'none', '-v': 'none', '-vv': 'none', '--verbose': 'none',
      '--show-current': 'none', '--no-color': 'none', '--sort': 'value', '--format': 'value',
      // List mode: these make positional words patterns or commits, not new branch names.
      '-l': 'none', '--list': 'none', '--contains': 'none', '--no-contains': 'none', '--merged': 'none', '--no-merged': 'none', '--points-at': 'value',
    },
  },
};

// The usual full paths of git. On macOS, `/usr/bin/git` is a launcher that can
// fail in a sandbox, so an agent may name another one. The options are checked
// in the same way. Only fixed system folders: never a git inside the project.
const GIT_PATHS = new Set(['/usr/bin/git', '/usr/local/bin/git', '/opt/homebrew/bin/git', '/Library/Developer/CommandLineTools/usr/bin/git']);

const GH_COMMON = { '-R': 'value', '--repo': 'value', '--json': 'value' };
const GH_LIST = { ...GH_COMMON, '-L': 'value', '--limit': 'value', '-s': 'value', '--state': 'value', '-A': 'value', '--author': 'value', '-l': 'value', '--label': 'value', '-S': 'value', '--search': 'value' };
const GH_SUBCOMMANDS = {
  'pr view': { flags: { ...GH_COMMON, '-c': 'none', '--comments': 'none' } },
  'pr list': { flags: { ...GH_LIST, '-B': 'value', '--base': 'value', '-H': 'value', '--head': 'value' } },
  'pr diff': { flags: { '-R': 'value', '--repo': 'value', '--name-only': 'none', '--patch': 'none', '--color': 'value' } },
  'pr checks': { flags: { '-R': 'value', '--repo': 'value', '--json': 'value' } },
  'issue view': { flags: { ...GH_COMMON, '-c': 'none', '--comments': 'none' } },
  'issue list': { flags: GH_LIST },
};

/** A `..` path segment: `../x`, `a/..`, `--opt=../x`. Not `HEAD~3..HEAD`. */
const PARENT_SEGMENT = /(^|[/=:])\.\.(\/|$)/;

/**
 * Returns null if the command is allowed, else a reason string.
 * `root` is the project root; `cwd` is where the command starts (default: root).
 * `extra(words, dir, realRoot)` lets a profile allow more segments: it returns
 * true to allow the segment, a reason string to block it, or null.
 * `trusted(word)` is true for the plugin's own scripts, which are outside the project.
 * `blocked(word, dir, realRoot)` returns a reason for paths the project protects.
 */
export function checkCommand(command, { root, cwd, extra, trusted = () => false, blocked = () => null }) {
  if (typeof command !== 'string' || !command.trim()) return 'empty command';
  const parsed = tokenize(command);
  if (typeof parsed === 'string') return parsed;

  const realRoot = realpathSync(root);
  let dir = cwd ?? root;
  // Commands with no path (`ls`, `git log`) read the folder they start in.
  if (!existsSync(dir) || isOutside(realpathSync(dir), realRoot)) {
    return 'the command starts outside the project folder; run it from the project';
  }
  for (const words of parsed) {
    // Values glued to a short flag (-L1,2:file) are checked again in checkFlags.
    const checkWord = (w) => (trusted(w) ? null : wordReason(w, dir, realRoot) ?? blocked(w, dir, realRoot));
    if (GIT_PATHS.has(words[0])) words[0] = 'git';
    for (const w of words) {
      const reason = checkWord(w);
      if (reason) return reason;
    }
    const own = extra ? extra(words, dir, realRoot) : null;
    if (typeof own === 'string') return own;
    const reason = own === true ? null : checkSegment(words, checkWord);
    if (reason) return reason;
    if (words[0] === 'cd') {
      const cdReason = checkCd(words.slice(1), dir);
      if (cdReason) return cdReason;
      dir = resolve(dir, words[1]);
    }
  }
  return null;
}

function wordReason(w, dir, realRoot) {
  const secret = secretWordReason(w);
  if (secret) return secret;
  if (PARENT_SEGMENT.test(w)) return '`..` in a path is not allowed; use paths inside the project';
  if (pathOutside(w, dir, realRoot)) return `\`${w}\` is outside the project folder`;
  return null;
}

/**
 * `cd` must name exactly one existing folder (inside the project: pathOutside
 * already ran). A bare `cd` goes home and `cd -` goes back, so the policy
 * would lose track of the folder. With CDPATH set, `cd name` may go to
 * another folder, so then only ./ paths are allowed.
 */
function checkCd(args, dir) {
  if (args.length !== 1 || args[0].startsWith('-')) return '`cd` takes exactly one folder (no bare `cd`, no `cd -`)';
  const target = resolve(dir, args[0]);
  if (!existsSync(target) || !statSync(target).isDirectory()) return `\`cd ${args[0]}\`: no such folder`;
  if (process.env.CDPATH && !/^\.?\.?\//.test(args[0])) return 'CDPATH is set: write `cd ./folder`';
  return null;
}

function isOutside(realPath, realRoot) {
  const rel = relative(realRoot, realPath);
  return rel.startsWith('..') || isAbsolute(rel);
}

/**
 * True if the word (or the value of `--opt=value`) names an existing file or
 * folder whose real path is outside the project. Words that are not existing
 * paths (patterns, refs, messages) pass: nothing can be read from them.
 */
function pathOutside(word, dir, realRoot) {
  const candidates = [word];
  const eq = word.indexOf('=');
  if (word.startsWith('-') && eq > 0) candidates.push(word.slice(eq + 1));
  for (const c of candidates) {
    if (!c || c === '/dev/null') continue;
    const full = resolve(dir, c);
    if (!existsSync(full)) continue;
    if (isOutside(realpathSync(full), realRoot)) return true;
  }
  return false;
}

/**
 * Splits a command into segments of de-quoted words.
 * Returns an array of segments, or a string with the reason to block.
 */
export function tokenize(cmd) {
  const segments = [];
  let words = [];
  let word = '';
  let inWord = false;
  let quoted = false; // current word had quotes or escapes
  let i = 0;

  const endWord = () => {
    if (inWord) words.push(word);
    word = '';
    inWord = false;
    quoted = false;
  };
  const endSegment = () => {
    endWord();
    if (words.length) segments.push(words);
    words = [];
  };

  while (i < cmd.length) {
    const c = cmd[i];

    if (c === "'") {
      const end = cmd.indexOf("'", i + 1);
      if (end < 0) return 'unbalanced quotes';
      word += cmd.slice(i + 1, end);
      inWord = quoted = true;
      i = end + 1;
      continue;
    }
    if (c === '"') {
      i++;
      inWord = quoted = true;
      for (;;) {
        if (i >= cmd.length) return 'unbalanced quotes';
        const d = cmd[i];
        if (d === '"') break;
        if (d === '$' || d === '`') return 'expansion ($, `) is not allowed; use single quotes';
        // Like the shell: inside "", a backslash escapes only $ ` " \ and
        // newline; backslash-newline is removed; before any other char the
        // backslash stays. A differential here lets a word pass as one name
        // and run as another ("/e\<newline>tc" is /etc).
        if (d === '\\' && i + 1 < cmd.length) {
          const e = cmd[i + 1];
          if (e === '\n') i += 2;
          else if ('$`"\\'.includes(e)) {
            word += e;
            i += 2;
          } else {
            word += d;
            i++;
          }
          continue;
        }
        word += d;
        i++;
      }
      i++;
      continue;
    }
    if (c === '\\') {
      if (i + 1 >= cmd.length) return 'trailing backslash';
      if (cmd[i + 1] !== '\n') {
        word += cmd[i + 1];
        inWord = quoted = true;
      }
      i += 2;
      continue;
    }
    if (c === ' ' || c === '\t') {
      endWord();
      i++;
      continue;
    }
    if (c === '\n' || c === ';' || c === '|' || c === '&') {
      // 2>&1 is handled in the `>` branch, so a bare & here is an operator.
      endSegment();
      i += cmd[i + 1] === c && (c === '|' || c === '&') ? 2 : 1;
      continue;
    }
    if (c === '>') {
      // Allow only stderr redirects: 2>/dev/null and 2>&1.
      if (inWord && !quoted && word === '2') {
        const rest = cmd.slice(i + 1);
        const m = /^(&1|\s*\/dev\/null)(?=$|[\s;|&])/.exec(rest);
        if (m) {
          word = '';
          inWord = false;
          i += 1 + m[0].length;
          continue;
        }
      }
      return 'output redirect (> or >>) is not allowed';
    }
    if (c === '<') return 'input redirect and process substitution are not allowed';
    if (c === '$' || c === '`') return 'expansion ($, `) is not allowed; use single quotes';
    if (c === '(' || c === ')') return 'subshells are not allowed';
    if ('*?[]{}'.includes(c)) return 'unquoted glob or brace characters are not allowed; quote patterns';
    // Tilde: at the start of a word (zsh also after empty quotes: ''~), and in
    // bash after = or : in words like a=~/x. HEAD~3 stays fine.
    if (c === '~' && (word === '' || /[=:]$/.test(word))) return 'tilde expansion is not allowed';
    // zsh expands =name at the start of a word (also ''=name) to a command path.
    if (c === '=' && word === '') return 'a word that starts with = is not allowed (zsh =command expansion)';
    if (c === '#' && !inWord) {
      // Comment until end of line.
      while (i < cmd.length && cmd[i] !== '\n') i++;
      continue;
    }
    word += c;
    inWord = true;
    i++;
  }
  endSegment();
  return segments;
}

function checkSegment(words, checkWord) {
  const [program, ...args] = words;
  if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(program)) return 'environment assignments (VAR=value) are not allowed';
  if (program === 'cd') return null; // checked in checkCommand, which needs the folder
  if (program === 'git') return checkGit(args, checkWord);
  if (program === 'gh') return checkGh(args, checkWord);
  if (program === 'grep') return checkGrepFilter(args, checkWord);
  if (Object.hasOwn(PROGRAMS, program)) return checkFlags(program, args, PROGRAMS[program], checkWord).reason;
  return `\`${program}\` is not on the read-only allowlist (read files with the Read tool; search with git grep or git ls-files)`;
}

// No -r/-R (reads the folder), no -f (reads a pattern file), no long flags.
const GREP_FILTER_FLAGS = {
  '-i': 'none', '-v': 'none', '-E': 'none', '-F': 'none', '-n': 'none', '-c': 'none', '-o': 'none', '-w': 'none', '-x': 'none',
  '-e': 'value', '-m': 'value', '-A': 'value', '-B': 'value', '-C': 'value',
};

/**
 * `grep` only as a filter of command output (`git status -s | grep src`): one
 * pattern and no file, so it reads stdin. Any short flag group with an `e`
 * counts as -e: then no other word is allowed, because it would be a file.
 */
function checkGrepFilter(args, checkWord) {
  const { reason, positional } = checkFlags('grep', args, { flags: GREP_FILTER_FLAGS }, checkWord);
  if (reason) return reason;
  const hasPatternFlag = args.some((a) => /^-[^-]*e/.test(a));
  if (positional.length === (hasPatternFlag ? 0 : 1)) return null;
  return '`grep` is allowed only as a pipe filter with one pattern and no file (`… | grep \'x\'`); to search files use git grep';
}

/**
 * Checks args against a spec. Returns { reason, positional }.
 * Long flags must match exactly: git and gh accept abbreviations, but an
 * abbreviation is not in the list, so it is blocked.
 */
function checkFlags(name, args, spec, checkWord) {
  const { flags, numeric } = spec;
  const positional = [];
  const fail = (reason) => ({ reason, positional });
  const valueWord = (flag, v) => {
    if (v === undefined || v.startsWith('-')) return `\`${name} ${flag}\` needs a value`;
    return checkWord(v);
  };

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--') {
      positional.push(...args.slice(i + 1));
      break;
    }
    if (a === '-') return fail(`\`${name} -\` (stdin) is not allowed`);
    if (!a.startsWith('-')) {
      positional.push(a);
      continue;
    }
    if (numeric && /^-\d+$/.test(a)) continue;

    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const flag = eq < 0 ? a : a.slice(0, eq);
      const kind = Object.hasOwn(flags, flag) ? flags[flag] : null;
      if (!kind) return fail(`\`${name} ${flag}\` is not on the read-only flag list`);
      if (eq >= 0) {
        if (kind === 'none') return fail(`\`${name} ${flag}\` takes no value`);
        continue; // the value was already checked as part of the word
      }
      if (kind === 'value') {
        const r = valueWord(flag, args[++i]);
        if (r) return fail(r);
      }
      continue;
    }

    // Exact short flag first (-vv), then joined short flags (-sb, -n5).
    if (Object.hasOwn(flags, a) && flags[a] !== 'value') continue;
    for (let j = 1; j < a.length; j++) {
      const flag = `-${a[j]}`;
      const kind = Object.hasOwn(flags, flag) ? flags[flag] : null;
      if (!kind || kind === 'opt') return fail(`\`${name} ${a}\`: \`${flag}\` is not on the read-only flag list`);
      if (kind === 'value') {
        const glued = a.slice(j + 1);
        const r = glued ? checkWord(glued) : valueWord(flag, args[++i]);
        if (r) return fail(r);
        break;
      }
    }
  }
  return { reason: null, positional };
}

function checkGit(args, checkWord) {
  const rest = [...args];
  // Only these global options: anything else (-c, --exec-path, -p,
  // --config-env, --git-dir …) can change what git runs.
  while (rest.length && rest[0].startsWith('-')) {
    const opt = rest.shift();
    if (opt === '--no-pager') continue;
    if (opt === '-C' && rest.length) {
      rest.shift(); // a path: already checked in checkCommand
      continue;
    }
    return `git global option \`${opt}\` is not allowed`;
  }
  const [sub, ...subArgs] = rest;
  if (!Object.hasOwn(GIT_SUBCOMMANDS, sub ?? '')) return `\`git ${sub ?? ''}\` is not on the read-only allowlist`;
  const { reason, positional } = checkFlags(`git ${sub}`, subArgs, GIT_SUBCOMMANDS[sub], checkWord);
  if (reason) return reason;
  if (sub === 'branch') {
    // Without a list-mode flag, `git branch NAME` creates a branch.
    const listMode = subArgs.some((a) => /^(-l|--list|--contains|--no-contains|--merged|--no-merged|--points-at)(=|$)/.test(a));
    if (positional.length && !listMode) return '`git branch NAME` creates a branch; use `git branch --list NAME`';
  }
  return null;
}

function checkGh(args, checkWord) {
  const [group, action, ...rest] = args;
  const key = `${group ?? ''} ${action ?? ''}`;
  if (!Object.hasOwn(GH_SUBCOMMANDS, key)) return `\`gh ${key}\` is not on the read-only allowlist`;
  return checkFlags(`gh ${key}`, rest, GH_SUBCOMMANDS[key], checkWord).reason;
}
