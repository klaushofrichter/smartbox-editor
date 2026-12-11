import { describe, expect, test } from 'vitest';
import {
  DEMO_CATALOG, USER_CATALOG_KEY, acceptShipped, catalogCounts, chooseCatalog, clearUserCatalog, formatValue, indexOf, paramName,
  loadUserCatalog, saveUserCatalog, snap, validateCatalog, type CatalogFile,
} from './catalog';
import { MODULES } from './protocol/index.js';

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data };
};
const copy = (): CatalogFile => JSON.parse(JSON.stringify(DEMO_CATALOG));
const real = (): CatalogFile => ({ ...copy(), invented: undefined, title: 'A real one', attribution: { text: 'Built from published data.', sources: [{ name: 'Somewhere', url: 'https://example.org', license: 'MIT' }] } });

describe('the invented demo catalogue', () => {
  test('is marked as invented and covers the ten modules', () => {
    expect(DEMO_CATALOG.invented).toBe(true);
    expect(DEMO_CATALOG.notice).toMatch(/Made up/);
    expect(DEMO_CATALOG.modules.map((m) => m.name)).toEqual([...MODULES]);
    expect(catalogCounts(DEMO_CATALOG).effects).toBeGreaterThanOrEqual(20);
    for (const m of DEMO_CATALOG.modules) expect(m.effects.length, m.name).toBeGreaterThanOrEqual(2);
  });

  test('has Sync switches, choices and switches to show every control', () => {
    const params = DEMO_CATALOG.modules.flatMap((m) => m.effects.flatMap((e) => e.params));
    expect(params.some((p) => p.sync != null)).toBe(true);
    expect(params.some((p) => p.kind === 'enum')).toBe(true);
    expect(params.some((p) => p.kind === 'toggle')).toBe(true);
    const index = indexOf(DEMO_CATALOG);
    const delay = DEMO_CATALOG.modules[7].effects[0];
    expect(index.governedBy(7, delay.id, 3).map((p) => p.name)).toEqual(['Time']);
  });
});

describe('checking a catalogue', () => {
  const broken = (change: (c: CatalogFile) => void, message: RegExp) => {
    const c = copy();
    change(c);
    expect(() => validateCatalog(c)).toThrow(message);
  };
  test('refuses what the editor could not send safely', () => {
    expect(() => validateCatalog(null)).toThrow(/not a catalogue/);
    expect(() => validateCatalog({ format: 2, modules: [] })).toThrow(/format 2/);
    expect(() => validateCatalog({ format: 1 })).toThrow(/modules/);
    broken((c) => (c.modules[0].id = 12), /module number 12/);
    broken((c) => (c.modules[1].effects[0].params[0].id = 9), /parameter number 9/);
    broken((c) => (c.modules[1].effects[0].params[0].max = 20000), /beyond/);
    broken((c) => (c.modules[1].effects[0].params[0].default = 101), /default 101 is outside/);
    broken((c) => (c.modules[1].effects[0].params[0].step = 0), /step/);
    broken((c) => (c.modules[1].effects[0].params[0].min = 200), /range or default/);
    broken((c) => (c.modules[6].effects[2].params[2].options = ['one']), /1 options for the values 0 to 2/);
    broken((c) => (c.modules[7].effects[0].params[1].sync = 6), /Sync switch 6/);
    broken((c) => c.modules[0].effects.push(c.modules[0].effects[0]), /twice/);
    broken((c) => (c.modules[0].effects[0].name = ''), /has no name/);
    broken((c) => (c.attribution = { text: '' }), /attribution/);
    broken((c) => (c.modules[1].effects[0].params[0].name = ''), /has no name/);
    broken((c) => (c.noteDivisions = { values: ['1/4'] }), /noteDivisions needs 11 values/);
  });

  test('a parameter known by number only is accepted and called by its number', () => {
    const c = copy();
    const p = c.modules[1].effects[0].params[0];
    p.name = null;
    p.step = null;
    expect(validateCatalog(c)).toBe(c);
    expect(paramName(p)).toBe('Parameter 0');
    expect(paramName(c.modules[1].effects[0].params[1])).toBe('Level');
  });

  test('keeps fields it does not know', () => {
    const c = copy() as CatalogFile & { counts?: unknown };
    c.counts = { modules: 10 };
    (c.modules[0].effects[0].params[0] as unknown as Record<string, unknown>).knob = 2;
    expect(validateCatalog(c)).toBe(c);
  });
});

