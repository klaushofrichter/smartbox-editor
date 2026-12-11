// Planning a restore, the order of its live writes and the judgement of its result, on invented presets.
import { describe, expect, test } from 'vitest';
import { createFactoryState } from './protocol/sim/pedal.js';
import type { StoredPreset } from './backups';
import { DEMO_CATALOG, forLibrary, indexOf } from './catalog';
import {
  identical, judge, planRestore, rebuildProblems, restoreReport, reportFilename, runRestore, samePresetBytes, structureSteps, summary, switchSteps,
  unusedDifferences, usedDifferences, valueSteps, type LiveStep, type RestoreIO, type RunResult,
} from './restore';

const catalog = indexOf(DEMO_CATALOG);
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
/** An invented pedal: 100 presets, each user preset equal to the factory preset of the same number. */
const pedalPresets = (): StoredPreset[] => createFactoryState({ catalog: forLibrary(DEMO_CATALOG) }).presets.map((p, index) => ({ index, name: p.name, preset: copy(p.preset) }));
const all = Array.from({ length: 50 }, (_, i) => i);
const kinds = (rows: ReturnType<typeof planRestore>) => rows.map((r) => r.action.kind);

describe('equality', () => {
  test('byte for byte: every field counts, also a slot no effect uses, section 0004 and the sign of zero', () => {
    const [a] = pedalPresets();
    const same = copy(a);
    expect(identical(a, same)).toBe(true);
    for (const change of [
      (p: StoredPreset) => { p.name = 'Other'; },
      (p: StoredPreset) => { p.preset.values[0][7] = 3; },
      (p: StoredPreset) => { p.preset.section4 = [1, 2]; },
      (p: StoredPreset) => { delete p.preset.section4; },
      (p: StoredPreset) => { p.preset.signature[3] = 9; },
      (p: StoredPreset) => { p.preset.layout = 3; },
      (p: StoredPreset) => { p.preset.footswitchMasks[1] = 0; },
      (p: StoredPreset) => { p.preset.values[0][7] = -0; },
    ]) {
      const other = copy(a);
      change(other);
      if (Object.is(other.preset.values[0][7], 0) && other.name === a.name && JSON.stringify(other) === JSON.stringify(a)) other.preset.values[0][7] = -0; // JSON drops the sign
      expect(identical(a, other)).toBe(false);
    }
    // a value as a file may hold it and the 32-bit number the pedal stores are the same bytes
    const rounded = copy(a);
    rounded.preset.values[1][1] = 0.1;
    const stored = copy(a);
    stored.preset.values[1][1] = Math.fround(0.1);
    expect(samePresetBytes(rounded.preset, stored.preset)).toBe(true);
  });

  test('used and unused: a left-over value in a slot the effect lacks is not a difference in settings', () => {
    const [a] = pedalPresets();
    const b = copy(a);
    b.preset.values[0][5] = 42; // NR's first effect uses slot 0 only
    b.preset.values[8][7] = 9;
    expect(usedDifferences(a.preset, b.preset, catalog, { stored: true })).toEqual([]);
    expect(unusedDifferences(a.preset, b.preset, catalog)).toBe(2);
    expect(judge(a, b, catalog)).toMatchObject({ outcome: 'same-settings', unused: 2 });
    b.preset.values[0][0] = 99;
    b.preset.volume = 1;
    expect(usedDifferences(a.preset, b.preset, catalog)).toEqual([`preset volume 1 instead of ${a.preset.volume}`, 'NR Threshold: 99 instead of 30']);
    expect(judge(a, b, catalog).outcome).toBe('failed');
    // without a catalogue every slot counts
    expect(usedDifferences(a.preset, { ...b.preset, volume: a.preset.volume }, null).length).toBe(3);
    // section 0004 and the name belong to a stored preset
    const c = copy(a);
    c.preset.section4 = [1, 0];
    expect(usedDifferences(a.preset, c.preset, catalog)).toEqual([]);
    expect(judge(a, c, catalog).detail).toMatch(/section 0004 reads 1, 0/);
    expect(judge(a, { ...copy(a), name: 'Else' }, catalog).detail).toMatch(/the name reads “Else”/);
    expect(judge(a, copy(a), catalog)).toMatchObject({ outcome: 'identical', unused: 0 });
  });
});

