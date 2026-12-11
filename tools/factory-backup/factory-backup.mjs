#!/usr/bin/env node
// Rebuilds the 100 presets of a new Smart Box from the vendor's firmware file and the vendor's app, as a backup file
// in the editor's format. Reads files only; nothing is sent to a pedal. This repository holds neither input and
// none of the output: the result is the vendor's data, so keep it on your own computer.
//
//   npm run factory-backup -- <firmware.bin> --out <folder>
//        [--app <the vendor's app, or its qme20_module_data.json>]   left out, the installed app is found
//        [--no-app]                 firmware only: no cross-check, IR and Clone entries not checked
//        [--compare <backup.json>]  compare with a backup the editor made from a pedal
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { parsePedalMessage } from '../../src/lib/protocol/index.js';
import { encodeStored } from '../../src/lib/protocol/sim/encode.js';
import { openFirmware, factoryPresets, effectTable } from './firmware.mjs';
import { loadAppCatalog } from './app.mjs';

/** What every preset read from a Smart Box so far carries besides its content. */
const FIXED = { formatVersion: 1, signature: [10, 69, 77, 81], moduleCount: 10, slotsPerModule: 8, layout: 2 };

/** A firmware record -> the preset as the library describes it. */
export function toPreset(r) {
  return { ...FIXED, volume: r.volume, bpm: r.bpm, enabledMask: r.enabledMask, chain: r.chain, effects: r.effects, values: r.values, footswitchMasks: r.footswitchMasks, section4: r.section4 };
}

/**
 * Problems with the factory presets against the firmware's own effect table; an empty list means none.
 * The table has one entry each for the IR and the Clone module; their other entries (cabinets, user slots) are
 * known only to the app, so with `app` (its catalogue) those are checked too, and without it they are skipped.
 */
export function checkPresets(records, table, app = null) {
  const problems = []; const byId = new Map();
  table.modules.forEach((m) => m.effects.forEach((e) => byId.set(`${m.index}:${e.id}`, { name: e.name, params: e.params })));
  if (app) app.modules.forEach((m, index) => { for (const e of m.effects) if (!byId.has(`${index}:${e.id}`)) byId.set(`${index}:${e.id}`, { name: e.name, params: e.params.map((p) => ({ slot: p.id, name: p.name, min: p.min, max: p.max })) }); });
  records.forEach((r, i) => {
    const at = `factory preset ${i + 1} "${r.name}"`;
    if ([...r.chain].sort((a, b) => a - b).join() !== '0,1,2,3,4,5,6,7,8,9') problems.push(`${at}: chain is not an order of the ten modules`);
    if (r.volume > 100 || r.bpm < 40 || r.bpm > 260 || r.enabledMask > 0x3ff) problems.push(`${at}: volume, tempo or module mask out of range`);
    r.effects.forEach((id, m) => {
      const e = byId.get(`${m}:${id}`);
      if (!e) { if (app || (m !== 4 && m !== 9)) problems.push(`${at}: module ${m} uses effect ${id}, which ${app ? 'neither the effect table nor the app has' : 'the effect table does not have'} for that module`); return; }
      for (const p of e.params) { const v = r.values[m][p.slot]; if (v < p.min || v > p.max) problems.push(`${at}: ${e.name} ${p.name} = ${v}, outside ${p.min} to ${p.max}`); }
    });
  });
  return problems;
}

/** Differences between the firmware's effect table and the app's catalogue (the output of `npm run catalog`). */
export function compareWithApp(table, app) {
  const byId = new Map(); table.modules.forEach((m) => m.effects.forEach((e) => byId.set(e.id, e)));
  const out = { compared: 0, onlyInApp: 0, differences: [] };
  for (const m of app.modules) for (const e of m.effects) {
    const f = byId.get(e.id); if (!f) { out.onlyInApp++; continue; }
    out.compared++;
    if (f.name !== e.name || f.params.length !== e.params.length) { out.differences.push(`${m.name} ${e.name}: name or parameter count`); continue; }
    e.params.forEach((p, i) => { const q = f.params[i];
      if (q.slot !== p.id || q.name !== p.name || q.min !== p.min || q.max !== p.max || q.step !== p.step || q.default !== p.default) out.differences.push(`${m.name} ${e.name} ${p.name}`); });
  }
  return out;
}

