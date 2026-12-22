#!/usr/bin/env node
// Copies shared/agent-guard/*.mjs into each plugin that has a guard. A plugin
// cannot use files outside its folder, so each one needs its own copy.
// If you delete a file in shared/, delete the copies too: check.mjs finds them.
// Usage: node scripts/sync-shared.mjs
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(root, 'shared', 'agent-guard');
const files = readdirSync(source).filter((f) => f.endsWith('.mjs'));
for (const plugin of readdirSync(join(root, 'plugins'))) {
  if (!existsSync(join(root, 'plugins', plugin, 'hooks', 'guard-profiles.json'))) continue;
  const target = join(root, 'plugins', plugin, 'scripts', 'agent-guard');
  mkdirSync(target, { recursive: true });
  for (const file of files) copyFileSync(join(source, file), join(target, file));
  console.log(`copied ${files.length} files to plugins/${plugin}/scripts/agent-guard/`);
}
