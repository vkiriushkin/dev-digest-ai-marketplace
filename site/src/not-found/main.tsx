import { HOME, Message, Shell, mount } from '../shared/Shell.tsx';
import { strings } from '../shared/strings.ts';

mount(
  <Shell>
    <Message heading="h1" {...strings.notFound}>
      <a className="button button-primary" href={HOME}>
        {strings.openCatalog}
      </a>
    </Message>
  </Shell>,
);
