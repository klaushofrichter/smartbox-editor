// Tests with a made-up firmware file: no vendor data is needed or stored here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openFirmware, firmwareVersion, factoryPresets, effectTable } from './firmware.mjs';
import { buildBackups, checkPresets, compareWithApp, differing, toPreset } from './factory-backup.mjs';
import { loadAppCatalog, readAppCatalog } from './app.mjs';
import { encodeStored } from '../../src/lib/protocol/sim/encode.js';
import { parsePedalMessage } from '../../src/lib/protocol/index.js';

const u16 = (n) => [n & 255, n >> 8]; const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, n >>> 24];
const f32 = (x) => [...new Uint8Array(new Float32Array([x]).buffer)];
const text = (s) => [...Buffer.from(s + '\0', 'latin1')];

function presetRecord(name, gate) {
  const r = [0xa5, 0x5a, 1, 0, 0xff, 0xff, ...u16(0x198), 0, 0, ...text(name), ...Array(10 - name.length).fill(0), 60, ...u16(120), ...u16(0x1bd), 0, 0,
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, ...u32(27), ...Array(9).fill(0).flatMap(() => u32(0xffff0000))];
  for (let i = 0; i < 80; i++) r.push(...f32(i === 0 ? gate : 0));
  r.push(...u32(4), ...u32(384), 1, 1);
  return [...r, ...Array(0x400 - r.length).fill(0xff)];
}

/** An effect table with one effect, "Quiet" with one parameter 0 to 100, in module 0 and nine empty modules. */
function table() {
  const strings = [...text('Quiet'), ...text('Level')];
  const effect = [...u32(27), 255, 255, 255, 255, 1, 255, 255, 255, ...u16(0), ...u16(0), 255, 255, ...u16(6), ...f32(0), ...f32(100), ...f32(1), ...f32(20), 0, 255, 0, 0x15, ...strings];
  const moduleAt = (m) => 0x40 + (m === 0 ? 0 : 8 + 4 * (m - 1));
  const effectAt = moduleAt(9) + 4;
  const t = [255, 255, 255, 255, ...u32(effectAt + effect.length), ...u32(0), ...u32(0), 255, 1, 0, 11];
  for (let m = 0; m < 10; m++) t.push(...u32(moduleAt(m)));
  while (t.length < 0x40) t.push(0);
  t.push(...u32(1), ...u32(effectAt)); for (let m = 1; m < 10; m++) t.push(...u32(0));
  return [...t, ...effect];
}

function firmware({ gate = 20, presets = 50 } = {}) {
  const data = Array(0x1000).fill(0xff);
  for (let i = 0; i < presets; i++) data.push(...presetRecord('Test ' + i, gate));
  while (data.length % 0x1000) data.push(0xff);
  data.push(...table());
  const head = [...Buffer.from('HTFW'), ...u32(0), ...u32(0), ...text('Smart Box')];
  while (head.length < 0x1c) head.push(0);
  head.push(0x56, 1, 0, 5); while (head.length < 0x38) head.push(0);
  head.push(...u32(0x65000000), ...u32(0x190000), ...u32(0), ...u32(data.length)); while (head.length < 0x88) head.push(0);
  const path = join(mkdtempSync(join(tmpdir(), 'fw-')), 'fw.bin');
  writeFileSync(path, Uint8Array.from([...head, ...data]));
  return openFirmware(path);
}

test('reads name, version, presets and the effect table', () => {
  const fw = firmware();
  assert.equal(fw.name, 'Smart Box'); assert.equal(fw.version, 'V1.0.5');
  const records = factoryPresets(fw);
  assert.equal(records.length, 50); assert.equal(records[0].address, 0x191000);
  assert.deepEqual([records[3].name, records[3].volume, records[3].bpm, records[3].enabledMask, records[3].values[0][0]], ['Test 3', 60, 120, 0x1bd, 20]);
  const t = effectTable(fw);
  assert.deepEqual(t.modules[0].effects[0], { id: 27, head: [255, 255, 255, 255, 1, 255, 255, 255], name: 'Quiet', type: 'Quiet',
    params: [{ slot: 0, name: 'Level', min: 0, max: 100, step: 1, default: 20, pre: [255, 255], flags: [255, 0, 0x15] }] });
  assert.equal(checkPresets(records, t).filter((p) => !/module [45679] |module [1238] /.test(p)).length, 0);
  // with an app catalogue that knows the placeholder effect of the other modules, nothing is left
  const app = { modules: Array.from({ length: 10 }, (_, m) => ({ name: 'M' + m, effects: m ? [{ id: 0xffff0000, name: 'Other', params: [] }] : [] })) };
  assert.deepEqual(checkPresets(records, t, app), []);
  assert.match(checkPresets(records, t, { modules: Array.from({ length: 10 }, () => ({ effects: [] })) })[0], /module 1 uses effect 4294901760, which neither the effect table nor the app has/);
});

