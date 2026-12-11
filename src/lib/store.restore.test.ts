// Restore through the editor, against the simulated pedal: what is sent and when, each path, what happens when the
// connection misbehaves in the middle of a run, and that nothing overwrites stored data before the dialog's yes.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { hexBytes } from './protocol/index.js';
import type { SimulatedPedal } from './protocol/sim/pedal.js';
import { makeBackup, type BackupFile, type StoredPreset } from './backups';
import { identical } from './restore';
import { Editor, type Question, type RestoreRequest } from './store.svelte';

const FAST = { read: 80, ack: 80, retryDelay: 10, lateAck: 10, controlChange: 1, follow: 5 };
const PERSISTENT = new Set(['11 4A', '11 4B', '11 4C', '11 11', '11 16', '11 17']);
const LIVE_WRITES = new Set(['11 42', '11 43', '11 44', '11 47', '11 48', '11 49', '11 4D']);

let editor: Editor;
let pedal: SimulatedPedal;

const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const ops = (from = 0) => pedal.received.slice(from).filter((r) => r.kind === 'message').map((r) => hexBytes(r.bytes.slice(0, 2)));
const writesSent = (from = 0) => ops(from).filter((op) => PERSISTENT.has(op) || LIVE_WRITES.has(op));
const persistentSent = (from = 0) => ops(from).filter((op) => PERSISTENT.has(op));
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(condition: () => unknown, what: string) {
  for (let i = 0; i < 2000; i++) {
    if (condition()) return;
    await tick(2);
  }
  throw new Error(`timed out waiting for ${what}`);
}
const stored = (): StoredPreset[] => pedal.presets.map((p, index) => ({ index, name: p.name, preset: copy(p.preset) }));
/** A backup of the simulated pedal as it is now, as a file would hold it; `change` then makes it differ. */
const backupOf = (change: (presets: StoredPreset[]) => void = () => {}): BackupFile => {
  const presets = stored();
  change(presets);
  return makeBackup(presets, { app: 'test', firmware: null });
};
const result = () => editor.restoreJob!.result!;
const outcomes = () => result().rows.map((r) => `${r.label} ${r.outcome}`);

/** Opens a restore and waits for its plan. The promise of the whole restore comes back with it. */
async function open(request: RestoreRequest) {
  const running = editor.restore(request);
  await until(() => editor.question || editor.restoreJob, 'the restore to open');
  if (editor.question?.kind === 'discard') editor.question.answer(true); // the stored current preset was changed behind the editor's back
  await until(() => editor.restoreJob?.phase === 'plan' && editor.question?.kind === 'restore', 'the plan');
  return { running }; // wrapped: an async function would wait for the promise itself
}
/** Answers the plan's question: a backup first (as the dialog's button does), then the yes for these presets. */
function confirm(selected?: number[], { backup = true } = {}) {
  if (backup) expect(editor.restoreBackup()?.backup.presets).toHaveLength(100);
  const rows = editor.restoreJob!.rows;
  (editor.question as Extract<Question, { kind: 'restore' }>).answer({ selected: selected ?? rows.map((r) => r.index) });
}
async function restore(request: RestoreRequest, selected?: number[]) {
  const { running } = await open(request);
  confirm(selected);
  return running;
}

beforeEach(async () => {
  editor = new Editor();
  editor.timeouts = FAST;
  editor.shipped = async () => null; // the invented catalogue
  editor.onConnection = (connection) => { connection.pedal!.frameInterval = 0; };
  expect(await editor.connect('simulated')).toBe(true);
  pedal = editor.simulatedPedal!;
});

afterEach(async () => {
  // whatever a test did, the names the editor shows are the pedal's (SB-037)
  if (editor.ready) expect(editor.names).toEqual(pedal.presets.map((p) => p.name));
  expect(pedal.dangerous).toEqual([]);
  expect(pedal.rejected).toEqual([]);
  expect(pedal.ruleBreaks).toEqual([]);
  expect(pedal.ignored).toEqual([]); // nothing was ever aimed at a factory preset
  await editor.disconnect();
});

