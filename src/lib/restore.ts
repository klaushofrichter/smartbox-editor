// Restore: bringing user presets back to what a backup file holds, or to the factory presets of the same number
// (docs/decisions.md, SB-028 to SB-033). This file plans and runs a restore and judges its result; it sends nothing
// by itself. The store hands it the few calls it needs (`RestoreIO`), and the three that overwrite stored data
// (copy, save, rename) carry the confirm flag there, after the one question the user answered.
//
// What a restore can and cannot do, from what was tried on a pedal:
// - Only user presets P01-P50 are written. Writing to a factory preset was never tried and is never attempted;
//   factory presets in a backup are compared, never written.
// - A copy (`11 4B`) makes a user preset byte for byte equal to another stored preset, name included. So a preset
//   that some stored preset on the pedal already equals is restored with one copy: always the case for "reset to
//   factory", and for a backup of a pedal whose user presets still equal factory presets.
// - Everything else is rebuilt: the preset is selected, the live sound is brought to the backup's with live writes,
//   read back and compared, and only then saved under the backup's name (`11 4A`). Live writes reach every setting
//   an effect uses, but not the values some presets hold in slots their effect does not use (left-overs of an
//   effect chosen earlier, without effect on the sound): the library refuses a parameter number the effect lacks,
//   because the pedal would write it into parameter 0. Such a preset comes out with the "same settings", not
//   "identical".
// - Section 0004 of a stored preset is 1, 1 in every preset seen and no message writes it: a preset that has
//   something else there is not rebuilt.
// - Nothing is taken for granted: after every copy and every save the stored preset is read and compared with what
//   was wanted, and the live sound is compared before the save. The first thing that does not fit stops the run.
import {
  CLONE_MODULE, MODULES, MODULE_COUNT, NOTE_DIVISIONS, PARAMETER_SLOTS, TEMPO_MAX, TEMPO_MIN, USER_PRESET_COUNT, VOLUME_MAX,
  isValidChain, isValidName, presetLabel,
} from './protocol/index.js';
import type { Preset } from './protocol/messages.js';
import type { StoredPreset } from './backups';
import { divisionName, formatValue, paramLabel, type CatalogIndex } from './catalog';

export type RestoreMode = 'factory' | 'backup';

/** What the plan foresees for one user preset. */
export type RestoreAction =
  | { kind: 'none' }
  /** One copy from a stored preset that already equals what is wanted; `rename`: its name differs, so a rename follows. */
  | { kind: 'copy'; source: number; rename: boolean }
  /** The sound is already there; only the name differs. */
  | { kind: 'rename' }
  /** Select, live writes, compare, save. */
  | { kind: 'rebuild' }
  | { kind: 'skip'; reasons: string[] };

export interface PlanRow {
  /** 0-49. */
  index: number;
  label: string;
  /** What the pedal holds now, as read for the plan. */
  before: StoredPreset;
  /** What the preset is to become. */
  wanted: StoredPreset;
  action: RestoreAction;
  /** The action in words, for the plan's table and the report. */
  text: string;
}

const HEADER = ['formatVersion', 'moduleCount', 'slotsPerModule', 'layout'] as const;
const sameF = (a: number, b: number) => Object.is(Math.fround(a), Math.fround(b));
const sameList = (a: readonly number[] | undefined, b: readonly number[] | undefined) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const bit = (mask: number, n: number) => ((mask >>> n) & 1) === 1;
const whole = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Two presets are equal in every field a stored preset has: what the pedal would send as the same bytes. */
export function samePresetBytes(a: Preset, b: Preset): boolean {
  if (!HEADER.every((key) => Object.is(a[key], b[key]))) return false;
  if (!Object.is(a.volume, b.volume) || !Object.is(a.bpm, b.bpm) || !Object.is(a.enabledMask, b.enabledMask)) return false;
  if (!sameList(a.signature, b.signature) || !sameList(a.chain, b.chain) || !sameList(a.effects, b.effects)) return false;
  if (!sameList(a.footswitchMasks, b.footswitchMasks)) return false;
  if ((a.section4 === undefined) !== (b.section4 === undefined) || (a.section4 && !sameList(a.section4, b.section4))) return false;
  if (!Array.isArray(a.values) || !Array.isArray(b.values) || a.values.length !== b.values.length) return false;
  return a.values.every((slots, m) => Array.isArray(slots) && Array.isArray(b.values[m]) && slots.length === b.values[m].length && slots.every((v, k) => sameF(v, b.values[m][k])));
}

