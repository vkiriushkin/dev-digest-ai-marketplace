import { HOME, Shell, TypeLabel } from '../shared/Shell.tsx';
import { LoadFailed, Loading, dataUrl, useJson } from '../shared/load.tsx';
import { strings } from '../shared/strings.ts';
import type { ArtifactDetail } from '../shared/types.ts';
import { FactList } from './Facts.tsx';
import { Components, Install } from './Install.tsx';
import { CodeBox, Markdown } from './Markdown.tsx';
import './artifact.css';

const text = strings.artifact;

/** `/<base>/plugins/<plugin>/` → `plugins/<plugin>`. GitHub Pages also serves the address with `index.html`. */
const pathOfPage = () => location.pathname.slice(HOME.length).replace(/\/(index\.html)?$/, '');

export function ArtifactPage() {
  const loaded = useJson<ArtifactDetail>(dataUrl(`${pathOfPage()}.json`));
  return (
    <Shell className="artifact">
      <a className="small back" href={HOME}>
        {text.back}
      </a>
      {loaded.state === 'loading' && <Loading />}
      {loaded.state === 'failed' && <LoadFailed heading="h1" retry={loaded.retry} />}
      {loaded.state === 'ready' && <Artifact artifact={loaded.data} />}
    </Shell>
  );
}

function Artifact({ artifact }: { artifact: ArtifactDetail }) {
  return (
    <>
      <div className="intro">
        <TypeLabel type={artifact.type} />
        <h1 className="artifact-name mono break">{artifact.name}</h1>
        <p className="artifact-description muted break">{artifact.description ?? strings.noDescription}</p>
        <a className="small" href={artifact.source}>
          {sourceLabel(artifact.source)}
        </a>
      </div>
      <div className="columns">
        <div className="column-wide artifact-main">
          <FactList facts={artifact.facts} />
          <section>
            <h2>{text.fullText}</h2>
            <FullText artifact={artifact} />
          </section>
        </div>
        <aside className="column-narrow artifact-side">
          <Install artifact={artifact} />
          <Components artifact={artifact} />
        </aside>
      </div>
    </>
  );
}

function FullText({ artifact: { fullText, format } }: { artifact: ArtifactDetail }) {
  if (!fullText.trim()) return <p className="muted">{text.noFullText}</p>;
  if (format === 'markdown') return <Markdown>{fullText}</Markdown>;
  return (
    <CodeBox>
      <code>{fullText}</code>
    </CodeBox>
  );
}

/** A plugin has a folder. Only a plugin from another repository links to a file, the marketplace list. */
function sourceLabel(source: string): string {
  if (source.includes('/tree/main/')) return text.viewFolder;
  return text.viewFile(decodeURIComponent(source.split('/').at(-1) ?? ''));
}