describe('the plan', () => {
  test('reset to factory: no change where the user preset equals its factory preset, else one copy from it', () => {
    const pedal = pedalPresets();
    pedal[4].preset.volume = 1;
    pedal[9].name = 'Mine';
    pedal[11].preset.values[0][6] = 5; // only a slot no effect uses: still not identical
    const rows = planRestore('factory', all, pedal, null, catalog);
    expect(rows).toHaveLength(50);
    expect(rows.filter((r) => r.action.kind !== 'none').map((r) => [r.label, r.action])).toEqual([
      ['P05', { kind: 'copy', source: 54, rename: false }],
      ['P10', { kind: 'copy', source: 59, rename: false }],
      ['P12', { kind: 'copy', source: 61, rename: false }],
    ]);
    expect(rows[4].text).toBe('Copy from F05');
    expect(rows[4].wanted).toEqual({ index: 4, name: pedal[54].name, preset: pedal[54].preset });
    // needs no catalogue: nothing is checked that a copy does not need
    expect(kinds(planRestore('factory', [4, 5], pedal, null, null))).toEqual(['copy', 'none']);
    // factory presets and numbers that are no preset are never planned
    expect(planRestore('factory', [50, 99, -1, 2.5, 3], pedal, null, catalog).map((r) => r.index)).toEqual([3]);
  });

  test('from a backup: no change, copy (with or without rename), rename, rebuild', () => {
    const backup = pedalPresets();
    const pedal = pedalPresets();
    pedal[1].preset.volume = 2; // the backup's P02 equals F02 on the pedal: one copy
    pedal[2] = { ...copy(pedal[30]), index: 2 }; // the same
    pedal[3].name = 'Renamed'; // only the name differs
    backup[5].preset.bpm = 201; // equals nothing on the pedal
    backup[6].name = 'Other'; // the pedal's P07 has the sound
    backup[7] = { ...copy(backup[20]), index: 7, name: 'Twenty' }; // equals P21 and F21 in sound, not in name
    const rows = planRestore('backup', all, pedal, backup, catalog);
    expect(rows.filter((r) => r.action.kind !== 'none').map((r) => [r.label, r.action])).toEqual([
      ['P02', { kind: 'copy', source: 51, rename: false }],
      ['P03', { kind: 'copy', source: 52, rename: false }],
      ['P04', { kind: 'copy', source: 53, rename: false }], // a copy brings the name: no select, no rename
      ['P06', { kind: 'rebuild' }],
      ['P07', { kind: 'copy', source: 56, rename: true }],
      ['P08', { kind: 'copy', source: 20, rename: true }],
    ]);
    expect(rows[7].text).toBe('Copy from P21, then rename to “Twenty”');
    // with no other preset holding the sound, a name that differs is a rename
    const lonely = pedalPresets();
    lonely[3].preset.volume = 3;
    const file = copy(lonely);
    file[3].name = 'Alone';
    expect(planRestore('backup', [3], lonely, file, catalog)[0].action).toEqual({ kind: 'rename' });
    // a copy is preferred from the factory preset of the same number, then from one that has the name already
    const twins = pedalPresets();
    const wanted = copy(twins);
    twins[0].preset.volume = 9;
    twins[60] = { ...copy(twins[50]), index: 60 };
    expect(planRestore('backup', [0], twins, wanted, catalog)[0].action).toEqual({ kind: 'copy', source: 50, rename: false });
    twins[50].name = 'Changed';
    expect(planRestore('backup', [0], twins, wanted, catalog)[0].action).toEqual({ kind: 'copy', source: 60, rename: false });
  });

  test('a preset that cannot be rebuilt is skipped, with the reason', () => {
    const pedal = pedalPresets();
    const reasons = (change: (p: StoredPreset) => void, index: CatalogIndexLike = catalog) => {
      const backup = pedalPresets();
      backup[0].preset.bpm = 250; // nothing on the pedal equals it
      change(backup[0]);
      const action = planRestore('backup', [0], pedal, backup, index)[0].action;
      return action.kind === 'skip' ? action.reasons : action.kind;
    };
    expect(reasons(() => {})).toBe('rebuild');
    expect(reasons((p) => { p.preset.section4 = [1, 2]; })).toEqual(['its section 0004 is 1, 2, not 1, 1 as in every preset read from a pedal; no message is known that writes it']);
    expect(reasons((p) => { delete p.preset.section4; })[0]).toMatch(/section 0004 is missing/);
    expect(reasons((p) => { p.preset.effects[3] = 4242; })).toEqual(['effect number 4242 is not in the catalogue for AMP']);
    expect(reasons((p) => { p.preset.effects[3] = p.preset.effects[2]; })[0]).toMatch(/is not in the catalogue for AMP/); // another module's effect
    expect(reasons((p) => { p.preset.values[3][0] = 101; })).toEqual(['AMP Gain is 101, outside 0 to 100']);
    expect(reasons((p) => { p.preset.values[3][0] = -1; })).toEqual(['AMP Gain is -1, outside 0 to 100']);
    expect(reasons((p) => { p.name = 'What?'; })[0]).toMatch(/its name "What\?" cannot be written/);
    expect(reasons((p) => { p.name = 'Much too long'; })[0]).toMatch(/cannot be written/);
    expect(reasons((p) => { p.preset.volume = 101; })).toEqual(['its preset volume 101 is not 0 to 100']);
    expect(reasons((p) => { p.preset.bpm = 261; })).toEqual(['its tempo 261 is not 40 to 260 BPM']);
    expect(reasons((p) => { p.preset.chain = [3, 2, 0, 1, 4, 5, 6, 7, 8, 9]; })).toEqual(['its chain order is not one the pedal’s editor offers']);
    expect(reasons((p) => { p.preset.footswitchMasks = [4, 4]; })).toEqual(['it has a module on both footswitches, which was never written to a pedal']);
    expect(reasons((p) => { p.preset.footswitchMasks = [1 << 9, 0]; })[0]).toMatch(/footswitch assignments/);
    expect(reasons((p) => { p.preset.enabledMask = 1 << 10; })[0]).toMatch(/module switches/);
    expect(reasons((p) => { p.preset.signature = [1, 2, 3, 4]; })).toEqual(['its format fields differ from the pedal’s, and no message writes them']);
    expect(reasons((p) => { p.preset.values[3] = [1, 2, 3]; })).toEqual(['AMP does not have 8 values']);
    expect(reasons(() => {}, null)).toEqual(['no effect catalogue is loaded, so its effects and values cannot be checked']);
    // several reasons are all given
    expect(reasons((p) => { p.preset.section4 = [0, 0]; p.preset.values[3][0] = 500; })).toHaveLength(2);
    // a Sync switch must be 0 or 1, and the value it governs a note value while it is on
    const synced = (change: (values: number[]) => void) => reasons((p) => {
      p.preset.effects[7] = 2049; // Clear Echo: Mix, Time (Sync 3), Feedback, Sync
      p.preset.values[7] = [20, 500, 30, 0, 0, 0, 0, 0];
      change(p.preset.values[7]);
    });
    expect(synced(() => {})).toBe('rebuild');
    expect(synced((v) => { v[3] = 2; })).toEqual(['DLY Sync is 2, not 0 or 1']);
    expect(synced((v) => { v[3] = 1; })).toEqual(['DLY Time is 500, not a note value 0 to 10 (its Sync is on)']);
    expect(synced((v) => { v[3] = 1; v[1] = 7; })).toBe('rebuild');
    expect(synced((v) => { v[1] = 7; })).toEqual(['DLY Time is 7, outside 20 to 1000']);
    // a slot the effect does not use is not checked: nothing writes it
    expect(reasons((p) => { p.preset.values[0][7] = 123456; })).toBe('rebuild');
    expect(rebuildProblems(pedal[0], pedal[0].preset, catalog)).toEqual([]);
  });
});
type CatalogIndexLike = typeof catalog | null;

