// What the simulated pedal holds in the demo: 100 presets with made-up names, built from the catalogue in use (the
// shipped one: each preset takes the next effect of every module, with the effect's defaults). No preset or preset
// name here comes from a pedal.
import { createFactoryState } from './protocol/sim/pedal.js';
import { forLibrary, type CatalogFile } from './catalog';

const FIRST = ['Warm', 'Cold', 'Blue', 'Dark', 'Soft', 'Loud', 'Slow', 'Wide', 'Thin', 'Deep'];
const SECOND = ['Glass', 'Brick', 'Tape', 'River', 'Cloud'];

/** The made-up name of preset n (0-49): "Warm Glass", "Cold Brick", … */
export const demoName = (n: number) => `${FIRST[n % FIRST.length]} ${SECOND[Math.floor(n / FIRST.length) % SECOND.length]}`;

/** The simulated pedal's content: each user preset equals the factory preset of the same number, as on a new pedal. */
export function createDemoState(catalog: CatalogFile | null) {
  const state = createFactoryState({ catalog: forLibrary(catalog) });
  state.presets.forEach((p, i) => {
    p.name = demoName(i % 50);
  });
  return state;
}