/** Name and preset equal: byte for byte the same stored record. */
export const identical = (a: StoredPreset | { name: string; preset: Preset }, b: StoredPreset | { name: string; preset: Preset }) =>
  a.name === b.name && samePresetBytes(a.preset, b.preset);

/** The parameter numbers the effect of a module uses, or null when the catalogue does not know the effect. */
const usedSlots = (preset: Preset, module: number, catalog: CatalogIndex | null): number[] | null =>
  catalog?.effect(module, preset.effects[module])?.params.map((p) => p.id) ?? null;

/**
 * What differs between what was wanted and what the pedal holds, counting only what an effect uses: the preset's
 * values, the chain, the switches, the effects, their parameters, the footswitches. Slots an effect does not use
 * are left out (`unusedDifferences` counts them). For an effect the catalogue does not know, every slot counts.
 * With `stored`, section 0004 and the fields no message writes are compared too.
 */
export function usedDifferences(wanted: Preset, got: Preset, catalog: CatalogIndex | null, { stored = false } = {}): string[] {
  const out: string[] = [];
  if (!HEADER.every((key) => Object.is(wanted[key], got[key])) || !sameList(wanted.signature, got.signature)) out.push('the format fields at the start of the preset');
  if (wanted.volume !== got.volume) out.push(`preset volume ${got.volume} instead of ${wanted.volume}`);
  if (wanted.bpm !== got.bpm) out.push(`tempo ${got.bpm} instead of ${wanted.bpm} BPM`);
  if (!sameList(wanted.chain, got.chain)) out.push('the chain order');
  for (let m = 0; m < MODULE_COUNT; m++) {
    const name = MODULES[m];
    if (bit(wanted.enabledMask, m) !== bit(got.enabledMask, m)) {
      out.push(m === CLONE_MODULE ? `the AMP uses ${bit(got.enabledMask, m) ? 'Clone' : 'its amp models'}` : `${name} is ${bit(got.enabledMask, m) ? 'on' : 'off'}`);
    }
    if (wanted.effects[m] !== got.effects[m]) {
      out.push(`${name}: ${catalog?.effect(m, got.effects[m])?.name ?? `effect ${got.effects[m]}`} instead of ${catalog?.effect(m, wanted.effects[m])?.name ?? `effect ${wanted.effects[m]}`}`);
      continue;
    }
    const effect = catalog?.effect(m, wanted.effects[m]);
    const slots = effect ? effect.params.map((p) => p.id) : Array.from({ length: wanted.values[m]?.length ?? 0 }, (_, k) => k);
    for (const k of slots) {
      const [w, g] = [wanted.values[m]?.[k] ?? 0, got.values[m]?.[k] ?? 0];
      if (sameF(w, g)) continue;
      const p = effect?.params.find((q) => q.id === k);
      const show = (values: number[], v: number) => (p ? (p.sync != null && values[p.sync] === 1 ? divisionName(v, catalog?.catalog ?? null) : formatValue(p, v)) : String(v));
      out.push(`${name} ${p && effect ? paramLabel(effect, p) : `value ${k}`}: ${show(got.values[m], g)} instead of ${show(wanted.values[m], w)}`);
    }
  }
  if (!sameList(wanted.footswitchMasks, got.footswitchMasks)) out.push('the footswitch assignments');
  if (stored && !sameList(wanted.section4 ?? [], got.section4 ?? [])) out.push(`section 0004 reads ${(got.section4 ?? []).join(', ') || 'nothing'}`);
  return out;
}

