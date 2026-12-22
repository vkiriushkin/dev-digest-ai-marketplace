import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { artifactPages, catalogData, contentSecurityPolicy, pageTitles } from './vite/plugins.ts';

const site = import.meta.dirname;

export default defineConfig(({ mode }) => {
  const sample = mode === 'sample';
  const catalog = {
    root: sample ? join(site, 'fixtures/marketplace') : join(site, '..'),
    files: new Map<string, string>(),
  };
  return {
    root: site,
    base: '/dev-digest-ai-marketplace/',
    appType: 'mpa',
    // The site has no settings from the environment.
    envDir: false,
    input: readdirSync(site)
      .filter((file) => file.endsWith('.html'))
      .map((file) => join(site, file)),
    build: {
      // Two folders, so that sample data cannot be published by mistake.
      outDir: sample ? 'dist-sample' : 'dist',
      // The content security policy blocks `data:` addresses, so keep small files as files.
      assetsInlineLimit: 0,
    },
    plugins: [react(), catalogData(catalog), pageTitles(), artifactPages(catalog), contentSecurityPolicy()],
  };
});
