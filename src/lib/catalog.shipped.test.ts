// The catalogue shipped with the app (SB-016): the copy is the synced one, it passes the editor's own check, and it
// holds what the About panel, the demo and the Sync controls rely on. Counts are read from the file; the numbers
// here are floors, so that a re-sync with more effects needs no change.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkCatalog, countCatalog } from '../../scripts/sync-catalog.mjs';
import { catalogCounts, divisionsOf, formatValue, indexOf, loadShipped, paramName, validateCatalog, type CatalogFile } from './catalog';
import { createDemoState } from './demo';
import { MODULES, MODULE_COUNT, NOTE_DIVISIONS } from './protocol/index.js';

const raw = JSON.parse(readFileSync('src/lib/catalog/public-catalog.json', 'utf8')) as CatalogFile;
const manifest = JSON.parse(readFileSync('src/lib/catalog/public-catalog.synced.json', 'utf8'));
const notices = readFileSync('THIRD-PARTY-NOTICES.md', 'utf8');
const params = raw.modules.flatMap((m) => m.effects.flatMap((e) => e.params.map((p) => ({ module: m, effect: e, p }))));

describe('the copy', () => {
  test('public-catalog.json equals the synced copy', () => {
    expect(checkCatalog()).toEqual([]);
  });

  test('records the commit it came from and what it holds', () => {
    expect(manifest.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(manifest.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(manifest.counts).toEqual(countCatalog(raw));
  });
});

describe('the shipped catalogue', () => {
  test('is what the app loads, and passes the check', async () => {
    const shipped = await loadShipped();
    expect(shipped.problem).toBe('');
    expect(shipped.catalog).toEqual(raw);
    expect(shipped.notices).toBe(notices);
    expect(validateCatalog(raw)).toBe(raw);
    expect(raw.invented).toBeUndefined();
  });

  test('holds the ten modules, with as many effects and parameters as it says', () => {
    const counted = countCatalog(raw);
    expect(raw.modules.map((m) => m.name)).toEqual([...MODULES]);
    expect(raw.modules.map((m) => m.id)).toEqual(Array.from({ length: MODULE_COUNT }, (_, i) => i));
    expect(raw.counts).toEqual(counted); // the file's own statement
    expect(catalogCounts(raw)).toEqual({ modules: counted.modules, effects: counted.effects, params: counted.parameters });
    expect(counted.modules).toBe(10);
    expect(counted.effects).toBeGreaterThanOrEqual(150);
    expect(counted.parameters).toBeGreaterThanOrEqual(600);
    for (const m of raw.modules) expect(m.effects.length, m.name).toBeGreaterThanOrEqual(1);
  });

  test('says where each fact comes from', () => {
    const known = Object.keys(raw.sources!);
    expect(known).toContain('sonicmaster');
    expect(known).toContain('verified-on-pedal');
    for (const { effect, p } of params) {
      expect(known, `${effect.name} / ${paramName(p)}`).toContain((p as unknown as { source: string }).source);
      expect(known, effect.name).toContain((effect as unknown as { source: string }).source);
    }
  });

  test('every parameter can be shown and sent: a name or a number, a range, a default inside it, a kind', () => {
    for (const { effect, p } of params) {
      const at = `${effect.name} / ${paramName(p)}`;
      expect(paramName(p).length, at).toBeGreaterThan(0);
      expect(['range', 'toggle', 'enum'], at).toContain(p.kind);
      expect(p.default, at).toBeGreaterThanOrEqual(p.min);
      expect(p.default, at).toBeLessThanOrEqual(p.max);
      expect(formatValue(p, p.default), at).not.toMatch(/undefined|NaN/);
      if (p.kind !== 'range') expect(p.options?.length, at).toBe(p.max - p.min + 1);
    }
    // units reach the display
    const withUnit = params.find(({ p }) => p.unit === 'ms')!;
    expect(formatValue(withUnit.p, withUnit.p.default)).toMatch(/^\d+ ms$/);
  });

  test('parameters without a name are counted, and none is left when the file says so', () => {
    const unnamed = params.filter(({ p }) => p.name === null);
    expect(unnamed.length).toBe(raw.counts!.parametersWithoutName);
  });

  test('Sync: every link names a switch of the same effect, and the note values are the eleven the pedal knows', () => {
    const index = indexOf(raw);
    const synced = params.filter(({ p }) => p.sync != null);
    expect(synced.length).toBe(raw.counts!.syncedParameters);
    expect(synced.length).toBeGreaterThanOrEqual(57);
    for (const { module, effect, p } of synced) {
      const sw = index.param(module.id, effect.id, p.sync!)!;
      expect(sw.kind, `${effect.name} / ${paramName(p)}`).toBe('toggle');
      expect(index.governedBy(module.id, effect.id, sw.id)).toContain(p);
    }
    expect(divisionsOf(raw)).toEqual([...NOTE_DIVISIONS]);
    expect(divisionsOf(raw)).toHaveLength(11);
  });

  test('the delay menu is in the order the catalogue gives, which is not the order of the numbers', () => {
    const delay = raw.modules.find((m) => m.name === 'DLY')!;
    const ids = delay.effects.map((e) => e.id);
    expect(indexOf(raw).effects(delay.id).map((e) => e.id)).toEqual(ids);
    expect(ids).not.toEqual([...ids].sort((a, b) => a - b));
  });

  test('the demo is built from it: made-up preset names, real effects with their defaults', () => {
    const state = createDemoState(raw);
    const index = indexOf(raw);
    expect(state.presets).toHaveLength(100);
    expect(state.presets[0].name).toBe('Warm Glass');
    for (const [n, { preset }] of state.presets.entries()) {
      preset.effects.forEach((id: number, m: number) => expect(index.effect(m, id), `preset ${n}, module ${m}`).toBeDefined());
    }
  });
});

describe('the notices that go with it', () => {
  const sonicmaster = raw.sources!.sonicmaster as { copyright: string; licence: string; url: string; commit: string };

  test("carry SonicMaster's copyright line and the MIT licence text", () => {
    expect(sonicmaster.licence).toBe('MIT');
    expect(sonicmaster.copyright).toMatch(/^Copyright \(c\) \d{4} \S/);
    expect(notices).toContain(sonicmaster.copyright);
    expect(notices).toContain('Permission is hereby granted, free of charge');
    expect(notices).toContain('The above copyright notice and this permission notice shall be included in all');
    expect(notices).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
    expect(notices).toContain(sonicmaster.url);
    expect(notices).toContain(sonicmaster.commit);
  });

  test('say what this project measured on a pedal', () => {
    expect(notices).toMatch(/measured on a pedal by this project/);
    expect(notices).toMatch(/defaults, three effect\s+numbers, two delay effects, the ranges/);
  });
});