/** How many values differ in slots the module's effect does not use: left-overs that live writes cannot set. */
export function unusedDifferences(wanted: Preset, got: Preset, catalog: CatalogIndex | null): number {
  let count = 0;
  for (let m = 0; m < MODULE_COUNT; m++) {
    const used = usedSlots(wanted, m, catalog);
    if (!used || wanted.effects[m] !== got.effects[m]) continue;
    (wanted.values[m] ?? []).forEach((v, k) => {
      if (!used.includes(k) && !sameF(v, got.values[m]?.[k] ?? 0)) count++;
    });
  }
  return count;
}

/**
 * Why a preset of a backup cannot be rebuilt with live writes and a save; empty when it can. Everything that would
 * be sent is checked here first, so that a run does not start on a preset it cannot finish: the effects must be the
 * catalogue's for their modules and every value inside its range (the library refuses anything else, and the pedal
 * would clamp it), and the fields that no message writes must already be what the pedal holds.
 */
export function rebuildProblems(wanted: StoredPreset, before: Preset, catalog: CatalogIndex | null): string[] {
  const p = wanted.preset;
  const problems: string[] = [];
  if (!catalog) return ['no effect catalogue is loaded, so its effects and values cannot be checked'];
  if (!isValidName(wanted.name)) problems.push(`its name ${JSON.stringify(wanted.name)} cannot be written (1 to 10 of the characters the pedal shows)`);
  if (!sameList(p.section4, [1, 1])) {
    problems.push(`its section 0004 is ${Array.isArray(p.section4) ? p.section4.join(', ') : 'missing'}, not 1, 1 as in every preset read from a pedal; no message is known that writes it`);
  }
  if (!HEADER.every((key) => Object.is(p[key], before[key])) || !sameList(p.signature, before.signature)) {
    problems.push('its format fields differ from the pedal’s, and no message writes them');
  }
  if (!whole(p.volume, 0, VOLUME_MAX)) problems.push(`its preset volume ${p.volume} is not 0 to ${VOLUME_MAX}`);
  if (!whole(p.bpm, TEMPO_MIN, TEMPO_MAX)) problems.push(`its tempo ${p.bpm} is not ${TEMPO_MIN} to ${TEMPO_MAX} BPM`);
  if (!whole(p.enabledMask, 0, (1 << MODULE_COUNT) - 1)) problems.push('its module switches hold a bit no module has');
  if (!Array.isArray(p.chain) || !isValidChain(p.chain)) problems.push('its chain order is not one the pedal’s editor offers');
  const fs = p.footswitchMasks;
  if (!Array.isArray(fs) || fs.length !== 2 || !fs.every((mask) => whole(mask, 0, (1 << CLONE_MODULE) - 1))) problems.push('its footswitch assignments are not two sets of the nine modules');
  else if ((fs[0] & fs[1]) !== 0) problems.push('it has a module on both footswitches, which was never written to a pedal');
  for (let m = 0; m < MODULE_COUNT; m++) {
    const effect = catalog.effect(m, p.effects[m]);
    if (!effect) {
      problems.push(`effect number ${p.effects[m]} is not in the catalogue for ${MODULES[m]}`);
      continue;
    }
    const values = p.values[m];
    if (!Array.isArray(values) || values.length !== PARAMETER_SLOTS) {
      problems.push(`${MODULES[m]} does not have ${PARAMETER_SLOTS} values`);
      continue;
    }
    for (const param of effect.params) {
      const v = values[param.id];
      const label = `${MODULES[m]} ${paramLabel(effect, param)}`;
      const isSwitch = effect.params.some((q) => q.sync === param.id);
      const synced = param.sync != null && values[param.sync] === 1;
      if (typeof v !== 'number' || !Number.isFinite(v)) problems.push(`${label} is not a number`);
      else if (isSwitch || param.kind === 'toggle') {
        if (v !== 0 && v !== 1) problems.push(`${label} is ${v}, not 0 or 1`);
      } else if (synced) {
        if (!whole(v, 0, NOTE_DIVISIONS.length - 1)) problems.push(`${label} is ${v}, not a note value 0 to ${NOTE_DIVISIONS.length - 1} (its Sync is on)`);
      } else if (v < param.min || v > param.max) {
        problems.push(`${label} is ${v}, outside ${param.min} to ${param.max}`);
      } else if (param.kind === 'enum' && !Number.isInteger(v)) {
        problems.push(`${label} is ${v}, not one of its choices`);
      }
    }
  }
  return problems;
}