describe('before the yes', () => {
  test('opening a restore reads the 100 presets and sends nothing else; cancel leaves the pedal as it is', async () => {
    pedal.presets[4].preset.volume = 1;
    const before = pedal.received.length;
    const { running } = await open({ mode: 'factory' });
    // the comparison that settles "unsaved changes?" (the stored preset and the live sound), then all 100
    expect(ops(before)).toEqual(['12 4F', '12 43', '12 41', '12 43', ...Array.from({ length: 100 }, () => '12 4F')]);
    expect(writesSent(before)).toEqual([]);
    expect(editor.restoreJob!.rows.filter((r) => r.action.kind !== 'none').map((r) => r.text)).toEqual(['Copy from F05']);
    editor.closeRestore();
    expect(await running).toBe(false);
    expect(editor.restoreJob).toBeNull();
    expect(writesSent(before)).toEqual([]);
  });

  test('without a backup made in this session the yes does nothing', async () => {
    pedal.presets[4].preset.volume = 1;
    const before = pedal.received.length;
    const { running } = await open({ mode: 'factory' });
    expect(editor.backupFresh).toBe(false);
    confirm(undefined, { backup: false });
    expect(await running).toBe(false);
    expect(writesSent(before)).toEqual([]);
    expect(pedal.presets[4].preset.volume).toBe(1);
  });

  test('a backup counts until the editor stores something, or the pedal reports a save of its own', async () => {
    expect((await editor.backup())?.backup.presets).toHaveLength(100);
    expect(editor.backupFresh).toBe(true);
    pedal.hand.setPresetVolume(3);
    await tick(30);
    expect(editor.backupFresh).toBe(true); // a live change stores nothing
    const renaming = editor.rename();
    await until(() => editor.question, 'the rename question');
    (editor.question as Extract<Question, { kind: 'rename' }>).answer({ name: 'Other' });
    expect(await renaming).toBe(true);
    expect(editor.backupFresh).toBe(false);
    await editor.backup();
    // a save made on the pedal by hand is reported as "names changed"
    const { encodeMessage, fromHex } = await import('./protocol/index.js');
    for (const wire of encodeMessage(fromHex('12 1B 02 00 00 00'))) editor.client!.receive(wire);
    expect(editor.backupFresh).toBe(false);
  });

  test('unsaved changes are asked about first; "no" opens nothing', async () => {
    await editor.setVolume(11, true);
    expect(editor.dirty).toBe(true);
    const before = pedal.received.length;
    const running = editor.restore({ mode: 'factory' });
    await until(() => editor.question, 'the question');
    expect(editor.question).toMatchObject({ kind: 'discard', label: 'P01', restore: true });
    (editor.question as Extract<Question, { kind: 'discard' }>).answer(null);
    expect(await running).toBe(false);
    expect(editor.restoreJob).toBeNull();
    expect(ops(before)).toEqual([]);
    expect(pedal.live.volume).toBe(11);
    // "yes" goes on to the plan; nothing is discarded before the run
    const again = editor.restore({ mode: 'factory' });
    await until(() => editor.question, 'the question');
    (editor.question as Extract<Question, { kind: 'discard' }>).answer(true);
    await until(() => editor.restoreJob?.phase === 'plan', 'the plan');
    expect(pedal.live.volume).toBe(11);
    editor.closeRestore();
    expect(await again).toBe(false);
    expect(pedal.live.volume).toBe(11);
  });

  test('where the pedal has not said whether there are unsaved changes, a comparison settles it', async () => {
    pedal.live.volume = 12; // changed before the editor connected, as far as the editor knows
    expect(editor.dirty).toBeNull();
    const running = editor.restore({ mode: 'factory' });
    await until(() => editor.question, 'the question');
    expect(editor.question!.kind).toBe('discard');
    editor.question!.answer(null as never);
    expect(await running).toBe(false);
  });

  test('a restore is not started twice, nor without a connection, nor from a backup that is not given', async () => {
    expect(await editor.restore({ mode: 'backup' })).toBe(false);
    const { running } = await open({ mode: 'factory' });
    expect(await editor.restore({ mode: 'factory' })).toBe(false);
    editor.closeRestore();
    await running;
    await editor.disconnect();
    expect(await editor.restore({ mode: 'factory' })).toBe(false);
    expect(await editor.connect('simulated')).toBe(true);
    pedal = editor.simulatedPedal!;
  });
});

