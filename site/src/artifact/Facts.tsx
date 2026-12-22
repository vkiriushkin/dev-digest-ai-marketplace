import type { ReactNode } from 'react';
import { HOME } from '../shared/Shell.tsx';
import { strings } from '../shared/strings.ts';
import type { Facts } from '../shared/types.ts';

const text = strings.facts;

/** "What it does on your machine" (AC-14) */
export function FactList({ facts }: { facts: Facts }) {
  return (
    <section>
      <h2>{text.heading}</h2>
      <p className="muted small">{text.intro}</p>
      <dl className="facts small">
        <Row
          name={text.rows.hooks}
          items={facts.hooks.map((hook) => (
            <>
              <strong>{hook.event}</strong>
              {text.hookAction(hook)}
              <Value>{hook.value}</Value>
            </>
          ))}
        />
        <Row
          name={text.rows.mcpServers}
          items={facts.mcpServers.map((server) => (
            <>
              <Name>{server.name}</Name> {text.mcpAction[server.kind]}
              <Value>{server.value}</Value>
              {server.headersCommand && (
                <>
                  {text.mcpHeaders}
                  <Value>{server.headersCommand}</Value>
                </>
              )}
            </>
          ))}
        />
        <Row
          name={text.rows.agentTools}
          items={facts.agentTools.map((item) => (
            <>
              <Name>{item.agent}</Name>: {text.agentTools(item)}
            </>
          ))}
        />
        <Row
          name={text.rows.agentModels}
          items={facts.agentModels.map((item) => (
            <>
              <Name>{item.agent}</Name>: {item.model}
            </>
          ))}
        />
        <Row
          name={text.rows.skillStart}
          items={facts.skillStart.map((item) => (
            <>
              <Name>{item.name}</Name>: {text.skillStart[item.start]}
            </>
          ))}
        />
        <Row
          name={text.rows.scripts}
          items={facts.scripts.map((path) => (
            <Name>{path}</Name>
          ))}
        />
        <Row
          name={text.rows.otherParts}
          items={facts.otherParts.map((part) => (
            <>
              {text.otherParts[part.kind]}: <Name>{part.name}</Name>
              {part.detail && <Value>{part.detail}</Value>}
            </>
          ))}
        />
        <Row
          name={text.rows.otherPlugins}
          items={facts.otherPlugins.map((plugin) => (
            <a className="mono" href={`${HOME}${plugin.path}/`}>
              {plugin.name}
            </a>
          ))}
        />
      </dl>
    </section>
  );
}

function Row({ name, items }: { name: string; items: ReactNode[] }) {
  return (
    <div className="fact">
      <dt>{name}</dt>
      <dd className="break">
        {items.length ? (
          <ul className="plain-list">
            {/* The list never changes, so the position is a good key. */}
            {items.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        ) : (
          <span className="muted">{text.none}</span>
        )}
      </dd>
    </div>
  );
}

const Name = ({ children }: { children: string }) => <span className="mono">{children}</span>;

/** A command, an address or a text, on its own line */
const Value = ({ children }: { children: string }) => (
  <div>
    <code className="code fact-value">{children}</code>
  </div>
);