/** A stored preset on the pedal that already equals what is wanted, sound for sound: the source of a copy. */
function copySource(wanted: StoredPreset, pedal: StoredPreset[]): { source: number; rename: boolean } | null {
  const equal = pedal.filter((p) => p.index !== wanted.index && samePresetBytes(p.preset, wanted.preset));
  if (!equal.length) return null;
  const twin = wanted.index + USER_PRESET_COUNT;
  // the name comes along with a copy: a source that already has it needs no rename; among those, the factory
  // preset of the same number first (the one copy that was tried on a pedal), then the lowest number
  const rank = (p: StoredPreset) => (p.name === wanted.name ? 0 : 2) + (p.index === twin ? 0 : 1);
  const best = equal.reduce((a, b) => (rank(b) < rank(a) ? b : a));
  return { source: best.index, rename: best.name !== wanted.name };
}

const actionText = (action: RestoreAction, wanted: StoredPreset): string => {
  switch (action.kind) {
    case 'none': return 'No change: the pedal already holds it';
    case 'copy': return `Copy from ${presetLabel(action.source)}${action.rename ? `, then rename to “${wanted.name}”` : ''}`;
    case 'rename': return `Rename to “${wanted.name}”: the sound is already there`;
    case 'rebuild': return 'Rebuild: select it, set what differs, compare, save';
    default: return `Skipped: ${action.reasons.join('; ')}`;
  }
};

/**
 * The plan for the user presets `indexes`, from the stored presets read from the pedal (`pedal`, all 100).
 * "factory": each becomes the pedal's own factory preset of the same number. "backup": each becomes the backup's
 * preset of that number (`backup`, all 100 of the file).
 */
export function planRestore(mode: RestoreMode, indexes: number[], pedal: StoredPreset[], backup: StoredPreset[] | null, catalog: CatalogIndex | null): PlanRow[] {
  return indexes.filter((i) => Number.isInteger(i) && i >= 0 && i < USER_PRESET_COUNT).map((index) => {
    const before = pedal[index];
    const from = mode === 'factory' ? pedal[index + USER_PRESET_COUNT] : backup![index];
    const wanted: StoredPreset = { index, name: from.name, preset: from.preset };
    let action: RestoreAction;
    if (identical(before, wanted)) action = { kind: 'none' };
    else if (mode === 'factory') action = { kind: 'copy', source: index + USER_PRESET_COUNT, rename: false };
    else {
      const source = copySource(wanted, pedal);
      const nameProblem = isValidName(wanted.name) ? [] : [`its name ${JSON.stringify(wanted.name)} cannot be written (1 to 10 of the characters the pedal shows)`];
      if (source) action = source.rename && nameProblem.length ? { kind: 'skip', reasons: nameProblem } : { kind: 'copy', ...source };
      else if (samePresetBytes(before.preset, wanted.preset)) action = nameProblem.length ? { kind: 'skip', reasons: nameProblem } : { kind: 'rename' };
      else {
        const reasons = rebuildProblems(wanted, before.preset, catalog);
        action = reasons.length ? { kind: 'skip', reasons } : { kind: 'rebuild' };
      }
    }
    return { index, label: presetLabel(index), before, wanted, action, text: actionText(action, wanted) };
  });
}

/** Whether the plan writes anything for this row. */
export const writes = (row: PlanRow) => row.action.kind === 'copy' || row.action.kind === 'rename' || row.action.kind === 'rebuild';

// ---------------------------------------------------------------------------------------------------------------
// Live writes of a rebuild, in the order they are sent