/** The backup, as the editor writes it (`src/lib/backups.ts`). */
export function buildBackups(records, { firmware, source, created }) {
  if (records.length !== 50) throw new Error(`${records.length} factory presets found, expected 50`);
  const label = (i) => (i < 50 ? 'P' : 'F') + String((i % 50) + 1).padStart(2, '0');
  const all = Array.from({ length: 100 }, (_, i) => records[i % 50]); // a new pedal's P01-P50 are copies of F01-F50
  const messages = all.map((r) => encodeStored(r.name, toPreset(r)));
  messages.forEach((m, i) => { // the library must read back exactly what went in
    const back = parsePedalMessage(m);
    if (back.type !== 'stored' || back.name !== all[i].name || JSON.stringify(back.preset) !== JSON.stringify(toPreset(all[i]))) throw new Error(`${label(i)} does not survive encoding`);
  });
  return { format: 'smartbox-editor-backup', version: 1, created, app: `factory-backup (${source})`, firmware,
    presets: all.map((r, i) => ({ index: i, name: r.name, preset: toPreset(r) })) };
}

/** The presets of `backup` that differ from `other`, as labels; both in the editor's format. */
export function differing(backup, other) {
  const label = (i) => (i < 50 ? 'P' : 'F') + String((i % 50) + 1).padStart(2, '0');
  return backup.presets.filter((p, i) => JSON.stringify([p.name, p.preset]) !== JSON.stringify([other.presets?.[i]?.name, other.presets?.[i]?.preset])).map((p) => label(p.index));
}

function main(argv) {
  const opt = {}; const rest = [];
  for (let i = 0; i < argv.length; i++) { if (argv[i] === '--no-app') opt['no-app'] = true; else if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else rest.push(argv[i]); }
  if (rest.length !== 1 || !opt.out) { console.error('usage: factory-backup.mjs <firmware.bin> --out <folder> [--app <app or data file> | --no-app] [--compare backup.json]'); return 2; }
  const fw = openFirmware(rest[0]);
  const sha = createHash('sha256').update(fw.f).digest('hex');
  console.log(`firmware: "${fw.name}" ${fw.version}, ${fw.f.length} bytes, SHA-256 ${sha}`);
  const records = factoryPresets(fw); const table = effectTable(fw);
  console.log(`factory presets: ${records.length}; effect table: ${table.modules.reduce((a, m) => a + m.effects.length, 0)} effects, ${table.modules.reduce((a, m) => a + m.effects.reduce((b, e) => b + e.params.length, 0), 0)} parameters`);
  let app = null;
  if (!('no-app' in opt)) {
    const loaded = loadAppCatalog(opt.app); app = loaded.catalog; const from = loaded.file;
    const c = compareWithApp(table, app);
    console.log(`app (${from}): ${c.compared} effects compared with the firmware's table, ${c.differences.length} differ; ${c.onlyInApp} more only in the app (IR cabinets, IR and Clone slots)`);
    if (c.differences.length) { console.error(c.differences.join('\n')); console.error('STOPPED: app and firmware disagree; no backup written.'); return 1; }
  }
  const problems = checkPresets(records, table, app);
  if (problems.length) { console.error(problems.join('\n')); console.error('STOPPED: the presets do not fit the effect table; no backup written.'); return 1; }
  console.log(`every preset uses known effects with values inside their ranges${app ? ', IR and Clone entries included' : ' (IR and Clone entries not checked: no app)'}`);
  const backup = buildBackups(records, { firmware: fw.version, source: `firmware ${fw.version}`, created: new Date().toISOString() });
  if (opt.compare) {
    const differ = differing(backup, JSON.parse(readFileSync(opt.compare, 'utf8')));
    console.log(differ.length ? `differs from ${opt.compare} in: ${differ.join(' ')}` : `the same 100 presets as ${opt.compare}`);
  }
  mkdirSync(opt.out, { recursive: true });
  const file = join(opt.out, `smartbox-backup-factory-${fw.version}.json`);
  writeFileSync(file, JSON.stringify(backup, null, 1) + '\n');
  console.log(`written: ${file}`);
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
