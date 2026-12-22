import { Shell, mount } from '../shared/Shell.tsx';
import { CatalogPage } from './CatalogPage.tsx';
import './catalog.css';

mount(
  <Shell className="catalog">
    <CatalogPage />
  </Shell>,
);
