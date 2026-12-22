// The data contract between scripts/build-index.mjs, which writes the data, and the site, which reads it.
//
// Files, relative to the site root:
//   data/catalog.json     Catalog
//   data/<path>.json      ArtifactDetail, where <path> is ArtifactSummary.path
//   data/words.txt        the word list of the full texts
//
// data/words.txt has one line for each word, sorted by character code:
//   <word> <number> <number> …
// A number is a position in Catalog.artifacts, from 0. The numbers of a line grow. A word is a match of
// /[\p{L}\p{N}]+/gu in the text in lower case. The file is empty when there are no words.
//
// All texts and names come from plugins, so they are not trusted: show them as text, never as HTML.

/** The same codes are the values of `?type=` in the catalog address. */
export type ArtifactType = 'plugin' | 'skill' | 'command' | 'agent' | 'hooks' | 'mcp';

export interface ArtifactSummary {
  /**
   * The address of the artifact, without a slash at the start or the end: `plugins/<plugin>` or
   * `plugins/<plugin>/<skills|commands|agents|mcp>/<name>` or `plugins/<plugin>/hooks`.
   * The page is `<path>/`, and the data file is `data/<path>.json`.
   */
  path: string;
  type: ArtifactType;
  /** Without the plugin prefix, for example `review:security`. For hooks it is `<plugin> hooks`. */
  name: string;
  /** The name of the plugin. A plugin has its own name here. */
  plugin: string;
  /** Missing when the author wrote none. */
  description?: string;
  /** The keywords of the plugin, each one once. Can be empty. */
  keywords: string[];
  /** The category of the plugin. */
  category?: string;
}

/** What each data file with JSON has. The install commands of a page need it. */
export interface MarketplaceInfo {
  schema: 1;
  /** The marketplace name, for `/plugin install <plugin>@<marketplace>`. */
  marketplace: string;
  /** `owner/name` on GitHub, for `/plugin marketplace add <repository>`. */
  repository: string;
}

/** `data/catalog.json` */
export interface Catalog extends MarketplaceInfo {
  /** In the order of the marketplace: each plugin, then its components. */
  artifacts: ArtifactSummary[];
}

/** `data/<path>.json` */
export interface ArtifactDetail extends MarketplaceInfo, ArtifactSummary {
  /** The address of the artifact on GitHub: a file, or a folder for a plugin. */
  source: string;
  /** Markdown without the frontmatter, or the configuration of hooks and MCP servers as JSON. */
  fullText: string;
  format: 'markdown' | 'json';
  /** What the whole plugin does, also on the page of a component. */
  facts: Facts;
  /** The page of the plugin, in the same form as `path`. */
  pluginPath: string;
  /** All components of the plugin. On the page of a component, this list holds the component too. */
  components: ComponentLink[];
}

export type ComponentLink = Pick<ArtifactSummary, 'path' | 'type' | 'name'>;

/** One field for each row of AC-14. An empty list means "None". */
export interface Facts {
  hooks: HookFact[];
  mcpServers: McpServerFact[];
  /** One item for each agent. */
  agentTools: AgentToolsFact[];
  /** Only the agents that set a model. */
  agentModels: AgentModelFact[];
  /** One item for each skill and each command. */
  skillStart: SkillStartFact[];
  /** Paths in the plugin folder, for example `scripts/check.sh`. */
  scripts: string[];
  otherParts: OtherPartFact[];
  /** All plugins that the install adds, also the dependencies of dependencies. */
  otherPlugins: OtherPluginFact[];
}

export interface HookFact {
  /** For example `PreToolUse`. */
  event: string;
  /** The filter of the event, for example `Write|Edit`. Missing when the hook runs each time. */
  matcher?: string;
  kind: HookKind;
  /**
   * By kind: the command with its arguments, the address, `<server>/<tool>`, or the text of the prompt
   * (`prompt` and `agent`).
   */
  value: string;
  /** Set when the hook is inside a skill or a command. It then runs only after this one starts. */
  inside?: { type: 'skill' | 'command'; name: string };
}

export type HookKind = 'command' | 'http' | 'mcp_tool' | 'prompt' | 'agent';

export interface McpServerFact {
  name: string;
  /**
   * `command`: runs on the user's machine. `url`: a server on the network.
   * `bundle`: a packaged server (`.mcpb` or `.dxt`); its command is inside the package.
   */
  kind: 'command' | 'url' | 'bundle';
  /** By kind: the command with its arguments, the address, or the path or address of the package. */
  value: string;
  /** Only for `url`: a command that runs on the user's machine to create the request headers. */
  headersCommand?: string;
}

export interface AgentToolsFact {
  agent: string;
  /** `all` when the agent has no list of allowed tools. */
  tools: 'all' | string[];
  /** Tools that the agent cannot use, also when they are in `tools`. Can be empty. */
  except: string[];
}

export interface AgentModelFact {
  agent: string;
  model: string;
}

export interface SkillStartFact {
  type: 'skill' | 'command';
  name: string;
  /** `user`: only the user. `claude`: only Claude. `both`: the user or Claude. */
  start: 'user' | 'claude' | 'both';
}

export interface OtherPartFact {
  kind: OtherPartKind;
  /** The name of the part, or its path when it has no name. */
  name: string;
  /** See `OtherPartKind`. */
  detail?: string;
}

export type OtherPartKind =
  /** A command that runs in the background. `detail`: the command. */
  | 'monitor'
  /** A language server. `detail`: the command. */
  | 'lsp-server'
  | 'theme'
  | 'output-style'
  | 'workflow'
  /** A message channel. `detail`: the name of its MCP server. */
  | 'channel'
  /** A program in `bin/`, added to the command path. */
  | 'program'
  /** Code that runs inside Claude Code. `name`: its path. */
  | 'mod'
  /** A value that the plugin asks the user for. `detail`: its label. */
  | 'user-config'
  /** An npm package that is installed with the plugin. `detail`: the version range. */
  | 'npm-package'
  /** A field of `plugin.json` that needs a look. `detail`: its value as JSON. */
  | 'manifest-field'
  /** The plugin files are in another place, so its parts are not known. `name`: that place, as JSON. */
  | 'external-source';

export interface OtherPluginFact {
  name: string;
  /** The page of the plugin, in the same form as `ArtifactSummary.path`. */
  path: string;
}
