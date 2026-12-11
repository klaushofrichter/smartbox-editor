/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

const version = process.env.VITE_APP_VERSION ?? 'development build';

/** The version as a <meta> tag in both pages, so that a release check can read it without running the app. */
const versionMeta: Plugin = {
  name: 'app-version-meta',
  transformIndexHtml: (html) => html.replace('</head>', `  <meta name="app-version" content="${version}" />\n  </head>`),
};

export default defineConfig({
  plugins: [svelte(), versionMeta],
  // GitHub Pages serves the app at https://klaushofrichter.github.io/smartbox-editor/
  base: '/smartbox-editor/',
  // two pages: the app, and the terms of use on a page of their own
  build: { rollupOptions: { input: { main: 'index.html', terms: 'terms.html' } } },
  // unit tests only; the browser tests in e2e/ run with Playwright, the library's own tests with node --test
  test: { include: ['src/**/*.test.ts'] },
});