describe('the live writes of a rebuild', () => {
  const [base] = pedalPresets();
  test('first the chain, the switches and the effects; then Sync switches; then values, volume, tempo, footswitches', () => {
    const live = copy(base.preset);
    const wanted = copy(base.preset);
    wanted.chain = [1, 0, 2, 3, 4, 5, 6, 7, 8, 9];
    wanted.enabledMask = live.enabledMask ^ 0b1000000101; // NR, DRV and the AMP's Clone bit
    wanted.effects[7] = 2050; // Dusty Tape
    wanted.effects[1] = 516; // Pulse: Depth, Rate (Sync 3), Sync
    expect(structureSteps(live, wanted)).toEqual([
      { kind: 'chain', order: wanted.chain },
      { kind: 'module', module: 0, on: !((live.enabledMask >> 0) & 1) },
      { kind: 'module', module: 2, on: !((live.enabledMask >> 2) & 1) },
      { kind: 'amp', clone: !((live.enabledMask >> 9) & 1) },
      { kind: 'effect', module: 1, effect: 516 },
      { kind: 'effect', module: 7, effect: 2050 },
    ]);
    expect(structureSteps(wanted, wanted)).toEqual([]);

    // the pedal after the effect selects: the new effects with their defaults
    const after = copy(wanted);
    after.values[1] = [45, 2.5, 0, 0, 0, 0, 0, 0];
    after.values[7] = [25, 300, 40, 0, 20, 0, 0, 0];
    wanted.values[1] = [45, 6, 0, 1, 0, 0, 0, 0]; // Sync on, the Rate a note value
    wanted.values[7] = [25, 444, 40, 0, 20, 0, 0, 0];
    wanted.values[3][0] = live.values[3][0] + 1;
    wanted.volume = live.volume - 1;
    wanted.bpm = live.bpm + 1;
    wanted.footswitchMasks = [1 << 7, 1 << 2]; // the two swapped: both removals come before the assignments
    expect(switchSteps(after, wanted, catalog)).toEqual([{ kind: 'parameter', module: 1, parameter: 3, value: 1, isSwitch: true }]);
    // the pedal after the switch: Sync on put the note value 4 into the Rate
    after.values[1] = [45, 4, 0, 1, 0, 0, 0, 0];
    expect(switchSteps(after, wanted, catalog)).toEqual([]);
    const steps = valueSteps(after, wanted, catalog);
    expect(steps).toEqual([
      { kind: 'parameter', module: 1, parameter: 1, value: 6, isSwitch: false },
      { kind: 'parameter', module: 3, parameter: 0, value: wanted.values[3][0], isSwitch: false },
      { kind: 'parameter', module: 7, parameter: 1, value: 444, isSwitch: false },
      { kind: 'volume', value: wanted.volume },
      { kind: 'tempo', value: wanted.bpm },
      { kind: 'footswitch', footswitch: 0, module: 2, assigned: false },
      { kind: 'footswitch', footswitch: 1, module: 7, assigned: false },
      { kind: 'footswitch', footswitch: 1, module: 8, assigned: false },
      { kind: 'footswitch', footswitch: 0, module: 7, assigned: true },
      { kind: 'footswitch', footswitch: 1, module: 2, assigned: true },
    ]);
    // nothing is ever written to a slot the effect does not use
    wanted.values[0][6] = 77;
    expect(valueSteps(after, wanted, catalog)).toEqual(steps);
    // a module whose effect is not yet the wanted one gets no value writes: the effect comes first
    expect(valueSteps(live, wanted, catalog).some((s) => s.kind === 'parameter' && s.module === 7)).toBe(false);
  });
});