export type LiveStep =
  | { kind: 'chain'; order: number[] }
  | { kind: 'module'; module: number; on: boolean }
  | { kind: 'amp'; clone: boolean }
  | { kind: 'effect'; module: number; effect: number }
  /** `isSwitch`: a Sync switch, which changes the value it governs: the live sound is read after it. */
  | { kind: 'parameter'; module: number; parameter: number; value: number; isSwitch: boolean }
  | { kind: 'volume'; value: number }
  | { kind: 'tempo'; value: number }
  | { kind: 'footswitch'; footswitch: number; module: number; assigned: boolean };

/** First: the chain order, the module switches, then the effects (each brings its defaults, so values come after). */
export function structureSteps(live: Preset, wanted: Preset): LiveStep[] {
  const steps: LiveStep[] = [];
  if (!sameList(live.chain, wanted.chain)) steps.push({ kind: 'chain', order: wanted.chain.slice() });
  for (let m = 0; m < MODULE_COUNT; m++) {
    if (bit(live.enabledMask, m) === bit(wanted.enabledMask, m)) continue;
    steps.push(m === CLONE_MODULE ? { kind: 'amp', clone: bit(wanted.enabledMask, m) } : { kind: 'module', module: m, on: bit(wanted.enabledMask, m) });
  }
  for (let m = 0; m < MODULE_COUNT; m++) {
    if (live.effects[m] !== wanted.effects[m]) steps.push({ kind: 'effect', module: m, effect: wanted.effects[m] });
  }
  return steps;
}

/** Second: the Sync switches that differ, before the values they govern (a switch replaces the governed value). */
export function switchSteps(live: Preset, wanted: Preset, catalog: CatalogIndex): LiveStep[] {
  const steps: LiveStep[] = [];
  for (let m = 0; m < MODULE_COUNT; m++) {
    const effect = catalog.effect(m, wanted.effects[m]);
    if (!effect || live.effects[m] !== wanted.effects[m]) continue;
    for (const p of effect.params) {
      if (!effect.params.some((q) => q.sync === p.id)) continue;
      if (!sameF(live.values[m][p.id], wanted.values[m][p.id])) steps.push({ kind: 'parameter', module: m, parameter: p.id, value: wanted.values[m][p.id], isSwitch: true });
    }
  }
  return steps;
}

/** Third: every other parameter that differs, the preset volume, the tempo, and the footswitches (removals first). */
export function valueSteps(live: Preset, wanted: Preset, catalog: CatalogIndex): LiveStep[] {
  const steps: LiveStep[] = [];
  for (let m = 0; m < MODULE_COUNT; m++) {
    const effect = catalog.effect(m, wanted.effects[m]);
    if (!effect || live.effects[m] !== wanted.effects[m]) continue;
    for (const p of effect.params) {
      if (effect.params.some((q) => q.sync === p.id)) continue;
      if (!sameF(live.values[m][p.id], wanted.values[m][p.id])) steps.push({ kind: 'parameter', module: m, parameter: p.id, value: wanted.values[m][p.id], isSwitch: false });
    }
  }
  if (live.volume !== wanted.volume) steps.push({ kind: 'volume', value: wanted.volume });
  if (live.bpm !== wanted.bpm) steps.push({ kind: 'tempo', value: wanted.bpm });
  for (const assigned of [false, true]) {
    for (let f = 0; f < 2; f++) {
      for (let m = 0; m < CLONE_MODULE; m++) {
        if (bit(wanted.footswitchMasks[f], m) === assigned && bit(live.footswitchMasks[f], m) !== assigned) steps.push({ kind: 'footswitch', footswitch: f, module: m, assigned });
      }
    }
  }
  return steps;
}

// ---------------------------------------------------------------------------------------------------------------
// Running a plan

/** The few calls a run needs. The store provides them from the library's client; nothing else is sent. */
export interface RestoreIO {
  readStored(index: number): Promise<{ name: string; preset: Preset }>;
  readLive(): Promise<Preset>;
  /** `11 43`, then the live sound as read back. */
  select(index: number): Promise<Preset>;
  /** One live write; the live sound when the library read it back, else null. */
  write(step: LiveStep): Promise<Preset | null>;
  /**
   * The three messages that overwrite a stored preset. Each resolves with null, or with what the library's own
   * read-back found wrong after the message was acknowledged; the run then judges the stored preset itself.
   */
  copy(destination: number, source: number): Promise<string | null>;
  save(index: number, name: string): Promise<string | null>;
  rename(index: number, name: string): Promise<string | null>;
  /** The pedal still answers (the client has not stopped, the connection is there). */
  answering(): boolean;
}