describe('reset to factory', () => {
  test('one preset: one copy, read back, identical; the current preset is selected again', async () => {
    pedal.presets[49] = { name: 'Mine', preset: { ...copy(pedal.presets[49].preset), volume: 3 } };
    await editor.select(49);
    const before = pedal.received.length;
    const { running } = await open({ mode: 'factory', indexes: [49] });
    expect(editor.restoreJob!.rows.map((r) => r.text)).toEqual(['Copy from F50']);
    const planned = pedal.received.length;
    confirm();
    expect(await running).toBe(true);
    expect(writesSent(before)).toEqual(['11 4B', '11 43']);
    // the source is read before the copy, the stored preset after it
    const sent = pedal.received.slice(planned).filter((r) => r.kind === 'message').map((r) => hexBytes(r.bytes));
    expect(sent[0]).toBe('12 4F 63 00 00 00');
    expect(sent[1]).toBe('11 4B 31 00 63 00');
    // at the end the select of the preset that was current before, its live sound, and the names
    expect(sent.slice(-5)).toEqual(['11 43 31 00 00 00', '12 43', expect.stringMatching(/^12 41/), '12 43', '12 40']);
    expect(pedal.presets[49]).toEqual(pedal.presets[99]);
    expect(outcomes()).toEqual(['P50 identical']);
    expect(editor.restoreJob).toMatchObject({ phase: 'done' });
    expect(editor.restoreJob!.ending[0]).toBe('P50, the preset that was current before, is selected again. It was restored, so the pedal now plays the restored sound.');
    expect(pedal.live.volume).toBe(pedal.presets[99].preset.volume);
    expect(editor.names[49]).toBe(pedal.presets[99].name);
    expect(editor.dirty).toBe(false);
    expect(editor.backupFresh).toBe(false);
    expect(editor.restoreJob!.report!.text).toContain('P50  ');
    expect(editor.restoreJob!.report!.filename).toMatch(/^smartbox-restore-report-\d{4}-\d\d-\d\d-\d{4}\.txt$/);
    editor.closeRestore();
    expect(editor.restoreJob).toBeNull();
  });

  test('many: only the ticked presets are written, in order, and the rest stays', async () => {
    for (const i of [2, 7, 20, 33]) pedal.presets[i].preset.bpm = 41;
    const before = pedal.received.length;
    expect(await restore({ mode: 'factory' }, [2, 20, 33, 40])).toBe(true);
    expect(persistentSent(before)).toEqual(['11 4B', '11 4B', '11 4B']);
    expect(outcomes()).toEqual(['P03 identical', 'P21 identical', 'P34 identical', 'P41 unchanged']);
    expect(pedal.presets[7].preset.bpm).toBe(41); // not ticked
    for (const i of [2, 20, 33]) expect(pedal.presets[i]).toEqual(pedal.presets[i + 50]);
    expect(editor.restoreJob!.ending[0]).toBe('P01, the preset that was current before, is selected again; it was not changed by this run.');
    expect(editor.current).toBe(0);
    // the activity log has the run
    expect(editor.log.some((e) => e.text === 'Restore P03: Identical to what was wanted, byte for byte.')).toBe(true);
    expect(editor.log.at(-1)!.text).toMatch(/^Restore finished\. 4 presets: 1 no change, 3 identical\./);
  });

  test('all 50 on a pedal whose user presets were all changed', async () => {
    for (let i = 0; i < 50; i++) pedal.presets[i] = { name: `User ${i}`, preset: { ...copy(pedal.presets[(i + 1) % 50].preset), volume: i } };
    const before = pedal.received.length;
    expect(await restore({ mode: 'factory' })).toBe(true);
    expect(persistentSent(before)).toHaveLength(50);
    expect(new Set(persistentSent(before))).toEqual(new Set(['11 4B']));
    expect(result().rows.every((r) => r.outcome === 'identical')).toBe(true);
    for (let i = 0; i < 50; i++) expect(pedal.presets[i]).toEqual(pedal.presets[i + 50]);
  });

  test('nothing to do: no yes is possible and nothing is written', async () => {
    const before = pedal.received.length;
    const { running } = await open({ mode: 'factory' });
    expect(editor.restoreJob!.rows.every((r) => r.action.kind === 'none')).toBe(true);
    confirm();
    expect(await running).toBe(false);
    expect(writesSent(before)).toEqual([]);
  });
});