describe('a run, against calls that are scripted here', () => {
  /** A pretend pedal that holds presets and does what the three persistent calls and the live writes say. */
  function scripted(pedal: StoredPreset[], twist: Partial<RestoreIO> = {}) {
    const calls: string[] = [];
    let current = 0;
    let live = copy(pedal[0].preset);
    const io: RestoreIO = {
      readStored: async (i) => { calls.push(`read ${i}`); return copy(pedal[i]); },
      readLive: async () => { calls.push('live'); return copy(live); },
      select: async (i) => { calls.push(`select ${i}`); current = i; live = copy(pedal[i].preset); delete live.section4; return copy(live); },
      write: async (step: LiveStep) => {
        calls.push(step.kind);
        if (step.kind === 'volume') live.volume = step.value;
        else if (step.kind === 'tempo') live.bpm = step.value;
        else if (step.kind === 'parameter') live.values[step.module][step.parameter] = step.value;
        else if (step.kind === 'effect') live.effects[step.module] = step.effect;
        return null;
      },
      copy: async (d, s) => { calls.push(`COPY ${s}>${d}`); pedal[d] = { ...copy(pedal[s]), index: d }; return null; },
      save: async (i, name) => { calls.push(`SAVE ${i}`); if (i !== current) throw new Error('not current'); pedal[i] = { index: i, name, preset: { ...copy(live), section4: [1, 1] } }; return null; },
      rename: async (i, name) => { calls.push(`RENAME ${i}`); if (i !== current) throw new Error('not current'); pedal[i].name = name; return null; },
      answering: () => true,
      ...twist,
    };
    return { io, calls, pedal };
  }
  const hooks = (cancelAfter = Infinity) => {
    const seen: string[] = [];
    let finished = 0;
    return {
      seen,
      cancelled: () => finished >= cancelAfter,
      progress: (index: number, state: 'working' | { outcome: string }, stage?: string) => {
        if (state === 'working') seen.push(`${index}: ${stage}`);
        else {
          finished++;
          seen.push(`${index} = ${state.outcome}`);
        }
      },
    };
  };
  const outcomes = (r: RunResult) => r.rows.map((row) => `${row.label} ${row.outcome}`);

  test('each path: nothing, copy, copy and rename, rename, rebuild; every stored preset is read back at the end', async () => {
    const pedal = pedalPresets();
    const backup = pedalPresets();
    pedal[1].preset.volume = 2;
    backup[2].name = 'Third';
    backup[3].preset.bpm = 222;
    backup[3].preset.values[3][0] = 77;
    backup[4].preset.section4 = [2, 2];
    backup[4].preset.bpm = 223;
    const rows = planRestore('backup', [0, 1, 2, 3, 4], pedal, backup, catalog);
    expect(kinds(rows)).toEqual(['none', 'copy', 'copy', 'rebuild', 'skip']);
    const { io, calls } = scripted(pedal);
    const result = await runRestore(rows, io, catalog, hooks());
    expect(outcomes(result)).toEqual(['P01 unchanged', 'P02 identical', 'P03 identical', 'P04 identical', 'P05 skipped']);
    expect(result.stopped).toBeNull();
    expect(calls).toEqual([
      'read 51', 'COPY 51>1', 'read 1',
      'read 52', 'COPY 52>2', 'select 2', 'RENAME 2', 'read 2',
      'select 3', 'live', 'parameter', 'tempo', 'live', 'SAVE 3', 'read 3',
    ]);
    expect(result.rows.map((r) => r.persistent)).toEqual([0, 1, 2, 1, 0]);
    expect(identical(pedal[3], backup[3])).toBe(true);
    expect(summary(result)).toBe('5 presets: 1 no change, 3 identical, 1 skipped.');
  });

  test('a rebuilt preset with left-over values the live writes cannot set: same settings, with the count', async () => {
    const pedal = pedalPresets();
    const backup = pedalPresets();
    backup[3].preset.bpm = 222;
    backup[3].preset.values[0][5] = 12;
    backup[3].preset.values[8][7] = 3;
    const { io } = scripted(pedal);
    const result = await runRestore(planRestore('backup', [3], pedal, backup, catalog), io, catalog, hooks());
    expect(result.rows[0]).toMatchObject({ outcome: 'same-settings', unused: 2 });
    expect(result.rows[0].detail).toMatch(/2 values in slots the effects do not use differ/);
    expect(result.stopped).toBeNull();
  });

  test('the live compare fails: nothing is saved, the run stops, and the rest is not done', async () => {
    const pedal = pedalPresets();
    const backup = pedalPresets();
    backup[3].preset.values[3][0] = 77;
    backup[5].preset.bpm = 211;
    const base = scripted(pedal);
    // a pedal that acknowledges a parameter write and does not apply it
    const { io, calls } = scripted(pedal, { write: async (step) => (step.kind === 'parameter' ? null : base.io.write(step)) });
    const result = await runRestore(planRestore('backup', [3, 5], pedal, backup, catalog), io, catalog, hooks());
    expect(outcomes(result)).toEqual(['P04 failed', 'P06 not-done']);
    expect(calls.filter((c) => /^[A-Z]/.test(c))).toEqual([]); // no save, no copy, no rename
    expect(result.stopped).toMatchObject({ index: 3, stage: 'comparing the live sound with what is wanted', unsaved: true });
    expect(result.stopped!.message).toMatch(/still differs from what is wanted \(AMP Gain: 30 instead of 77\), so nothing was saved/);
    expect(result.stopped!.state).toBe('Stored P04 was not changed: no message that overwrites it had been sent. P04 is the current preset, and its live sound may hold changes from this run that are not saved.');
    expect(identical(pedal[3], pedalPresets()[3])).toBe(true);
  });

  test('a failure after the save or copy left: the stored preset is read and the report says what it holds', async () => {
    const backup = pedalPresets();
    backup[3].preset.bpm = 222;
    const plan = (pedal: StoredPreset[]) => planRestore('backup', [3, 4], pedal, backup, catalog);
    // the save was carried out, its acknowledgement never came
    let run = scripted(pedalPresets());
    let save = run.io.save;
    let result = await runRestore(plan(run.pedal), { ...run.io, save: async (i, n) => { await save(i, n); throw new Error('no acknowledgement'); } }, catalog, hooks());
    expect(result.rows[0].outcome).toBe('identical');
    expect(result.stopped).toMatchObject({ stage: 'saving P04', message: 'no acknowledgement', unsaved: false });
    expect(result.stopped!.state).toBe('Stored P04 was read afterwards and is what was wanted (identical).');
    // the save was not carried out
    run = scripted(pedalPresets());
    result = await runRestore(plan(run.pedal), { ...run.io, save: async () => { throw new Error('no acknowledgement'); } }, catalog, hooks());
    expect(result.rows[0].outcome).toBe('failed');
    expect(result.stopped!.state).toMatch(/^Stored P04 was read afterwards: it is unchanged, as before the run\. P04 is the current preset, and its live sound may hold changes/);
    // it stored something else
    run = scripted(pedalPresets());
    save = run.io.save;
    result = await runRestore(plan(run.pedal), { ...run.io, save: async (i, n) => { await save(i, n); run.pedal[i].preset.volume = 0; return 'the stored preset differs'; } }, catalog, hooks());
    expect(result.rows[0].outcome).toBe('failed');
    expect(result.stopped!.message).toMatch(/The stored preset differs from what was wanted: preset volume 0 instead of/);
    // the pedal went silent: nothing can be read, and the report says what is and is not known
    run = scripted(pedalPresets());
    result = await runRestore(plan(run.pedal), { ...run.io, save: async () => { throw new Error('silent'); }, answering: () => false }, catalog, hooks());
    expect(result.stopped!.state).toMatch(/^Whether stored P04 was changed is not known: the pedal did not answer after “saving P04”\. It holds either what it held before or what the message wrote/);
    expect(result.rows.map((r) => r.outcome)).toEqual(['failed', 'unchanged']);
    // a failure before anything persistent was sent says so
    run = scripted(pedalPresets());
    result = await runRestore(plan(run.pedal), { ...run.io, select: async () => { throw new Error('no answer'); } }, catalog, hooks());
    expect(result.stopped).toMatchObject({ stage: 'selecting P04', unsaved: true });
    expect(result.stopped!.state).toMatch(/^Stored P04 was not changed/);
  });

  test('a source that changed since the plan is not copied', async () => {
    const pedal = pedalPresets();
    pedal[1].preset.volume = 2;
    const rows = planRestore('factory', [1], pedal, null, catalog);
    pedal[51] = { ...copy(pedal[51]), preset: { ...copy(pedal[51].preset), volume: 7 } }; // changed on the pedal after the plan
    const { io, calls } = scripted(pedal);
    const result = await runRestore(rows, io, catalog, hooks());
    expect(calls).toEqual(['read 51']);
    expect(result.stopped!.message).toBe('F02 on the pedal is no longer what it was when the plan was made');
    expect(result.stopped!.unsaved).toBe(false);
  });

  test('stopping: the preset under way is finished, the rest is not done', async () => {
    const pedal = pedalPresets();
    for (const i of [0, 1, 2]) pedal[i].preset.volume = 1;
    const { io, calls } = scripted(pedal);
    const watch = hooks(1);
    const result = await runRestore(planRestore('factory', [0, 1, 2, 3], pedal, null, catalog), io, catalog, watch);
    expect(outcomes(result)).toEqual(['P01 identical', 'P02 not-done', 'P03 not-done', 'P04 unchanged']);
    expect(result).toMatchObject({ cancelled: true, stopped: null });
    expect(calls).toEqual(['read 50', 'COPY 50>0', 'read 0']);
    expect(watch.seen.slice(0, 4)).toEqual(['0: reading F01, the source of the copy', '0: copying F01 onto P01', '0: reading stored P01 and comparing', '0 = identical']);
  });

  test('the report names every preset, the two kinds of equal, and where a run stopped', async () => {
    const pedal = pedalPresets();
    const backup = pedalPresets();
    pedal[1].preset.volume = 2;
    pedal[4].preset.volume = 2;
    backup[3].preset.bpm = 222;
    const run = scripted(pedal);
    const result = await runRestore(planRestore('backup', [0, 1, 3, 4], pedal, backup, catalog), { ...run.io, save: async () => { throw new Error('the pedal stopped answering'); }, answering: () => false }, catalog, hooks());
    const started = new Date(2026, 11, 11, 9, 5);
    expect(reportFilename(started)).toBe('smartbox-restore-report-2026-12-11-0905.txt');
    const text = restoreReport({ mode: 'backup', source: 'invented.json', started, app: 'test', firmware: 'V1.2.3', device: 'Simulated pedal', ending: ['The run stopped early; the editor wrote nothing more and selected nothing.'], connection: ['1 × late'] }, result);
    expect(text).toContain('Restore user presets from the backup file invented.json');
    expect(text).toContain('4 presets: 1 no change, 1 identical, 1 failed, 1 not done.');
    expect(text).toContain('THE RUN STOPPED at P04 while saving P04: the pedal stopped answering');
    expect(text).toContain('Whether stored P04 was changed is not known');
    expect(text).toContain('Nothing was sent after that.');
    expect(text).toMatch(/P02 {2}Sim 02 {6}Identical {6}planned: Copy from F02/);
    expect(text).toMatch(/P05 .* Not done/);
    expect(text).toContain('Same settings: every setting its effects use is equal');
    expect(text.trimEnd().endsWith('1 × late')).toBe(true);
  });
});
