import ReactMarkdown, { type Components, type ExtraProps, type Options } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { strings } from '../shared/strings.ts';
import { NOTE_PREFIX, headingIds, prefixAnchor, safeLink } from './links.ts';

type HtmlElement = NonNullable<ExtraProps['node']>;
type HtmlNode = HtmlElement['children'][number];

/** The parts of a Markdown node that this file needs. */
interface MarkdownNode {
  type: string;
  value?: string;
  identifier?: string;
  children?: MarkdownNode[];
  position?: { start: { offset?: number }; end: { offset?: number } };
  data?: { hProperties: { className: string[] } };
}

const text = strings.artifact;
const LABEL_ID = `${NOTE_PREFIX}label`;
const SOURCE_CLASS = 'markdown-source';

/**
 * Shows Markdown from a plugin. The text is not trusted: no HTML from it becomes an element, links follow `safeLink`,
 * and nothing loads from another host. Never add `rehype-raw` here.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, showHiddenParts]}
        remarkRehypeOptions={REHYPE_OPTIONS}
        rehypePlugins={[setIdsAndLevels]}
        urlTransform={(url) => safeLink(url)}
        components={COMPONENTS}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

const REHYPE_OPTIONS: Options['remarkRehypeOptions'] = {
  clobberPrefix: NOTE_PREFIX,
  footnoteLabel: text.footnotes,
  footnoteLabelTagName: 'h3',
  footnoteLabelProperties: {},
  footnoteBackLabel: (index) => text.footnoteBack(index + 1),
};

const COMPONENTS: Components = {
  a({ node: _node, href, children, ...props }) {
    // `urlTransform` removes an address that is not allowed. The link is then only its text.
    if (!href) return <span>{children}</span>;
    const rel = href.startsWith('#') ? undefined : 'noopener noreferrer';
    return (
      <a {...props} href={href} rel={rel}>
        {children}
      </a>
    );
  },
  img: ({ alt, title }) => <span className="muted">{text.image([alt, title].filter(Boolean).join(' · '))}</span>,
  // The box of a task list
  input: ({ checked }) => <span>{checked ? '☑' : '☐'}</span>,
  code: ({ children }) => <code className="code">{children}</code>,
  pre({ node, children }) {
    const code = node?.children[0];
    const isSource = code?.type === 'element' && [code.properties.className].flat().includes(SOURCE_CLASS);
    // The author can write a text after the language. Markdown does not show it.
    const note = code?.type === 'element' ? (code.data as { meta?: string } | undefined)?.meta : undefined;
    return (
      <>
        {note && <p className="muted small">{note}</p>}
        <CodeBox wrap={isSource}>{children}</CodeBox>
      </>
    );
  },
  table: ({ children }) => (
    <div className="scroll-box" role="group" aria-label={text.tableLabel} tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
};

/** Long lines scroll inside the box. With `wrap`, they continue on the next line. */
export function CodeBox({ wrap = false, children }: { wrap?: boolean; children: React.ReactNode }) {
  return (
    <pre className={`scroll-box ${wrap ? 'wrap' : ''}`} role="group" aria-label={text.codeLabel} tabIndex={0}>
      {children}
    </pre>
  );
}

/**
 * A text can hold instructions that Claude reads and a visitor does not see. This step shows them as text:
 * - raw HTML and HTML comments;
 * - link addresses and footnotes that nothing uses. `[//]: # (text)` is a well-known way to write a comment.
 */
function showHiddenParts() {
  return (root: unknown, file: { value: unknown }) => {
    const source = String(file.value);
    const tree = root as MarkdownNode;
    const shown = findShown(tree);

    const change = (parent: MarkdownNode) => {
      parent.children = parent.children?.map((node) => {
        const isHidden = node.type === 'definition' || node.type === 'footnoteDefinition';
        if (isHidden && !shown.has(node)) {
          return sourceBox(source.slice(node.position?.start.offset, node.position?.end.offset));
        }
        if (node.type === 'html') {
          // Inside a line, the HTML stays in the line.
          const isBlock = ['root', 'blockquote', 'listItem', 'footnoteDefinition'].includes(parent.type);
          return isBlock ? sourceBox(node.value ?? '') : { type: 'text', value: node.value };
        }
        change(node);
        return node;
      });
    };
    change(tree);
  };
}

const sourceBox = (value: string): MarkdownNode => ({
  type: 'code',
  value,
  data: { hProperties: { className: [SOURCE_CLASS] } },
});

/** The link addresses and footnotes that the text uses. When a name is there twice, Markdown uses the first one. */
function findShown(tree: MarkdownNode): Set<MarkdownNode> {
  const byName = new Map<string, MarkdownNode>();
  const nameOf = (kind: string, node: MarkdownNode) => `${kind} ${node.identifier?.toUpperCase()}`;
  const collect = (node: MarkdownNode) => {
    if (node.type === 'definition' || node.type === 'footnoteDefinition') {
      const name = nameOf(node.type, node);
      if (!byName.has(name)) byName.set(name, node);
    }
    node.children?.forEach(collect);
  };
  collect(tree);

  const shown = new Set<MarkdownNode>();
  const use = (name: string) => {
    const node = byName.get(name);
    if (!node || shown.has(node)) return;
    shown.add(node);
    node.children?.forEach(visit);
  };
  const visit = (node: MarkdownNode) => {
    if (node.type === 'linkReference' || node.type === 'imageReference') use(nameOf('definition', node));
    if (node.type === 'footnoteReference') use(nameOf('footnoteDefinition', node));
    // A footnote counts only when a visible part of the text uses it.
    if (node.type !== 'footnoteDefinition') node.children?.forEach(visit);
  };
  visit(tree);
  return shown;
}

/** The page has its own levels 1 and 2, so the highest heading of the text gets level 3. All ids get a prefix. */
function setIdsAndLevels() {
  return (root: { children: unknown[] }) => {
    const elements: HtmlElement[] = [];
    const collect = (nodes: HtmlNode[]) => {
      for (const node of nodes) {
        if (node.type !== 'element') continue;
        elements.push(node);
        collect(node.children);
      }
    };
    collect(root.children as HtmlNode[]);

    const isLabel = (element: HtmlElement) => element.properties.id === 'footnote-label';
    const headings = elements.filter((element) => /^h[1-6]$/.test(element.tagName) && !isLabel(element));
    const levelOf = (heading: HtmlElement) => Number(heading.tagName[1]);
    const highest = Math.min(...headings.map(levelOf));
    const idOf = headingIds();
    for (const heading of headings) {
      heading.properties.id = idOf(textOf(heading));
      heading.tagName = `h${Math.min(6, levelOf(heading) - highest + 3)}`;
    }

    for (const { tagName, properties } of elements) {
      if (properties.id === 'footnote-label') properties.id = LABEL_ID;
      if (properties.ariaDescribedBy) properties.ariaDescribedBy = [LABEL_ID];
      // The links of footnotes already have the prefix. Markdown cannot set these two properties.
      const isNote = 'dataFootnoteRef' in properties || 'dataFootnoteBackref' in properties;
      if (tagName === 'a' && !isNote) properties.href = prefixAnchor(String(properties.href));
    }
  };
}

function textOf(node: HtmlNode): string {
  if (node.type === 'text') return node.value;
  return node.type === 'element' ? node.children.map(textOf).join('') : '';
}
