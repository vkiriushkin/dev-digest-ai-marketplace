import { useEffect, useState } from 'react';
import { HOME, TypeLabel } from '../shared/Shell.tsx';
import { strings } from '../shared/strings.ts';
import type { ArtifactDetail } from '../shared/types.ts';

const text = strings.artifact;
const COPIED_MS = 2000;

/** The two install commands (AC-15) */
export function Install({ artifact }: { artifact: ArtifactDetail }) {
  const { type, plugin, pluginPath, repository, marketplace } = artifact;
  return (
    <section className="install">
      <h2>{text.install}</h2>
      {type !== 'plugin' && (
        <p className="small break">
          {text.wholePluginBefore}{' '}
          <a className="mono" href={`${HOME}${pluginPath}/`}>
            {plugin}
          </a>
          {text.wholePluginAfter[type]}
        </p>
      )}
      <Step title={text.addStep} command={text.addCommand(repository)} />
      <Step title={text.installStep} command={text.installCommand(plugin, marketplace)} />
    </section>
  );
}

function Step({ title, command }: { title: string; command: string }) {
  // The number of the last copy. A second click starts the two seconds again.
  const [copy, setCopy] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied, copy]);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      return; // The browser blocks the clipboard. The visitor can select the command.
    }
    setCopied(true);
    setCopy((number) => number + 1);
  };

  return (
    <div className="step">
      <p className="step-title small">{title}</p>
      <code className="command mono break">{command}</code>
      <button
        className="button"
        type="button"
        aria-label={copied ? text.copiedLabel(command) : text.copyLabel(command)}
        onClick={onCopy}
      >
        {copied ? text.copied : text.copy}
      </button>
      <span className="visually-hidden" role="status">
        {copied && text.copiedLabel(command)}
      </span>
    </div>
  );
}

/** The components of the plugin, without the artifact of this page (AC-17) */
export function Components({ artifact }: { artifact: ArtifactDetail }) {
  const components = artifact.components.filter(({ path }) => path !== artifact.path);
  if (!components.length) return null;
  return (
    <section>
      <h2 className="components-title">{artifact.type === 'plugin' ? text.components : text.otherComponents}</h2>
      <ul className="plain-list components">
        {components.map(({ path, type, name }) => (
          <li key={path}>
            <a className="mono break" href={`${HOME}${path}/`}>
              {name}
            </a>
            <TypeLabel type={type} />
          </li>
        ))}
      </ul>
    </section>
  );
}