/**
 * identical: byte for byte what was wanted. same-settings: every setting an effect uses is equal; `unused` values in
 * slots the effects do not use differ. unchanged: the plan had nothing to do. skipped: refused by the plan.
 * failed: see `detail`. not-done: the run ended before this preset.
 */
export type Outcome = 'unchanged' | 'identical' | 'same-settings' | 'failed' | 'skipped' | 'not-done';

export interface RowResult {
  index: number;
  label: string;
  name: string;
  /** What the plan foresaw, in words. */
  planned: string;
  outcome: Outcome;
  detail: string;
  /** For same-settings: how many values in unused slots differ. */
  unused: number;
  /** How many messages that overwrite stored data were sent for this preset. */
  persistent: number;
}

export interface Stopped {
  index: number;
  label: string;
  /** What the run was doing. */
  stage: string;
  /** Why it stopped. */
  message: string;
  /** What is known about the preset that was in progress. */
  state: string;
  /** That preset is the current one and its live sound may differ from what is stored. */
  unsaved: boolean;
}

export interface RunResult {
  rows: RowResult[];
  /** The run ended early because something did not go as expected; nothing was sent after it. */
  stopped: Stopped | null;
  /** The user asked to stop; the preset under way was finished first. */
  cancelled: boolean;
}

export interface RunHooks {
  cancelled(): boolean;
  /** A preset is being worked on, or has its result. */
  progress(index: number, state: 'working' | RowResult, stage?: string): void;
}

/** Something a run found that it does not go on from. */
class RestoreStop extends Error {}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What the stored preset is, against what was wanted. */
export function judge(wanted: StoredPreset, got: { name: string; preset: Preset }, catalog: CatalogIndex | null): { outcome: 'identical' | 'same-settings' | 'failed'; detail: string; unused: number } {
  if (identical(wanted, got)) return { outcome: 'identical', detail: 'Identical to what was wanted, byte for byte.', unused: 0 };
  const differences = usedDifferences(wanted.preset, got.preset, catalog, { stored: true });
  if (wanted.name !== got.name) differences.unshift(`the name reads “${got.name}” instead of “${wanted.name}”`);
  if (differences.length) return { outcome: 'failed', detail: `The stored preset differs from what was wanted: ${differences.join('; ')}.`, unused: 0 };
  const unused = unusedDifferences(wanted.preset, got.preset, catalog);
  return {
    outcome: 'same-settings',
    unused,
    detail: `Same settings: every setting its effects use is equal. ${unused} ${unused === 1 ? 'value' : 'values'} in slots the effects do not use ${unused === 1 ? 'differs' : 'differ'}; live writes cannot set those, and they do not change the sound.`,
  };
}

/**
 * Runs the rows of a plan, one preset after the other. The first thing that does not go as expected ends the run:
 * nothing more is sent, and the result says which presets are done, which one was in progress and what is known
 * about it. A stored preset changes with one message only (a copy or a save), so there is no half-written one.
 */
