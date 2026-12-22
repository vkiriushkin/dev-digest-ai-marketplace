/**
 * Onion Architecture rules for a TypeScript backend (skill: onion-architecture).
 *
 * Rule names are the rule IDs from SKILL.md, so a violation maps 1:1 to a rule.
 * dependency-cruiser must already be installed in the project.
 * Run it from the backend package root (the folder with package.json and
 * tsconfig.json). All paths below are relative to that folder:
 *
 *   ./node_modules/.bin/depcruise --config <path to this file> src
 *
 * Add `--output-type err-long` for the "why" text of each rule.
 * If the project uses other folder names or has a shared pure package, copy this
 * file into the project and change the copy.
 */

/**
 * Source folder of a shared pure package, relative to the backend package root,
 * for example '../pricing-core/src'. null = no such package, ONION-CORE-01 is off.
 * Only its `adapters/` subfolder may use external SDKs and I/O.
 */
const SHARED_PURE_PACKAGE = null;

/** Packages and folders that belong to the outer ring (infrastructure). */
const INFRA_PACKAGES =
  'node_modules/(fastify|@fastify|fastify-[^/]+|drizzle-orm|postgres|octokit|@octokit|openai|@anthropic-ai|stripe|simple-git|p-queue|dotenv|zod)/';
const INFRA_FOLDERS = '^src/(db|adapters|platform)/';
const IO_BUILTINS = '^(node:)?(fs|fs/promises|child_process|net|http|https|dns|worker_threads)$';

/**
 * Inner-ring files of a module: domain and ports. Legacy `helpers.ts`
 * files hold pure functions, so the skill counts them as domain too.
 */
const INNER_RING = '^src/modules/[^/]+/(domain\\.ts|domain/|ports\\.ts|helpers\\.ts)';

/** Files that are allowed to use Drizzle inside a module. */
const REPOSITORY_FILES = ['/repository\\.ts$', '/repository/', '\\.repo\\.ts$'];

/** ONION-CORE-01 rules. Empty when SHARED_PURE_PACKAGE is null. */
function sharedPurePackageRules(folder) {
  if (!folder) return [];
  const root = `^${folder.replace(/\/+$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/`;
  const from = { path: root, pathNot: `${root}adapters/` };
  return [
    {
      name: 'ONION-CORE-01',
      severity: 'error',
      comment:
        'The shared pure package must not import backend code, the DB or external SDKs. ' +
        'Only its adapters/ folder may use an SDK.',
      from,
      to: {
        path: [
          '^src/(?!shared/)',
          'node_modules/(fastify|drizzle-orm|postgres|octokit|@octokit|stripe|simple-git|openai|@anthropic-ai)/',
        ],
      },
    },
    {
      name: 'ONION-CORE-01-io',
      severity: 'error',
      comment: 'The shared pure package must not do I/O. Pass side effects in through a port.',
      from,
      to: { dependencyTypes: ['core'], path: IO_BUILTINS },
    },
  ];
}

module.exports = {
  forbidden: [
    {
      name: 'ONION-DOM-01',
      severity: 'error',
      comment:
        'Domain and ports (inner rings) must not depend on frameworks, the DB, adapters, platform or I/O. ' +
        'Move the infrastructure code out, or define a port and let an adapter implement it.',
      from: { path: INNER_RING },
      to: { path: [INFRA_PACKAGES, INFRA_FOLDERS] },
    },
    {
      name: 'ONION-DOM-01-io',
      severity: 'error',
      comment: 'Domain and ports must not do I/O (fs, child_process, network). Use a port.',
      from: { path: INNER_RING },
      to: { dependencyTypes: ['core'], path: IO_BUILTINS },
    },
    {
      name: 'ONION-DOM-03',
      severity: 'error',
      comment:
        'Domain and ports must not import application or infrastructure files of a module ' +
        '(service, routes, repository).',
      from: { path: INNER_RING },
      to: { path: '^src/modules/[^/]+/(service\\.ts|routes\\.ts|repository\\.ts|repository/|[^/]+\\.repo\\.ts)' },
    },
    {
      name: 'ONION-APP-05',
      severity: 'error',
      comment:
        'Application files (service.ts) must not import repository files, not even of their own module. ' +
        'Depend on the repository port in ports.ts; the plugin setup or the container passes the instance.',
      from: { path: '/service\\.ts$' },
      to: { path: REPOSITORY_FILES },
    },
    {
      name: 'ONION-DB-01',
      severity: 'error',
      comment:
        'Drizzle and the DB schema are used only in repository files (repository.ts, repository/, *.repo.ts). ' +
        'Routes and services call a repository method instead.',
      from: { path: '^src/modules/', pathNot: REPOSITORY_FILES },
      to: { path: ['node_modules/drizzle-orm/', '^src/db/'] },
    },
    {
      name: 'ONION-ADP-01',
      severity: 'error',
      comment:
        'Modules must not import concrete adapters (src/adapters/*). Depend on the port interface ' +
        '(src/shared/ports.ts or the module ports.ts) and get the instance from the container.',
      from: { path: '^src/modules/' },
      to: { path: '^src/adapters/', pathNot: '^src/adapters/mocks\\.ts$' },
    },
    {
      name: 'ONION-DEP-02',
      severity: 'error',
      comment:
        "A module must not import another module's repository. Use the other module's service, " +
        'or a shared repository from the container (composition root).',
      from: { path: '^src/modules/([^/]+)/' },
      to: {
        path: '^src/modules/[^/]+/(repository\\.ts|repository/|[^/]+\\.repo\\.ts)',
        pathNot: '^src/modules/$1/',
      },
    },
    ...sharedPurePackageRules(SHARED_PURE_PACKAGE),
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(test|tests)/|\\.test\\.ts$' },
    // Count `import type` too: a domain file that imports a Drizzle type is still coupled to Drizzle.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      extensions: ['.ts', '.js', '.mjs', '.cjs', '.json'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
