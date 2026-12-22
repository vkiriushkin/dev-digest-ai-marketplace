import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { strings } from './strings.ts';
import './styles.css';
import type { ArtifactType } from './types.ts';

/** The address of the catalog page. It ends with `/`: the page of an artifact is `${HOME}${path}/`. */
export const HOME = import.meta.env.BASE_URL;
export const REPOSITORY_URL = 'https://github.com/vkiriushkin/dev-digest-ai-marketplace';

/** Shows a page. Each HTML file has `<div id="root">`. */
export function mount(page: ReactNode) {
  const root = document.getElementById('root');
  if (!root) throw new Error('The HTML file needs <div id="root">');
  createRoot(root).render(<StrictMode>{page}</StrictMode>);
}

/** The header and the width of each page. `className` is for the styles of one page. */
export function Shell({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <>
      <header className="site-header">
        <div className="site-header-row">
          <a className="site-name mono" href={HOME}>
            {strings.siteName}
          </a>
          <a className="small" href={REPOSITORY_URL}>
            {strings.viewOnGitHub}
          </a>
        </div>
      </header>
      <main className={`page ${className}`}>{children}</main>
    </>
  );
}

/** The coloured name of a type, for example "skill". */
export function TypeLabel({ type }: { type: ArtifactType }) {
  return <span className={`type-label mono type-${type}`}>{strings.types[type]}</span>;
}

/** The box for "nothing to show" (AC-18). The children are its actions. */
export function Message({
  title,
  text,
  heading: Heading = 'h2',
  children,
}: {
  title: string;
  text: string;
  /** `h1` when the box is the whole page. */
  heading?: 'h1' | 'h2';
  children?: ReactNode;
}) {
  return (
    <div className="message">
      <Heading className="message-title">{title}</Heading>
      <p className="muted">{text}</p>
      {children && <div className="actions">{children}</div>}
    </div>
  );
}
