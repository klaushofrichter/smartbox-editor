// Builds the simulated pedal for the browser tests (e2e/fake-midi.entry.ts) into one script that a test injects
// into the page before the editor loads.
import { build } from 'vite';

export default async function globalSetup() {
  await build({
    configFile: false,
    logLevel: 'warn',
    build: {
      outDir: 'e2e/.build',
      emptyOutDir: true,
      minify: false,
      lib: { entry: 'e2e/fake-midi.entry.ts', formats: ['iife'], name: 'fakeMidi', fileName: () => 'fake-midi.js' },
    },
  });
}
