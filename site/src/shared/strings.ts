// All texts of the interface. Components have no text of their own.
// A text with a value is a function. Names, descriptions and full texts come from the plugins, so they are not here.
import type {
  AgentToolsFact,
  ArtifactType,
  Facts,
  HookFact,
  HookKind,
  McpServerFact,
  OtherPartKind,
  SkillStartFact,
} from './types.ts';

const SITE_NAME = 'dev-digest-ai-marketplace';

const TYPES: Record<ArtifactType, string> = {
  plugin: 'plugin',
  skill: 'skill',
  command: 'command',
  agent: 'agent',
  hooks: 'hooks',
  mcp: 'MCP server',
};

const HOOK_ACTIONS: Record<HookKind, string> = {
  command: 'runs',
  http: 'sends a request to',
  mcp_tool: 'calls the MCP tool',
  prompt: 'asks a model',
  agent: 'starts an agent with this task',
};

const selected = (count: number) => (count ? ` (${count})` : '');

export const strings = {
  // Every page
  siteName: SITE_NAME,
  viewOnGitHub: 'View on GitHub',
  /** The type label on a card, on a page and in a list of components. */
  types: TYPES,
  loading: 'Loading…',
  noDescription: 'No description',

  /** The `<title>` and the description of the pages. The build writes them into the HTML files. */
  pages: {
    catalog: {
      title: `Plugin catalog · ${SITE_NAME}`,
      description: 'Find a plugin, skill or agent for Claude Code, read what it does, and copy the install commands.',
    },
    notFound: { title: `Not found · ${SITE_NAME}` },
    artifactTitle: (name: string, type: ArtifactType) =>
      // The name of a hooks artifact already ends with "hooks".
      `${name}${type === 'hooks' ? '' : ` (${TYPES[type]})`} · ${SITE_NAME}`,
  },

  // Nothing to show (AC-18). The objects are the properties of `Message`.
  nothingFound: {
    title: 'Nothing found.',
    text: 'Try other words, or ask for it. The request opens on GitHub, and you send it there.',
  },
  requestOnGitHub: 'Request it on GitHub',
  /** The title of the new issue (AC-19). */
  requestTitle: (query: string) => `Request: ${query}`,
  noPlugins: {
    title: 'No plugins yet.',
    text: 'New plugins appear here after they are added to the marketplace.',
  },
  notFound: {
    title: 'This artifact does not exist or was removed.',
    text: 'The link may be old, or the name may have changed.',
  },
  openCatalog: 'Open the full catalog',
  loadFailed: {
    title: 'The catalog could not be loaded.',
    text: 'Check your connection, then try again.',
  },
  tryAgain: 'Try again',

  catalog: {
    heading: 'Find a plugin, skill or agent for Claude Code',
    searchLabel: 'What do you need?',
    searchPlaceholder: 'I need a skill for database design',
    /** The names of the filter groups. */
    filterGroups: { type: 'Type', plugin: 'Plugin', category: 'Category' },
    /** The options of the group "Type". */
    typeOptions: {
      plugin: 'Plugins',
      skill: 'Skills',
      command: 'Commands',
      agent: 'Agents',
      hooks: 'Hooks',
      mcp: 'MCP servers',
    } satisfies Record<ArtifactType, string>,
    /** The button on a small screen, with the number of selected filters. */
    showFilters: (count: number) => `Show filters${selected(count)}`,
    hideFilters: (count: number) => `Hide filters${selected(count)}`,
    /** For screen readers: the name of the part with the cards. */
    resultsLabel: 'Results',
    results: (count: number) => (count === 1 ? '1 result' : `${count} results`),
    clear: 'Clear search and filters',
    /** On the card of a component. The card of a plugin shows only the name. */
    inPlugin: (plugin: string) => `in ${plugin}`,
    /** Before the matched keywords, and before a piece of the full text. */
    keywords: 'Keywords:',
    inTheText: 'In the text:',
  },

  artifact: {
    back: 'Back to the catalog',
    /** `file` is the last part of the source link, for example `SKILL.md`. */
    viewFile: (file: string) => `View ${file} on GitHub`,
    viewFolder: 'View the plugin folder on GitHub',

    fullText: 'Full text',
    noFullText: 'This artifact has no text.',
    /** An image is never loaded. */
    image: (description: string) => (description ? `Image: ${description}` : 'Image without a description'),
    /** For screen readers: the names of boxes that scroll. */
    tableLabel: 'Table',
    codeLabel: 'Code',
    /** Footnotes in Markdown. */
    footnotes: 'Footnotes',
    footnoteBack: (number: number) => `Back to the text of note ${number}`,

    install: 'Install',
    /** Two texts, because the name of the plugin between them is a link (AC-17). */
    wholePluginBefore: 'This installs the whole plugin',
    wholePluginAfter: {
      skill: ', not only this skill.',
      command: ', not only this command.',
      agent: ', not only this agent.',
      hooks: ', not only these hooks.',
      mcp: ', not only this MCP server.',
    } satisfies Record<Exclude<ArtifactType, 'plugin'>, string>,
    addStep: '1. Add this marketplace, once',
    /** `repository` and `marketplace` come from the data file of the page. */
    addCommand: (repository: string) => `/plugin marketplace add ${repository}`,
    installStep: '2. Install the plugin',
    installCommand: (plugin: string, marketplace: string) => `/plugin install ${plugin}@${marketplace}`,
    copy: 'Copy',
    copied: 'Copied',
    /** For screen readers, because the page has two buttons with the same text. */
    copyLabel: (command: string) => `Copy ${command}`,
    copiedLabel: (command: string) => `Copied ${command}`,

    /** On the page of a plugin, and on the page of a component. */
    components: 'In this plugin',
    otherComponents: 'Also in this plugin',
  },

  /** "What it does on your machine" (AC-14) */
  facts: {
    heading: 'What it does on your machine',
    intro: 'These facts cover the whole plugin, because the whole plugin is installed.',
    none: 'None',
    rows: {
      hooks: 'Hooks',
      mcpServers: 'MCP servers',
      agentTools: 'Agent tools',
      agentModels: 'Agent model',
      skillStart: 'Skill start',
      scripts: 'Script files',
      otherParts: 'Other parts',
      otherPlugins: 'Other plugins',
    } satisfies Record<keyof Facts, string>,
    /** After the name of the event, and before `value`: "PreToolUse" + ", for Bash, runs". */
    hookAction: ({ matcher, kind, inside }: HookFact) =>
      [
        '',
        ...(inside ? [`after the ${TYPES[inside.type]} ${inside.name} starts`] : []),
        ...(matcher ? [`for ${matcher}`] : []),
        HOOK_ACTIONS[kind],
      ].join(', '),
    /** After the name of the server, and before `value`. */
    mcpAction: { command: 'runs', url: 'connects to', bundle: 'runs the package' } satisfies Record<
      McpServerFact['kind'],
      string
    >,
    /** Before `headersCommand`. */
    mcpHeaders: 'To create the request headers, it runs',
    /** After the name of the agent. */
    agentTools: ({ tools, except }: Pick<AgentToolsFact, 'tools' | 'except'>) => {
      const allowed = tools === 'all' ? 'All tools' : tools.join(', ') || 'No tools';
      if (!except.length) return allowed;
      return `${allowed}${tools === 'all' ? '' : ','} except ${except.join(', ')}`;
    },
    skillStart: {
      user: 'Only you can start it',
      claude: 'Only Claude can start it',
      both: 'You or Claude can start it',
    } satisfies Record<SkillStartFact['start'], string>,
    /** Before the name of the part. */
    otherParts: {
      monitor: 'Background monitor',
      'lsp-server': 'Language server',
      theme: 'Theme',
      'output-style': 'Output style',
      workflow: 'Workflow',
      channel: 'Message channel',
      program: 'Program in the command path',
      mod: 'Code that runs inside Claude Code',
      'user-config': 'Value that the plugin asks you for',
      'npm-package': 'npm package',
      'manifest-field': 'Other field in plugin.json',
      'external-source': 'The plugin files are in another place, so these facts are not known',
    } satisfies Record<OtherPartKind, string>,
  },
};