export async function runRestore(rows: PlanRow[], io: RestoreIO, catalog: CatalogIndex | null, hooks: RunHooks): Promise<RunResult> {
  const results: RowResult[] = [];
  let stopped: Stopped | null = null;
  let cancelled = false;
  const result = (row: PlanRow, outcome: Outcome, detail: string, unused = 0, persistent = 0): RowResult =>
    ({ index: row.index, label: row.label, name: row.wanted.name, planned: row.text, outcome, detail, unused, persistent });

  for (const row of rows) {
    const done = (r: RowResult) => {
      results.push(r);
      hooks.progress(row.index, r);
    };
    if (row.action.kind === 'none') {
      done(result(row, 'unchanged', 'Nothing to do: the pedal already held it.'));
      continue;
    }
    if (row.action.kind === 'skip') {
      done(result(row, 'skipped', `Skipped: ${row.action.reasons.join('; ')}.`));
      continue;
    }
    if (stopped) {
      done(result(row, 'not-done', 'Not done: the run had stopped.'));
      continue;
    }
    if (!cancelled && hooks.cancelled()) cancelled = true;
    if (cancelled) {
      done(result(row, 'not-done', 'Not done: the run was stopped before this preset.'));
      continue;
    }

    const { index, wanted, label } = row;
    let stage = '';
    /** Messages that overwrite the stored preset, sent so far for this row. */
    let persistent = 0;
    /** The preset was selected for this row: it is the current one, and its live sound may have been changed. */
    let selected = false;
    const at = (text: string) => {
      stage = text;
      hooks.progress(index, 'working', text);
    };
    /** One of the three persistent messages: counted before it leaves, since from then on the preset may have changed. */
    const store = async (text: string, send: () => Promise<string | null>) => {
      at(text);
      persistent++;
      return send();
    };
    try {
      const action = row.action;
      if (action.kind === 'copy') {
        at(`reading ${presetLabel(action.source)}, the source of the copy`);
        const source = await io.readStored(action.source);
        if (!samePresetBytes(source.preset, wanted.preset) || (!action.rename && source.name !== wanted.name)) {
          throw new RestoreStop(`${presetLabel(action.source)} on the pedal is no longer what it was when the plan was made`);
        }
        await store(`copying ${presetLabel(action.source)} onto ${label}`, () => io.copy(index, action.source));
      }
      if (action.kind === 'rename' || (action.kind === 'copy' && action.rename)) {
        // a rename was tried on a pedal for the current preset only: select first
        at(`selecting ${label}`);
        selected = true;
        await io.select(index);
        await store(`renaming ${label}`, () => io.rename(index, wanted.name));
      }
      if (action.kind === 'rebuild') {
        if (!catalog) throw new RestoreStop('there is no effect catalogue any more');
        at(`selecting ${label}`);
        selected = true;
        let live = await io.select(index);
        const send = async (steps: LiveStep[], what: string) => {
          if (steps.length) at(`setting ${what}`);
          for (const step of steps) live = (await io.write(step)) ?? live;
        };
        await send(structureSteps(live, wanted.preset), 'chain, switches and effects');
        // the effects are in place now: what the pedal holds decides which values still differ
        live = await io.readLive();
        await send(switchSteps(live, wanted.preset, catalog), 'Sync switches');
        await send(valueSteps(live, wanted.preset, catalog), 'parameters, volume, tempo and footswitches');
        at('comparing the live sound with what is wanted');
        live = await io.readLive();
        const differences = usedDifferences(wanted.preset, live, catalog);
        if (differences.length) throw new RestoreStop(`after the live writes the pedal’s live sound still differs from what is wanted (${differences.join('; ')}), so nothing was saved`);
        await store(`saving ${label}`, () => io.save(index, wanted.name));
      }
      at(`reading stored ${label} and comparing`);
      const verdict = judge(wanted, await io.readStored(index), catalog);
      const r = result(row, verdict.outcome, verdict.detail, verdict.unused, persistent);
      if (verdict.outcome === 'failed') {
        stopped = { index, label, stage, message: verdict.detail, state: `Stored ${label} was written and read back: it is not what was wanted.`, unsaved: false };
      }
      done(r);
    } catch (e) {
      const why = message(e);
      let state: string;
      let outcome: Outcome = 'failed';
      if (persistent === 0) {
        state = `Stored ${label} was not changed: no message that overwrites it had been sent.`;
      } else {
        // a copy, save or rename had left: read what the pedal holds now, if it still answers
        state = `Whether stored ${label} was changed is not known: the pedal did not answer after “${stage}”. It holds either what it held before or what the message wrote; a stored preset changes with that one message only. Compare the backup with the pedal when it answers again.`;
        if (io.answering()) {
          try {
            const got = await io.readStored(index);
            const verdict = judge(wanted, got, catalog);
            if (verdict.outcome !== 'failed') {
              outcome = verdict.outcome;
              state = `Stored ${label} was read afterwards and is what was wanted (${verdict.outcome === 'identical' ? 'identical' : 'same settings'}).`;
            } else if (identical(row.before, got)) state = `Stored ${label} was read afterwards: it is unchanged, as before the run.`;
            else state = `Stored ${label} was read afterwards: it is neither what it was nor what was wanted. ${verdict.detail}`;
          } catch {
            // the state stays "not known"
          }
        }
      }
      const unsaved = selected && row.action.kind === 'rebuild' && outcome === 'failed';
      if (unsaved) state += ` ${label} is the current preset, and its live sound may hold changes from this run that are not saved.`;
      stopped = { index, label, stage, message: why, state, unsaved };
      done(result(row, outcome, `Stopped while ${stage}: ${why}${/[.!?]$/.test(why) ? '' : '.'} ${state}`, 0, persistent));
    }
  }
  return { rows: results, stopped, cancelled };
}