describe('which catalogue is used', () => {
  const none = async () => null;
  const shipped = (c: CatalogFile | null) => async () => c;

  test('a real pedal never gets the invented catalogue', async () => {
    expect(await chooseCatalog('usb', none, null)).toEqual({ catalog: null, origin: 'none' });
    expect(await chooseCatalog('simulated', none, null)).toEqual({ catalog: DEMO_CATALOG, origin: 'demo' });
    // not even when someone loads the demo's file as their own
    expect(await chooseCatalog('usb', none, copy())).toEqual({ catalog: null, origin: 'none' });
    expect((await chooseCatalog('simulated', none, copy())).origin).toBe('user');
  });

  test('the shipped catalogue is used for a pedal and for the demo', async () => {
    const file = acceptShipped(real(), 'notices');
    expect(file).toMatchObject({ problem: '', notices: 'notices' });
    expect((await chooseCatalog('usb', shipped(file.catalog), null)).origin).toBe('public');
    expect((await chooseCatalog('simulated', shipped(file.catalog), null)).origin).toBe('public');
  });

  test('a shipped file that is broken or invented is not used, and says why', () => {
    expect(acceptShipped({ format: 1 })).toMatchObject({ catalog: null, problem: expect.stringMatching(/not accepted/) });
    expect(acceptShipped(copy())).toMatchObject({ catalog: null, problem: expect.stringMatching(/invented/) });
  });

  test("the visitor's own file comes first, is kept in the browser and can be removed", async () => {
    const store = memory();
    expect(loadUserCatalog(store)).toBeNull();
    const mine = saveUserCatalog(JSON.stringify(real()), store);
    expect(store.data.has(USER_CATALOG_KEY)).toBe(true);
    expect(loadUserCatalog(store)).toEqual(mine);
    expect((await chooseCatalog('usb', shipped(real()), loadUserCatalog(store))).origin).toBe('user'); // it overrides the shipped one
    clearUserCatalog(store);
    expect(loadUserCatalog(store)).toBeNull();
  });

  test('a file that is not a catalogue is refused with a reason and not kept', () => {
    const store = memory();
    expect(() => saveUserCatalog('not json', store)).toThrow(/not JSON/);
    expect(() => saveUserCatalog('{"format":1,"modules":[{"id":0}]}', store)).toThrow(/without id or effects/);
    expect(store.data.size).toBe(0);
    store.data.set(USER_CATALOG_KEY, '{"format":3}');
    expect(loadUserCatalog(store)).toBeNull(); // a stored file that no longer passes is ignored
    expect(() => saveUserCatalog(JSON.stringify(real()), null)).toThrow(/does not let the page store/);
  });
});

describe('values', () => {
  const rate = DEMO_CATALOG.modules[6].effects[0].params[1];
  const mode = DEMO_CATALOG.modules[7].effects[2].params[4];
  test('snap to the grid and the range', () => {
    expect(snap(rate, 2.5400001)).toBe(2.5);
    expect(snap(rate, 99)).toBe(10);
    expect(snap(rate, -1)).toBe(0.1);
    expect(snap(DEMO_CATALOG.modules[4].effects[2].params[2], 8149)).toBe(8100);
  });
  test('as text', () => {
    expect(formatValue(rate, Math.fround(2.4))).toBe('2.4 Hz');
    expect(formatValue(mode, 2)).toBe('C');
    expect(formatValue(DEMO_CATALOG.modules[0].effects[0].params[0], 30)).toBe('30');
  });
});