describe('restore from a backup', () => {
  test('every path in one run: no change, copy, copy and rename, rename, rebuild, skipped', async () => {
    const backup = backupOf((p) => {
      p[5].preset.volume = 17; // equals nothing on the pedal: rebuild
      p[5].preset.values[3][0] = 71;
      p[5].name = 'Rebuilt';
      p[6].preset.section4 = [1, 2]; // cannot be rebuilt
      p[6].preset.bpm = 77;
    });
    pedal.presets[1].preset.volume = 2; // the backup's P02 still equals F02: copy
    pedal.presets[2] = { name: 'Else', preset: copy(pedal.presets[30].preset) }; // the same
    pedal.presets[3].name = 'Renamed'; // F04 has sound and name: copy
    pedal.presets[4].name = 'Lonely'; // nothing else holds this sound: rename
    pedal.presets[54].preset.volume = 99;
    const before = pedal.received.length;
    const { running } = await open({ mode: 'backup', backup, filename: 'invented.json' });
    expect(editor.restoreJob!.rows.slice(0, 8).map((r) => r.action.kind)).toEqual(['none', 'copy', 'copy', 'copy', 'rename', 'rebuild', 'skip', 'none']);
    confirm();
    expect(await running).toBe(true);
    expect(result().rows.slice(0, 8).map((r) => r.outcome)).toEqual(['unchanged', 'identical', 'identical', 'identical', 'identical', 'identical', 'skipped', 'unchanged']);
    expect(writesSent(before)).toEqual([
      '11 4B', '11 4B', '11 4B', // three copies
      '11 43', '11 4C', // P05: selected, then renamed
      '11 43', '11 48', '11 42', '11 4A', // P06: selected, a parameter, the volume, saved
      '11 43', // the preset that was current before
    ]);
    const now = stored();
    for (const i of [0, 1, 2, 3, 4, 5, 7]) expect(identical(now[i], backup.presets[i]), `P${i + 1}`).toBe(true);
    expect(now[6].preset.bpm).not.toBe(77);
    // factory presets are compared, never written
    expect(pedal.presets[54].preset.volume).toBe(99);
    expect(result().rows[6].detail).toMatch(/^Skipped: its section 0004 is 1, 2, not 1, 1/);
    expect(editor.restoreJob!.report!.text).toContain('Restore user presets from the backup file invented.json');
    expect(editor.current).toBe(0);
    expect(editor.dirty).toBe(false);
  });

  test('a rebuild sends chain, switches and effects first, Sync switches before the values they govern, and saves last', async () => {
    const backup = backupOf((p) => {
      const preset = p[8].preset;
      preset.chain = [1, 0, 2, 3, 4, 5, 6, 7, 8, 9];
      preset.enabledMask ^= 0b1000000001; // NR and the AMP's Clone bit
      preset.effects[1] = 516; // Pulse: Depth, Rate (Sync 3), Sync
      preset.values[1] = [45, 6, 0, 1, 0, 0, 0, 0]; // Sync on, the Rate a note value
      preset.effects[7] = 2050; // Dusty Tape
      preset.values[7] = [25, 444, 40, 0, 55, 0, 0, 0];
      preset.values[3][1] = 12;
      preset.volume = 9;
      preset.bpm = 199;
      preset.footswitchMasks = [1 << 7, 1 << 2];
      p[8].name = 'Built';
    });
    const before = pedal.received.length;
    const { running } = await open({ mode: 'backup', backup, filename: 'b.json', indexes: [8] });
    const planned = pedal.received.length;
    confirm();
    expect(await running).toBe(true);
    expect(outcomes()).toEqual(['P09 identical']);
    const sent = pedal.received.slice(planned).filter((r) => r.kind === 'message').map((r) => hexBytes(r.bytes)).filter((m) => m.startsWith('11'));
    expect(sent.map((m) => m.slice(0, 5))).toEqual([
      '11 43', // select P09
      '11 44', // chain
      '11 49', '11 49', // NR, then the AMP's Clone bit
      '11 47', '11 47', // FX1, DLY
      '11 48', // the Sync switch of FX1
      '11 48', '11 48', '11 48', '11 48', // FX1 Rate, AMP Bass, DLY Time, DLY Wobble
      '11 42', '11 42', // volume, tempo
      '11 4D', '11 4D', '11 4D', '11 4D', '11 4D', // footswitches: three removed, then two assigned
      '11 4A', // save
      '11 43', // the preset that was current before
    ]);
    expect(sent[6]).toBe('11 48 01 00 00 00 03 00 00 00 00 00 80 3F'); // FX1 parameter 3 (Sync) = 1
    expect(sent[7].startsWith('11 48 01 00 00 00 01 00 00 00')).toBe(true); // then the Rate it governs
    expect(sent.slice(13, 18).map((m) => m.slice(-2))).toEqual(['00', '00', '00', '01', '01']);
    expect(identical(stored()[8], backup.presets[8])).toBe(true);
    expect(persistentSent(before)).toEqual(['11 4A']);
    // the live sound was read and compared right before the save: 12 43, 12 41, 12 43, then the save's own check
    const all = ops(planned);
    expect(all.slice(all.indexOf('11 4A') - 7, all.indexOf('11 4A'))).toEqual(['12 43', '12 41', '12 43', '12 43', '12 43', '12 41', '12 43']);
    expect(all[all.indexOf('11 4A') + 1]).toBe('12 4F');
  });

  test('left-over values in slots the effect does not use: the same settings, not identical, and the count is given', async () => {
    const backup = backupOf((p) => {
      p[3].preset.volume = 4;
      p[3].preset.values[0][6] = 21; // NR uses slot 0 (and 2)
      p[3].preset.values[8][7] = 5;
    });
    expect(await restore({ mode: 'backup', backup, filename: 'b.json', indexes: [3] })).toBe(true);
    expect(result().rows[0]).toMatchObject({ outcome: 'same-settings', unused: 2 });
    expect(pedal.presets[3].preset.volume).toBe(4);
    expect(pedal.presets[3].preset.values[0][6]).toBe(0); // no write reaches it
    expect(editor.restoreJob!.report!.text).toContain('2 values in slots the effects do not use differ');
  });

  test('a copy still restores such a preset byte for byte when a stored preset already equals it', async () => {
    pedal.presets[53].preset.values[0][6] = 21;
    pedal.presets[3].preset.values[0][6] = 21;
    const backup = backupOf();
    pedal.presets[3].preset.volume = 1;
    expect(await restore({ mode: 'backup', backup, filename: 'b.json', indexes: [3] })).toBe(true);
    expect(outcomes()).toEqual(['P04 identical']);
    expect(pedal.presets[3].preset.values[0][6]).toBe(21);
  });

  test('nothing depends on what a save or an effect select does to unused slots: the result is read and judged', async () => {
    pedal.assumptions.saveKeepsUnusedSlots = false;
    pedal.assumptions.effectSelectKeepsOtherSlots = false;
    pedal.presets[3].preset.values[1][7] = 9; // a left-over the pedal holds, and the backup too
    const backup = backupOf((p) => {
      p[3].preset.effects[1] = p[3].preset.effects[1] === 514 ? 515 : 514;
      p[3].preset.values[1] = [33, 5, 0, 0, 0, 0, 0, 9];
    });
    expect(await restore({ mode: 'backup', backup, filename: 'b.json', indexes: [3] })).toBe(true);
    expect(result().rows[0]).toMatchObject({ outcome: 'same-settings', unused: 1 });
    expect(pedal.presets[3].preset.values[1]).toEqual([33, 5, 0, 0, 0, 0, 0, 0]);
    expect(result().stopped).toBeNull();
  });

  // Seen on a pedal (11 December 2026): P50 was rebuilt under a new name, and the list at the left kept the old one.
  test('a rebuild that changes the name: the list shows the new name, like the pedal', async () => {
    const backup = backupOf((p) => {
      p[3].preset.volume = 60;
      p[3].name = 'RESTORE 1';
    });
    const old = editor.presetName(3);
    expect(await restore({ mode: 'backup', backup, filename: 'b.json', indexes: [3] })).toBe(true);
    expect(outcomes()).toEqual(['P04 identical']);
    expect(pedal.presets[3].name).toBe('RESTORE 1');
    expect(editor.presetName(3)).not.toBe(old);
    expect(editor.presetName(3)).toBe('RESTORE 1');
    expect(editor.names).toEqual(pedal.presets.map((p) => p.name));
  });

  // Seen on a pedal (restore run 2, 11 December 2026, SB-043): the acknowledgement of a save comes before the store,
  // and a stored read 53 ms after it held the old preset. The simulated pedal stores 80 ms after it; the library
  // waits 150 ms and reads once more if needed. The report shows the library's complaint only when it is real.
  test('a save that is stored after its acknowledgement gives no complaint from the library, also when it takes a second read', async () => {
    for (const delay of [80, 200]) {
      pedal.storeDelay.save = delay;
      const backup = backupOf((p) => {
        p[3].preset.volume = delay === 80 ? 60 : 61;
        p[3].name = `LATE ${delay}`;
      });
      const before = pedal.received.length;
      expect(await restore({ mode: 'backup', backup, filename: 'b.json', indexes: [3] })).toBe(true);
      expect(outcomes()).toEqual(['P04 identical']);
      const afterSave = ops(before).slice(ops(before).indexOf('11 4A') + 1);
      // the library's read-back: once when the store has landed after 150 ms, twice when it takes longer
      expect(afterSave.slice(0, delay === 80 ? 2 : 3)).toEqual(delay === 80 ? ['12 4F', '12 40'] : ['12 4F', '12 4F', '12 40']);
      expect(editor.restoreJob!.report!.text).not.toContain('library’s own check');
      expect(editor.restoreJob!.ending.join(' ')).not.toContain('library’s own check');
      expect(pedal.presets[3].name).toBe(`LATE ${delay}`);
      editor.closeRestore();
    }
  });

  test('the names are read from the pedal after the run, also when the library’s own check after a save ends early', async () => {
    // a pedal whose save does not keep what the live sound holds in unused slots: the library's check after the
    // save says so and ends before its read of the names; the run judges the stored preset itself and goes on
    pedal.assumptions.saveKeepsUnusedSlots = false;
    pedal.presets[3].preset.values[1][7] = 9;
    const backup = backupOf((p) => {
      p[3].preset.volume = 60;
      p[3].name = 'RESTORE 1';
    });
    const before = pedal.received.length;
    expect(await restore({ mode: 'backup', backup, filename: 'b.json', indexes: [3] })).toBe(true);
    expect(result().rows[0]).toMatchObject({ outcome: 'same-settings', unused: 1 });
    expect(pedal.presets[3].name).toBe('RESTORE 1');
    expect(editor.presetName(3)).toBe('RESTORE 1');
    expect(editor.names).toEqual(pedal.presets.map((p) => p.name));
    // one read of the names, after the preset that was current before was selected again; nothing else is new
    expect(ops(before).slice(-4)).toEqual(['12 43', '12 41', '12 43', '12 40']);
    expect(writesSent(before)).toEqual(['11 43', '11 42', '11 4A', '11 43']);
    // what the library said is in the report and the log, not lost
    expect(editor.restoreJob!.report!.text).toContain('Saving P04: the library’s own check afterwards said “the stored preset read after the save differs from the live buffer (2 reads)”');
    expect(editor.restoreJob!.ending.join(' ')).toContain('The run read the stored preset itself and judged it.');
  });

  test('a run that stops: the names are still read, and the list shows what the pedal holds', async () => {
    pedal.assumptions.saveKeepsUnusedSlots = false;
    pedal.presets[2].preset.values[1][7] = 9;
    const backup = backupOf((p) => {
      p[2].preset.volume = 60;
      p[2].name = 'First';
      p[3].preset.values[3][0] = 71;
      p[3].name = 'Second';
    });
    const real = pedal._applyParameter.bind(pedal);
    pedal._applyParameter = (module: number, parameter: number, value: number) => (module === 3 ? { syncChanged: false, applied: value, slot: parameter, changed: true } : real(module, parameter, value));
    const before = pedal.received.length;
    expect(await restore({ mode: 'backup', backup, filename: 'b.json', indexes: [2, 3] })).toBe(false);
    expect(outcomes()).toEqual(['P03 same-settings', 'P04 failed']);
    expect(persistentSent(before)).toEqual(['11 4A']);
    expect(editor.presetName(2)).toBe('First');
    expect(editor.presetName(3)).not.toBe('Second'); // not saved, on the pedal neither
    expect(editor.names).toEqual(pedal.presets.map((p) => p.name));
    // after the stop: one read of the names, and no write and no select
    expect(ops(before).at(-1)).toBe('12 40');
    expect(writesSent(before).at(-1)).toBe('11 48');
    expect(pedal.current).toBe(3);
    pedal._applyParameter = real;
  });

  test('a write the pedal acknowledges and does not apply: the live compare fails, nothing is saved, the run stops', async () => {
    const backup = backupOf((p) => {
      p[3].preset.values[3][0] = 71;
      p[4].preset.volume = 1;
    });
    const real = pedal._applyParameter.bind(pedal);
    pedal._applyParameter = (module: number, parameter: number, value: number) => (module === 3 ? { syncChanged: false, applied: value, slot: parameter, changed: true } : real(module, parameter, value));
    const before = pedal.received.length;
    expect(await restore({ mode: 'backup', backup, filename: 'b.json', indexes: [3, 4] })).toBe(false);
    expect(persistentSent(before)).toEqual([]);
    expect(outcomes()).toEqual(['P04 failed', 'P05 not-done']);
    expect(result().stopped).toMatchObject({ label: 'P04', stage: 'comparing the live sound with what is wanted', unsaved: true });
    expect(result().stopped!.message).toMatch(/AMP Gain: \d+ instead of 71\), so nothing was saved/);
    // the pedal is left as it is: P04 selected, nothing reselected
    expect(pedal.current).toBe(3);
    expect(writesSent(before).at(-1)).toBe('11 48');
    expect(editor.current).toBe(3);
    expect(editor.restoreJob!.ending[0]).toBe('The run stopped early; the editor wrote nothing more and selected nothing.');
    // "Discard": the current preset is selected again, which loads what is stored
    pedal._applyParameter = real;
    expect(await editor.discardAfterRestore()).toBe(true);
    expect(writesSent(before).at(-1)).toBe('11 43');
    expect(pedal.dirty).toBe(false);
    expect(editor.dirty).toBe(false);
  });

  test('stopping a run: the preset under way is finished, the others are not done, the current preset is selected again', async () => {
    for (const i of [1, 2, 3]) pedal.presets[i].preset.volume = 1;
    const backup = backupOf((p) => { for (const i of [1, 2, 3]) p[i].preset.volume = 50 + i; });
    const before = pedal.received.length;
    const { running } = await open({ mode: 'backup', backup, filename: 'b.json' });
    confirm();
    await until(() => ops(before).includes('11 43'), 'the first select');
    editor.stopRestore();
    expect(await running).toBe(true);
    expect(result().cancelled).toBe(true);
    expect(outcomes().slice(1, 4)).toEqual(['P02 same-settings', 'P03 not-done', 'P04 not-done'].map((s) => s.replace('same-settings', 'identical')));
    expect(persistentSent(before)).toEqual(['11 4A']);
    expect(pedal.current).toBe(0);
    expect(pedal.presets[2].preset.volume).toBe(1);
  });
});