// ---------------------------------------------------------------------------------------------------------------
// The report

export const OUTCOME_LABEL: Record<Outcome, string> = {
  unchanged: 'No change',
  identical: 'Identical',
  'same-settings': 'Same settings',
  failed: 'Failed',
  skipped: 'Skipped',
  'not-done': 'Not done',
};

export interface ReportInfo {
  mode: RestoreMode;
  /** The backup file's name, for a restore from a file. */
  source: string;
  started: Date;
  app: string;
  firmware: string | null;
  device: string;
  /** What happened at the end: which preset is selected, what the user should know. */
  ending: string[];
  /** Late acknowledgements, answers asked for twice, late answers during the run. */
  connection: string[];
}

/** "smartbox-restore-report-2026-12-11-0930.txt", in local time. */
export function reportFilename(started: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `smartbox-restore-report-${started.getFullYear()}-${two(started.getMonth() + 1)}-${two(started.getDate())}-${two(started.getHours())}${two(started.getMinutes())}.txt`;
}

/** One line: how many presets ended how. */
export function summary(result: RunResult): string {
  const count = (o: Outcome) => result.rows.filter((r) => r.outcome === o).length;
  const parts = (Object.keys(OUTCOME_LABEL) as Outcome[]).filter((o) => count(o) > 0).map((o) => `${count(o)} ${OUTCOME_LABEL[o].toLowerCase()}`);
  return `${result.rows.length} ${result.rows.length === 1 ? 'preset' : 'presets'}: ${parts.join(', ')}.`;
}

/** The report of a run as a text file. */
export function restoreReport(info: ReportInfo, result: RunResult): string {
  const lines = [
    'Smart Box Editor: restore report',
    `${info.mode === 'factory' ? 'Reset user presets to the factory presets of the same number' : `Restore user presets from the backup file ${info.source}`}`,
    `Started: ${info.started.toISOString()}`,
    `Editor: ${info.app}    Pedal: ${info.device}${info.firmware ? `, firmware ${info.firmware}` : ''}`,
    '',
    summary(result),
    result.stopped
      ? `THE RUN STOPPED at ${result.stopped.label} while ${result.stopped.stage}: ${result.stopped.message}`
      : result.cancelled ? 'The run was stopped by the user after the preset that was under way.' : 'The run went through to the end.',
    ...(result.stopped ? [result.stopped.state, 'Nothing was sent after that.'] : []),
    '',
    'Identical: the stored preset equals what was wanted byte for byte.',
    'Same settings: every setting its effects use is equal; values in slots the effects do not use differ.',
    '',
  ];
  for (const r of result.rows) {
    lines.push(`${r.label}  ${r.name.padEnd(10)}  ${OUTCOME_LABEL[r.outcome].padEnd(13)}  planned: ${r.planned}`);
    lines.push(`     ${r.detail}`);
  }
  lines.push('', ...info.ending);
  if (info.connection.length) lines.push('', ...info.connection);
  return `${lines.join('\n')}\n`;
}
