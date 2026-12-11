// Shared by the browser tests: the simulated pedal behind WebMIDI, a returning visitor, and a `test` that checks
// after every test that the page logged no error and that the pedal was sent nothing it should not get.
import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { SimulatedPedal } from '../src/lib/protocol/sim/pedal.js';
import type { FakeOptions } from './fake-midi.entry';

const terms = readFileSync('TERMS.md', 'utf8');
export const TERMS_VERSION = /Version (\d{4}-\d{2}-\d{2})/.exec(terms)![1];
export const ACCEPTED_KEY = 'smartbox-editor.terms-accepted';
export const CATALOG_KEY = 'smartbox-editor.catalog';
/** sessionStorage: the About panel was already shown in this browser session. */
export const INFO_SHOWN_KEY = 'smartbox-editor.info-shown';

/** The catalogue shipped with the app, as the tests read it from its file. */
export const SHIPPED = JSON.parse(readFileSync('src/lib/catalog/public-catalog.json', 'utf8')) as {
  counts: Record<string, number>;
  noteDivisions: { values: string[] };
  sources: Record<string, Record<string, string>>;
  modules: { id: number; name: string; effects: { id: number; name: string; params: { id: number; name: string; kind: string; min: number; max: number; default: number; sync: number | null; options?: string[]; unit?: string }[] }[] }[];
};
export const shippedModule = (name: string) => SHIPPED.modules.find((m) => m.name === name)!;
/** The four reads of a connection: the live buffer between two reads of the current preset, then settings and names. */
export const READS = ['12 43', '12 41', '12 43', '12 10', '12 40'];

/** The demo's invented catalogue as a visitor's own file would be: not marked as invented, so a "real" pedal may use it. */
export const TEST_CATALOG = (() => {
  const catalog = JSON.parse(readFileSync('src/lib/catalog/demo-catalog.json', 'utf8'));
  delete catalog.invented;
  catalog.title = 'Test catalogue';
  return catalog;
})();

type FakeHandle = { sim: SimulatedPedal; requests: number; queries: number; unplug(): void; plug(): void; inject(hex: string): void };
declare global {
  interface Window {
    __pedal?: FakeHandle;
  }
}

export const test = base.extend<{ checks: void }>({
  checks: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
      await use();
      // what a host must never send (factory reset, firmware, session start), and what the pedal did not understand
      const pedal = await page.evaluate(() => {
        const sim = window.__pedal?.sim;
        return sim ? { dangerous: sim.dangerous, rejected: sim.rejected, ruleBreaks: sim.ruleBreaks } : null;
      }).catch(() => null);
      if (pedal) expect(pedal).toEqual({ dangerous: [], rejected: [], ruleBreaks: [] });
      // the demo's own simulated pedal counts what it refused
      const refused = await page.locator('.app').getAttribute('data-sim-refused', { timeout: 500 }).catch(() => null);
      if (refused !== null) expect(refused).toBe('0');
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** A visitor who has accepted the terms (no intro panel), later in a browser session (no About panel at the start). */
export const returning = (page: Page) =>
  page.addInitScript(([k, v, s]) => {
    localStorage.setItem(k, v);
    sessionStorage.setItem(s, '1');
  }, [ACCEPTED_KEY, TERMS_VERSION, INFO_SHOWN_KEY]);

/**
 * A simulated pedal behind WebMIDI. The visitor has the invented test catalogue as their own file, which overrides
 * the shipped one, and the pedal has its effects; `catalog: false` leaves the visitor without a file, so the editor
 * uses the shipped catalogue (give the pedal its effects with `realCatalog`).
 */
export async function withPedal(page: Page, options: FakeOptions & { catalog?: boolean } = {}) {
  await returning(page);
  if (options.catalog !== false) await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [CATALOG_KEY, JSON.stringify(TEST_CATALOG)]);
  await page.addInitScript((o) => ((window as unknown as { __pedalOptions: unknown }).__pedalOptions = o), options);
  await page.addInitScript({ path: 'e2e/.build/fake-midi.js' });
}

export const currentPreset = (page: Page) => page.getByTestId('current-preset');
export const presetButton = (page: Page, label: string) => page.locator('.presets li button.pick', { hasText: label });
export const moduleButton = (page: Page, name: string) => page.locator('.chain .mod', { has: page.locator('.mname', { hasText: new RegExp(`^${name}$`) }) });

/** Open the page with a simulated pedal behind WebMIDI and connect to it with the button, as on a first visit. */
export async function connect(page: Page, options: FakeOptions & { catalog?: boolean } = {}) {
  await withPedal(page, options);
  await page.goto('./');
  await page.getByRole('main').getByRole('button', { name: 'Connect device' }).click();
  await expect(currentPreset(page)).toContainText(/[PF]\d\d/, { timeout: 10_000 });
}

/** The first two bytes of every System Exclusive message the pedal received, as "12 43". */
export const receivedOpcodes = (page: Page) =>
  page.evaluate(() => window.__pedal!.sim.received.filter((r) => r.kind === 'message').map((r) => r.bytes.slice(0, 2).map((b: number) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')));

/** Messages that overwrite stored data: settings, save, copy, rename. */
export const PERSISTENT = ['11 11', '11 16', '11 17', '11 4A', '11 4B', '11 4C'];
/** The "Copy to…" button of a row of the preset list. */
export const copyButton = (page: Page, label: string) => page.getByRole('button', { name: `Copy ${label} to…` });

/** Open the demo (the simulated pedal inside the editor); on a phone, through the notice. */
export async function openDemo(page: Page, isMobile: boolean) {
  await returning(page);
  await page.goto('./?demo=1');
  if (isMobile) await page.getByRole('button', { name: 'Show the demo' }).click();
  await expect(currentPreset(page)).toContainText('P01');
}

/** axe-core's WCAG 2.2 AA rules (A and AA of 2.0, 2.1 and 2.2) find nothing, in the light and in the dark theme. */
export async function expectAccessible(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(results.violations.map((v) => `${colorScheme}: ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  }
}