describe('the factory state as a backup file (tools/factory-backup)', () => {
  test('a file written by the tool is accepted: user presets that differ are copied from the factory presets or rebuilt', async () => {
    const { buildBackups } = await import('../../tools/factory-backup/factory-backup.mjs');
    const { parseBackup } = await import('./backups');
    // the tool writes what every preset read from a pedal carries in its first fields; give the invented pedal the same
    const records = pedal.presets.slice(50).map((p) => ({ name: p.name, ...copy(p.preset) }));
    const file = buildBackups(records, { firmware: 'V9.9.9', source: 'firmware V9.9.9', created: new Date().toISOString() });
    expect(file.app).toBe('factory-backup (firmware V9.9.9)');
    const backup = parseBackup(JSON.stringify(file));
    for (const p of pedal.presets) Object.assign(p.preset, { signature: backup.presets[0].preset.signature.slice() });
    await editor.select(0); // the live sound carries the first fields too
    pedal.presets[2] = { name: 'Mine', preset: { ...copy(pedal.presets[2].preset), volume: 1 } }; // F03 still holds it: copy
    pedal.presets[3].preset.volume = 2;
    pedal.presets[53].preset.volume = 3; // this pedal's F04 is not the file's: rebuild
    const before = pedal.received.length;
    const { running } = await open({ mode: 'backup', backup, filename: 'smartbox-backup-factory-V9.9.9.json' });
    expect(editor.restoreJob!.rows.filter((r) => r.action.kind !== 'none').map((r) => [r.label, r.text])).toEqual([
      ['P03', 'Copy from F03'],
      ['P04', 'Rebuild: select it, set what differs, compare, save'],
    ]);
    confirm();
    expect(await running).toBe(true);
    expect(outcomes().filter((o) => !o.endsWith('unchanged'))).toEqual(['P03 identical', 'P04 identical']);
    expect(persistentSent(before)).toEqual(['11 4B', '11 4A']);
    for (const i of [2, 3]) expect(identical(stored()[i], backup.presets[i])).toBe(true);
    expect(pedal.presets[53].preset.volume).toBe(3); // a factory preset is never written
  });
});