test('a value outside its range is reported', () => {
  const fw = firmware({ gate: 101 });
  assert.match(checkPresets(factoryPresets(fw), effectTable(fw)).join('\n'), /Quiet Level = 101, outside 0 to 100/);
});

test('the backup holds 100 presets in the editor format, and the library reads each back', () => {
  const records = factoryPresets(firmware());
  const backup = buildBackups(records, { firmware: 'V1.0.5', source: 'test', created: '2026-01-01T00:00:00.000Z' });
  assert.deepEqual([backup.format, backup.version, backup.firmware, backup.presets.length], ['smartbox-editor-backup', 1, 'V1.0.5', 100]);
  assert.deepEqual(backup.presets[57], { index: 57, name: 'Test 7', preset: toPreset(records[7]) });
  assert.deepEqual(backup.presets[7].preset, backup.presets[57].preset);
  const back = parsePedalMessage(encodeStored('Test 7', backup.presets[57].preset));
  assert.deepEqual(back.preset, backup.presets[57].preset);
  assert.deepEqual(differing(backup, structuredClone(backup)), []);
  const other = structuredClone(backup); other.presets[3].preset.volume = 61; other.presets[99].name = 'x';
  assert.deepEqual(differing(backup, other), ['P04', 'F50']);
  assert.throws(() => buildBackups(records.slice(0, 49), {}), /49 factory presets/);
});

test('the app data file is read into modules, effects and parameters', () => {
  const raw = { modules: [{ name: 'NR', moduleId: 0, module: [{ fxid: 27, name: 'Quiet', alg: [{ algId: '0', name: 'Level', min: 0, max: '100', step: 1, defaultValue: 20 }] }] }] };
  const catalog = readAppCatalog(raw);
  assert.deepEqual(catalog, { modules: [{ name: 'NR', effects: [{ id: 27, name: 'Quiet', params: [{ id: 0, name: 'Level', min: 0, max: 100, step: 1, default: 20 }] }] }] });
  assert.deepEqual(compareWithApp(effectTable(firmware()), catalog), { compared: 1, onlyInApp: 0, differences: [] });
  assert.throws(() => readAppCatalog({}), /no "modules" list/);
  const dir = mkdtempSync(join(tmpdir(), 'app-')); const file = join(dir, 'data.json'); writeFileSync(file, JSON.stringify(raw));
  assert.deepEqual(loadAppCatalog(file).catalog, catalog);
  assert.throws(() => loadAppCatalog(dir), /no qme20_module_data.json/);
});

test('differences from the app catalogue are listed', () => {
  const t = effectTable(firmware());
  const app = (def) => ({ modules: [{ name: 'NR', effects: [{ id: 27, name: 'Quiet', params: [{ id: 0, name: 'Level', min: 0, max: 100, step: 1, default: def }] }, { id: 99, name: 'X', params: [] }] }] });
  assert.deepEqual(compareWithApp(t, app(20)), { compared: 1, onlyInApp: 1, differences: [] });
  assert.deepEqual(compareWithApp(t, app(30)).differences, ['NR Quiet Level']);
});

test('a file that is not firmware is refused', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'fw-')), 'x.bin'); writeFileSync(path, 'hello world, this is not firmware');
  assert.throws(() => openFirmware(path), /not an HTFW/);
});

test('the version comes from the version text, the header field only when there is none', () => {
  const head = (field) => { const b = Buffer.alloc(0x40); b.write('HTFW'); Buffer.from(field).copy(b, 0x1c); return b; };
  const withText = (b, t) => Buffer.concat([b, Buffer.from([0x3f]), Buffer.from(t, 'latin1'), Buffer.from([0, 0])]);
  assert.equal(firmwareVersion(withText(head([0x42, 0, 0, 4]), 'V1.0.6')), 'V1.0.6');
  assert.equal(firmwareVersion(withText(head([0x56, 1, 0, 5]), 'V1.0.5')), 'V1.0.5');
  assert.equal(firmwareVersion(head([0x56, 1, 0, 5])), 'V1.0.5');
  assert.equal(firmwareVersion(head([0x42, 0, 0, 4])), null);
  assert.equal(firmwareVersion(withText(withText(head([0x56, 1, 0, 5]), 'V1.0.5'), 'V1.0.6')), null);
  assert.equal(firmwareVersion(withText(head([0x42, 0, 0, 4]), 'V0.0.02')), null);
});
