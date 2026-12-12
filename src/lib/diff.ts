// What differs between two states of a preset, in the terms the editor shows: volume, tempo, chain, module switches,
// effects and parameter values. Used for the unsaved changes (the stored preset against the live buffer) and for
// comparing a backup with the pedal.
import { CLONE_MODULE, MODULES } from './protocol/index.js';
import type { Preset } from './protocol/messages.js';
import { divisionName, formatValue, paramLabel, type CatalogIndex } from './catalog';

export interface DiffRow {
  /** "Preset", a module name, or "Footswitch". */
  section: string;
  setting: string;
  before: string;
  after: string;
}

const onOff = (on: boolean) => (on ? 'on' : 'off');
/** Bit `n` of a mask is set. */
export const bit = (mask: number, n: number) => ((mask >>> n) & 1) === 1;
const same = (a: number, b: number) => Math.fround(a) === Math.fround(b);
/** A raw value as text, to three decimals at most. */
export const plain = (v: number) => Number(v.toFixed(3)).toString();
const chainText = (chain: number[]) => chain.filter((m) => m !== CLONE_MODULE).map((m) => MODULES[m] ?? `#${m}`).join(' → ');

/** The rows that differ between `before` and `after`; empty when the two hold the same sound. */
export function presetDiff(before: Preset, after: Preset, catalog: CatalogIndex | null): DiffRow[] {
  const rows: DiffRow[] = [];
  const add = (section: string, setting: string, a: string, b: string) => a !== b && rows.push({ section, setting, before: a, after: b });
  add('Preset', 'Volume', String(before.volume), String(after.volume));
  add('Preset', 'Tempo', `${before.bpm} BPM`, `${after.bpm} BPM`);
  add('Preset', 'Chain', chainText(before.chain), chainText(after.chain));
  for (let m = 0; m < MODULES.length; m++) {
    const section = MODULES[m];
    if (m === CLONE_MODULE) add('AMP', 'Uses', bit(before.enabledMask, m) ? 'Clone' : 'amp models', bit(after.enabledMask, m) ? 'Clone' : 'amp models');
    else add(section, 'Switch', onOff(bit(before.enabledMask, m)), onOff(bit(after.enabledMask, m)));
    const [ea, eb] = [before.effects[m], after.effects[m]];
    const [fa, fb] = [catalog?.effect(m, ea), catalog?.effect(m, eb)];
    if (ea !== eb) {
      add(section, 'Effect', fa?.name ?? `effect ${ea}`, fb?.name ?? `effect ${eb}`);
      continue; // another effect has other parameters: the effect row says it
    }
    const [va, vb] = [before.values[m] ?? [], after.values[m] ?? []];
    if (fa) {
      for (const p of fa.params) {
        const [x, y] = [va[p.id] ?? 0, vb[p.id] ?? 0];
        if (same(x, y)) continue;
        // while Sync is on, a Time or Rate value is a note division
        const show = (values: number[], v: number) => (p.sync != null && values[p.sync] === 1 ? divisionName(v, catalog?.catalog ?? null) : formatValue(p, v));
        rows.push({ section, setting: paramLabel(fa, p), before: show(va, x), after: show(vb, y) });
      }
    } else {
      va.forEach((x, k) => {
        if (!same(x, vb[k] ?? 0)) rows.push({ section, setting: `Value ${k}`, before: plain(x), after: plain(vb[k] ?? 0) });
      });
    }
  }
  before.footswitchMasks.forEach((mask, f) => {
    const list = (bits: number) => MODULES.filter((_, m) => m < CLONE_MODULE && bit(bits, m)).join(', ') || 'nothing';
    add('Footswitch', f === 0 ? 'Left switches' : f === 1 ? 'Right switches' : `Switch ${f + 1}`, list(mask), list(after.footswitchMasks[f] ?? 0));
  });
  return rows;
}

/** Whether two presets hold the same sound (what presetDiff compares). */
export const sameSound = (a: Preset, b: Preset, catalog: CatalogIndex | null) => presetDiff(a, b, catalog).length === 0;
