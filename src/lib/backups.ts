// Backups: all 100 stored presets of a pedal as one JSON file, and the comparison of such a file with a pedal.
// Reading a backup from the pedal uses read requests only. Bringing a backup's user presets back onto a pedal is
// src/lib/restore.ts (copies, and live writes followed by a save: the protocol library sends no preset import).
import { MODULE_COUNT, PRESET_COUNT, presetLabel } from './protocol/index.js';
import type { Preset } from './protocol/messages.js';
import type { CatalogIndex } from './catalog';
import { presetDiff, type DiffRow } from './diff';

export const BACKUP_FORMAT = 'smartbox-editor-backup';
export const BACKUP_VERSION = 1;

export interface StoredPreset {
  /** 0-49: user presets P01-P50; 50-99: factory presets F01-F50. */
  index: number;
  name: string;
  preset: Preset;
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  /** When the presets were read, ISO 8601. */
  created: string;
  /** The editor's version that wrote the file. */
  app: string;
  /** The pedal's firmware as it reported it, or null. */
  firmware: string | null;
  presets: StoredPreset[];
}

export function makeBackup(presets: StoredPreset[], { created = new Date(), app, firmware }: { created?: Date; app: string; firmware: string | null }): BackupFile {
  if (presets.length !== PRESET_COUNT) throw new Error(`a backup needs all ${PRESET_COUNT} presets, got ${presets.length}`);
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, created: created.toISOString(), app, firmware, presets: JSON.parse(JSON.stringify(presets)) };
}

/** "smartbox-backup-2026-12-11-0930.json", in local time. */
export function backupFilename(created: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `smartbox-backup-${created.getFullYear()}-${two(created.getMonth() + 1)}-${two(created.getDate())}-${two(created.getHours())}${two(created.getMinutes())}.json`;
}

const isInts = (v: unknown, length?: number): v is number[] => Array.isArray(v) && (length === undefined || v.length === length) && v.every((n) => Number.isInteger(n));

function checkPreset(p: Preset, where: string) {
  const bad = (what: string) => new Error(`${where}: ${what}`);
  if (!p || typeof p !== 'object') throw bad('no preset data');
  for (const key of ['volume', 'bpm', 'enabledMask', 'moduleCount', 'slotsPerModule'] as const) {
    if (!Number.isInteger(p[key])) throw bad(`${key} is not a whole number`);
  }
  if (p.moduleCount !== MODULE_COUNT) throw bad(`${p.moduleCount} modules instead of ${MODULE_COUNT}`);
  if (!isInts(p.chain, MODULE_COUNT)) throw bad('the chain is not a list of ten module numbers');
  if (!isInts(p.effects, MODULE_COUNT)) throw bad('the effects are not a list of ten numbers');
  if (!isInts(p.footswitchMasks)) throw bad('the footswitch assignments are missing');
  if (!Array.isArray(p.values) || p.values.length !== MODULE_COUNT || !p.values.every((v) => Array.isArray(v) && v.length === p.slotsPerModule && v.every((x) => typeof x === 'number' && Number.isFinite(x)))) {
    throw bad('the parameter values do not have ten modules with the same number of values each');
  }
}

/** A backup file's text as a backup. Throws an Error that says what is wrong with the file. */
export function parseBackup(text: string): BackupFile {
  let data: BackupFile;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('the file is not JSON');
  }
  if (!data || data.format !== BACKUP_FORMAT) throw new Error('the file is not a Smart Box Editor backup');
  if (data.version !== BACKUP_VERSION) throw new Error(`backup version ${JSON.stringify(data.version)} is not supported (expected ${BACKUP_VERSION})`);
  if (typeof data.created !== 'string' || Number.isNaN(Date.parse(data.created))) throw new Error('the backup has no date');
  if (!Array.isArray(data.presets) || data.presets.length !== PRESET_COUNT) throw new Error(`the backup does not hold ${PRESET_COUNT} presets`);
  data.presets.forEach((entry, i) => {
    if (!entry || entry.index !== i) throw new Error(`entry ${i + 1} is not preset ${presetLabel(i)}`);
    if (typeof entry.name !== 'string' || entry.name.length > 16) throw new Error(`${presetLabel(i)} has no name`);
    checkPreset(entry.preset, presetLabel(i));
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, created: data.created, app: String(data.app ?? ''), firmware: typeof data.firmware === 'string' ? data.firmware : null, presets: data.presets };
}

export interface CompareRow {
  index: number;
  label: string;
  backupName: string;
  pedalName: string;
  /** Name and sound are equal. */
  same: boolean;
  /** What differs, the backup as "before" and the pedal as "after". */
  rows: DiffRow[];
}

/** A backup against the presets read from a pedal, preset by preset. */
export function compareBackup(backup: BackupFile, pedal: StoredPreset[], catalog: CatalogIndex | null): CompareRow[] {
  return backup.presets.map((entry, i) => {
    const other = pedal[i];
    const rows = presetDiff(entry.preset, other.preset, catalog);
    if (entry.name !== other.name) rows.unshift({ section: 'Preset', setting: 'Name', before: entry.name, after: other.name });
    return { index: i, label: presetLabel(i), backupName: entry.name, pedalName: other.name, same: rows.length === 0, rows };
  });
}