describe('when the connection misbehaves in the middle of a run', () => {
  const rebuildBackup = () => backupOf((p) => {
    p[3].preset.values[3][0] = 71;
    p[3].preset.volume = 4;
    p[4].preset.volume = 5;
  });
  const start = async (arm: () => void, request?: RestoreRequest) => {
    const backup = rebuildBackup();
    const { running } = await open(request ?? { mode: 'backup', backup, filename: 'b.json', indexes: [3, 4] });
    const before = pedal.received.length;
    arm();
    confirm();
    return { backup, before, done: await running };
  };

  test.each([
    ['the select', 0x1143, 1], ['a parameter write', 0x1148, 1], ['the volume write', 0x1142, 1], ['the save', 0x114a, 1], ['the second save', 0x114a, 2],
  ])('a held acknowledgement at %s: the editor waits for it and the run goes through', async (_what, opcode, nth) => {
    const { backup, before, done } = await start(() => pedal.faults.when(opcode, 'holdAck', nth));
    expect(done).toBe(true);
    expect(pedal.faultLog).toEqual(['held acknowledgement']);
    expect(outcomes()).toEqual(['P04 identical', 'P05 identical']);
    expect(persistentSent(before)).toEqual(['11 4A', '11 4A']); // no write was repeated
    for (const i of [3, 4]) expect(identical(stored()[i], backup.presets[i])).toBe(true);
    expect(editor.restoreJob!.ending.some((line) => /1 × an acknowledgement was late/.test(line))).toBe(true);
  });

  test('a held acknowledgement at a copy', async () => {
    pedal.presets[6].preset.volume = 1;
    const { before, done } = await start(() => pedal.faults.when(0x114b, 'holdAck'), { mode: 'factory', indexes: [6] });
    expect(done).toBe(true);
    expect(persistentSent(before)).toEqual(['11 4B']);
    expect(outcomes()).toEqual(['P07 identical']);
  });

  test.each([
    ['the live sound before the save', 0x1241, 3], ['the stored preset after the save', 0x124f, 1], ['the live sound after the select', 0x1241, 1],
  ])('a lost start of %s: asked once more, the run goes through', async (_what, opcode, nth) => {
    const { backup, done } = await start(() => pedal.faults.when(opcode, 'dropStart', nth));
    expect(done).toBe(true);
    expect(pedal.faultLog).toEqual(['lost start']);
    expect(outcomes()).toEqual(['P04 identical', 'P05 identical']);
    expect(identical(stored()[3], backup.presets[3])).toBe(true);
    expect(editor.restoreJob!.ending.some((line) => /1 × an answer was incomplete or missing/.test(line))).toBe(true);
  });

  test('a late answer in the run is the editor’s own: noted, and the run goes through', async () => {
    const { done } = await start(() => pedal.faults.when(0x1243, 'delay', 2, FAST.read + FAST.retryDelay + 30));
    expect(done).toBe(true);
    expect(outcomes()).toEqual(['P04 identical', 'P05 identical']);
    expect(editor.foreign).toBe(false);
    expect(editor.restoreJob!.ending.some((line) => /1 × a late answer arrived/.test(line))).toBe(true);
  });

  test.each([
    ['the select', 0x1143, 'silent', 'selecting P04', false],
    ['a live write', 0x1148, 'silent', 'setting parameters, volume, tempo and footswitches', false],
    ['the read before the save', 0x1241, 'silent', 'selecting P04', false],
    ['the save, which is not carried out', 0x114a, 'silent', 'saving P04', false],
    ['the save, which is carried out and not answered', 0x114a, 'silentAfter', 'saving P04', true],
    ['the read after the save', 0x124f, 'silent', 'saving P04', true],
  ] as const)('silence at %s: the run stops, nothing more is sent, and the report says what is known', async (_what, opcode, fault, stage, saved) => {
    const { backup, before, done } = await start(() => pedal.faults.when(opcode, fault));
    expect(done).toBe(false);
    expect(editor.status).toBe('stopped');
    expect(outcomes()).toEqual(['P04 failed', 'P05 not-done']);
    const stopped = result().stopped!;
    expect(stopped).toMatchObject({ label: 'P04', stage });
    expect(identical(stored()[3], backup.presets[3])).toBe(saved);
    if (stage === 'saving P04') {
      expect(stopped.state).toMatch(/^Whether stored P04 was changed is not known: the pedal did not answer after “saving P04”\. It holds either what it held before or what the message wrote/);
    } else {
      expect(stopped.state).toMatch(/^Stored P04 was not changed: no message that overwrites it had been sent\./);
      expect(persistentSent(before)).toEqual([]);
    }
    expect(stopped.unsaved).toBe(true);
    expect(persistentSent(before).length).toBeLessThanOrEqual(1);
    expect(pedal.presets[4].preset.volume).not.toBe(5); // the next preset was not touched
    // nothing is sent into the silence
    const count = pedal.received.length;
    await tick(120);
    expect(pedal.received.length).toBe(count);
    expect(editor.restoreJob!.ending[0]).toBe('The run stopped early; the editor wrote nothing more and selected nothing.');
    expect(editor.restoreJob!.report!.text).toContain('THE RUN STOPPED at P04');
  });

  test.each([['not carried out', 'silent', false], ['carried out and not answered', 'silentAfter', true]] as const)('silence at a copy that is %s', async (_what, fault, copied) => {
    pedal.presets[6].preset.volume = 1;
    pedal.presets[7].preset.volume = 1;
    const { before, done } = await start(() => pedal.faults.when(0x114b, fault), { mode: 'factory', indexes: [6, 7] });
    expect(done).toBe(false);
    expect(outcomes()).toEqual(['P07 failed', 'P08 not-done']);
    expect(result().stopped).toMatchObject({ stage: 'copying F07 onto P07', unsaved: false });
    expect(result().stopped!.state).toMatch(/^Whether stored P07 was changed is not known/);
    expect(persistentSent(before)).toEqual(['11 4B']);
    expect(pedal.presets[6].preset.volume === pedal.presets[56].preset.volume).toBe(copied);
    expect(pedal.presets[7].preset.volume).toBe(1);
  });

  test('the pedal is unplugged in the middle of a run: the result stays on the screen', async () => {
    pedal.presets[6].preset.volume = 1;
    const backup = rebuildBackup();
    const { running } = await open({ mode: 'backup', backup, filename: 'b.json', indexes: [3, 4] });
    const before = pedal.received.length;
    pedal.faults.when(0x1148, 'holdAck'); // the editor waits for this acknowledgement while the cable is pulled
    confirm();
    await until(() => ops(before).includes('11 48'), 'a live write');
    const old = pedal;
    await editor.disconnect();
    expect(await running).toBe(false);
    expect(editor.restoreJob).toMatchObject({ phase: 'done' });
    expect(result().stopped).not.toBeNull();
    expect(persistentSent(before)).toEqual([]);
    const count = old.received.length;
    await tick(100);
    expect(old.received.length).toBe(count);
    editor.closeRestore();
    expect(await editor.connect('simulated')).toBe(true);
    pedal = editor.simulatedPedal!;
  });
});
