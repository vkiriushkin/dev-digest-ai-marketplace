import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const yaml = createRequire(new URL('../site/package.json', import.meta.url))('yaml');
const read = (path) => yaml.parse(readFileSync(new URL(`../.github/${path}`, import.meta.url), 'utf8'));

const pages = read('workflows/pages.yml');
const validate = read('workflows/validate.yml');
const { 'build-site': build, 'test-site': tests, 'publish-site': publish } = pages.jobs;

const steps = (workflow) => Object.values(workflow.jobs).flatMap((job) => job.steps);
const actions = (workflow) => steps(workflow).flatMap((step) => step.uses ?? []);
const uploads = (job) => job.steps.filter((step) => step.uses?.startsWith('actions/upload-pages-artifact@'));

test('AC-3: the site is published only after the build and the tests pass', () => {
  assert.deepEqual(publish.needs, ['build-site', 'test-site']);
  // With one of these functions, the job can start after a failed job.
  assert.doesNotMatch(publish.if, /always|failure|cancelled/);
  for (const job of [build, tests]) {
    for (const part of [job, ...job.steps]) assert.equal(part['continue-on-error'], undefined);
  }
});

test('AC-3: the build job makes the site, and the test job runs all tests', () => {
  const commands = (job) => job.steps.flatMap((step) => step.run ?? []);
  assert.deepEqual(commands(build), ['npm ci --ignore-scripts', 'npm run typecheck', 'npm run build']);
  assert.ok(commands(tests).includes('npm test'));
  assert.ok(commands(tests).includes('npm run test:e2e'));
});

test('AC-2: each commit on main starts the workflow', () => {
  assert.deepEqual(pages.on, { pull_request: null, push: { branches: ['main'] }, workflow_dispatch: null });
});

test('the site is published only from main, and only when the repository is public', () => {
  const condition =
    "github.event_name != 'pull_request' && github.ref == 'refs/heads/main' && !github.event.repository.private";
  assert.equal(publish.if, condition);
  assert.deepEqual(uploads(build).map((step) => step.if), [condition]);
});

test('only site/dist is uploaded', () => {
  assert.deepEqual(uploads(build).map((step) => step.with), [{ path: 'site/dist' }]);
  assert.equal(actions(pages).filter((name) => name.includes('upload')).length, 1);
});

test('only publish-site has write permissions', () => {
  assert.deepEqual(pages.permissions, { contents: 'read' });
  assert.deepEqual(publish.permissions, { pages: 'write', 'id-token': 'write' });
  for (const [name, job] of Object.entries(pages.jobs)) {
    if (name !== 'publish-site') assert.equal(job.permissions, undefined, name);
  }
});

test('each action has a full commit SHA, and both workflows use the same commits', () => {
  for (const name of [...actions(pages), ...actions(validate)]) assert.match(name, /^actions\/[\w-]+@[0-9a-f]{40}$/);
  const shared = (workflow) => [...new Set(actions(workflow).filter((a) => /\/(checkout|setup-node)@/.test(a)))].sort();
  assert.deepEqual(shared(pages), shared(validate));
});

test('validate.yml has no steps of the site', () => {
  assert.deepEqual(Object.keys(validate.jobs), ['validate']);
  for (const step of steps(validate)) assert.doesNotMatch(JSON.stringify(step), /site|playwright/);
});

test('Dependabot updates the site and the actions once a month, with one group for each', () => {
  const { updates } = read('dependabot.yml');
  assert.deepEqual(updates.map((u) => [u['package-ecosystem'], u.directory]), [['npm', '/site'], ['github-actions', '/']]);
  for (const update of updates) {
    assert.equal(update.schedule.interval, 'monthly');
    assert.deepEqual(Object.values(update.groups), [{ patterns: ['*'] }]);
  }
});
