// The editor's state against the simulated pedal: what connecting sends, how it follows the pedal's reports, and
// that nothing that overwrites stored data leaves without the dialog's yes.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { hexBytes } from './protocol/index.js';
import type { SimulatedPedal } from './protocol/sim/pedal.js';
import { DEMO_CATALOG } from './catalog';
import { demoName } from './demo';
import { Editor, type Question } from './store.svelte';

const FAST = { read: 80, ack: 80, retryDelay: 10, lateAck: 10, controlChange: 1, follow: 5 };
/** Opcodes that overwrite stored data: settings (11 11, 11 16, 11 17), save (11 4A), copy (11 4B), rename (11 4C). */
const PERSISTENT = new Set(['11 11', '11 16', '11 17', '11 4A', '11 4B', '11 4C']);

let editor: Editor;
let pedal: SimulatedPedal;

const messages = () => pedal.received.filter((r) => r.kind === 'message').map((r) => hexBytes(r.bytes.slice(0, 2)));
const persistentSent = () => messages().filter((op) => PERSISTENT.has(op));
const controlChanges = () => pedal.received.filter((r) => r.kind === 'control-change').map((r) => r.bytes.slice(1).join(' '));
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(condition: () => unknown, what: string) {
  for (let i = 0; i < 400; i++) {
    if (condition()) return;
    await tick(5);
  }
  throw new Error(`timed out waiting for ${what}`);
}
/** Waits for the editor's question and returns it. */
async function question<K extends Question['kind']>(kind: K) {
  await until(() => editor.question, `the ${kind} question`);
  expect(editor.question!.kind).toBe(kind);
  return editor.question as Extract<Question, { kind: K }>;
}
const param = (module: number, name: string) => {
  const effect = editor.index!.effect(module, editor.live!.effects[module])!;
  return effect.params.find((p) => p.name === name)!;
};

beforeEach(async () => {
  editor = new Editor();
  editor.timeouts = FAST;
  editor.shipped = async () => null; // these tests use the invented catalogue; store.connect.test.ts has the shipped one
  expect(await editor.connect('simulated')).toBe(true);
  pedal = editor.simulatedPedal!;
});

afterEach(async () => {
  // what a host must never send, and what the simulated pedal did not understand
  expect(pedal.dangerous).toEqual([]);
  expect(pedal.rejected).toEqual([]);
  expect(pedal.ruleBreaks).toEqual([]);
  await editor.disconnect();
});

describe('connecting', () => {
  test('sends the four reads and nothing else', () => {
    // 12 43, 12 41, 12 43: the live buffer between two reads of the current preset; then settings and names
    expect(messages()).toEqual(['12 43', '12 41', '12 43', '12 10', '12 40']);
    expect(pedal.received.every((r) => r.kind === 'message')).toBe(true);
    expect(editor.status).toBe('ready');
    expect(editor.current).toBe(0);
    expect(editor.names).toHaveLength(100);
    expect(editor.names[0]).toBe(demoName(0));
    expect(editor.settings?.firmwareText).toMatch(/^V\d/);
    expect(editor.dirty).toBeNull(); // the pedal has not said either way
    expect(editor.catalogOrigin).toBe('demo');
    expect(editor.catalog).toBe(DEMO_CATALOG);
  });

  test('disconnecting clears what was shown', async () => {
    await editor.disconnect();
    expect(editor.status).toBe('idle');
    expect(editor.live).toBeNull();
    expect(editor.names).toEqual([]);
  });
});

describe('following the pedal', () => {
  test('a preset change on the pedal', async () => {
    pedal.hand.selectPreset(57);
    await until(() => editor.current === 57 && editor.live?.bpm === pedal.live.bpm, 'the new preset');
    expect(editor.dirty).toBe(false);
  });

  test('a parameter, a module, an effect, the chain, volume, tempo and the change mark', async () => {
    pedal.hand.setParameter(3, 0, 77);
    await until(() => editor.live?.values[3][0] === 77, 'the parameter');
    expect(editor.dirty).toBe(true);
    pedal.hand.setModule(0, !editor.moduleOn(0));
    const want = pedal.live.enabledMask;
    await until(() => editor.live?.enabledMask === want, 'the module');
    const other = DEMO_CATALOG.modules[8].effects[1];
    pedal.hand.selectEffect(8, other.id);
    await until(() => editor.live?.effects[8] === other.id && editor.live.values[8][2] === other.params[1].default, 'the effect with its defaults');
    pedal.hand.setChain([1, 0, 2, 3, 4, 5, 6, 7, 8, 9]);
    await until(() => editor.live?.chain[0] === 1, 'the chain');
    pedal.hand.setPresetVolume(33);
    pedal.hand.setTempo(141);
    await until(() => editor.live?.volume === 33 && editor.live.bpm === 141, 'volume and tempo');
  });

  test('a footswitch press reports all modules at once', async () => {
    const before = editor.live!.enabledMask;
    pedal.hand.pressFootswitch(1);
    await until(() => editor.live?.enabledMask !== before, 'the module mask');
    expect(editor.live!.enabledMask).toBe(pedal.live.enabledMask);
  });
});

describe('footswitch assignment (SB-027)', () => {
  const masks = () => editor.live!.footswitchMasks.slice();

  test('the panel\'s state is the live sound\'s: left and right, one bit per module', () => {
    expect(masks()).toEqual(pedal.live.footswitchMasks);
    for (const footswitch of [0, 1]) {
      for (let module = 0; module < 9; module++) {
        expect(editor.footswitchHas(footswitch, module), `${footswitch}/${module}`).toBe(((pedal.live.footswitchMasks[footswitch] >>> module) & 1) === 1);
      }
    }
  });

  test('round trip: assign a module, see it on the pedal and read back, remove it again; live writes only', async () => {
    const before = masks();
    const module = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((m) => !editor.footswitchHas(0, m) && !editor.footswitchHas(1, m))!;
    const sent = messages().length;
    await editor.assignFootswitch(0, module, true);
    expect(messages().slice(sent)).toEqual(['11 4D', '12 43', '12 41', '12 43']); // the write, then the live sound read back
    expect(pedal.received.filter((r) => r.kind === 'message').at(sent)!.bytes).toEqual([0x11, 0x4d, 0, module, 1]);
    expect(pedal.live.footswitchMasks[0]).toBe((before[0] | (1 << module)) >>> 0);
    expect(editor.footswitchHas(0, module)).toBe(true);
    expect(masks()).toEqual(pedal.live.footswitchMasks);
    expect(editor.dirty).toBe(true); // part of the preset's unsaved changes
    expect((await editor.unsavedChanges())!.map((r) => `${r.section}: ${r.setting}`)).toEqual(['Footswitch: Left switches']);

    await editor.assignFootswitch(0, module, false);
    expect(pedal.received.filter((r) => r.kind === 'message').findLast((r) => r.bytes[1] === 0x4d)!.bytes).toEqual([0x11, 0x4d, 0, module, 0]);
    expect(masks()).toEqual(before);
    expect(pedal.live.footswitchMasks).toEqual(before);
    expect(await editor.unsavedChanges()).toEqual([]);
    expect(persistentSent()).toEqual([]);
    // nothing was stored: the preset on the pedal still holds what it held
    expect(pedal.presets[editor.current!].preset.footswitchMasks).toEqual(before);
  });

  test('the right footswitch is the second set, and a save stores the assignment', async () => {
    const module = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((m) => !editor.footswitchHas(0, m) && !editor.footswitchHas(1, m))!;
    await editor.assignFootswitch(1, module, true);
    expect(pedal.received.filter((r) => r.kind === 'message').findLast((r) => r.bytes[1] === 0x4d)!.bytes).toEqual([0x11, 0x4d, 1, module, 1]);
    expect(editor.footswitchHas(1, module)).toBe(true);
    expect(editor.footswitchHas(0, module)).toBe(false);
    const saving = editor.save();
    const ask = await question('save');
    expect(ask.rows.map((r) => r.setting)).toEqual(['Right switches']);
    ask.answer({ name: ask.name });
    expect(await saving).toBe(true);
    expect(pedal.presets[editor.current!].preset.footswitchMasks).toEqual(masks());
  });

  test('nothing is sent for what is already so, for a module on the other footswitch, or for what is not a module', async () => {
    const left = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((m) => editor.footswitchHas(0, m))!;
    const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((m) => !editor.footswitchHas(0, m) && !editor.footswitchHas(1, m))!;
    const sent = pedal.received.length;
    await editor.assignFootswitch(0, left, true); // already there
    await editor.assignFootswitch(0, free, false); // already not there
    expect(editor.canAssignFootswitch(1, left, true)).toBe(false);
    await editor.assignFootswitch(1, left, true); // on the left one: both at once was never tried on a pedal
    await editor.assignFootswitch(2, free, true);
    await editor.assignFootswitch(0, 9, true); // the Clone side of the AMP is not a module of its own
    await editor.assignFootswitch(0, 1.5, true);
    expect(pedal.received.length).toBe(sent);
    expect(editor.notice).toBe('');
    // removing is always offered, also where the pedal holds a module on both
    pedal.live.footswitchMasks[1] = (pedal.live.footswitchMasks[1] | (1 << left)) >>> 0;
    await editor.run_for_test('Reading the live sound', (client) => client.readLive());
    expect(editor.footswitchHas(0, left) && editor.footswitchHas(1, left)).toBe(true);
    expect(editor.canAssignFootswitch(1, left, false)).toBe(true);
    await editor.assignFootswitch(1, left, false);
    expect(editor.footswitchHas(1, left)).toBe(false);
  });

  test('an assignment made on the pedal is reported (12 4D) and followed, with nothing sent', async () => {
    const module = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((m) => !editor.footswitchHas(0, m) && !editor.footswitchHas(1, m))!;
    const sent = messages().length;
    pedal.hand.assignFootswitch(1, module, true);
    await until(() => editor.footswitchHas(1, module), 'the assignment');
    expect(editor.dirty).toBe(true); // the pedal said 12 45 01 with it
    expect(editor.log.some((e) => /report: right footswitch: .* assigned/.test(e.text))).toBe(true);
    pedal.hand.assignFootswitch(1, module, false);
    await until(() => !editor.footswitchHas(1, module), 'the removal');
    expect(messages().length).toBe(sent);
  });

  test('not offered while the pedal is not answering', async () => {
    const module = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((m) => !editor.footswitchHas(0, m) && !editor.footswitchHas(1, m))!;
    pedal.faults.goSilent();
    await editor.assignFootswitch(0, module, true);
    expect(editor.status).toBe('stopped');
    const sent = pedal.received.length;
    await editor.assignFootswitch(1, module, true);
    expect(pedal.received.length).toBe(sent);
  });
});

describe('the global settings are read when their panel opens (SB-026)', () => {
  test('a setting changed on the pedal by hand is not reported; the read shows it, and writes nothing', async () => {
    const readAt = editor.settingsReadAt!;
    expect(readAt).toBeGreaterThan(0);
    const volume = editor.settings!.values.masterVolume as number;
    pedal.hand.setSetting(0x0202, volume + 5);
    await tick(30);
    expect(editor.settings!.values.masterVolume).toBe(volume); // no report: the editor cannot know
    const sent = messages().length;
    await tick(5);
    await editor.refreshSettings(); // what the settings panel does when it opens
    expect(messages().slice(sent)).toEqual(['12 10']); // one read
    expect(editor.settings!.values.masterVolume).toBe(volume + 5);
    expect(editor.settingsReadAt!).toBeGreaterThan(readAt);
    expect(persistentSent()).toEqual([]);
    expect(pedal.received.every((r) => r.kind === 'message' && r.bytes[0] === 0x12)).toBe(true); // reads only, since connecting
  });

  test('the time of the read is that of the last answer: other traffic does not move it, a disconnect clears it', async () => {
    const readAt = editor.settingsReadAt;
    await tick(5);
    await editor.setModule(0, !editor.moduleOn(0));
    pedal.hand.setPresetVolume(41);
    await until(() => editor.live?.volume === 41, 'the report');
    expect(editor.settingsReadAt).toBe(readAt);
    await editor.disconnect();
    expect(editor.settingsReadAt).toBeNull();
    expect(await editor.connect('simulated')).toBe(true);
    pedal = editor.simulatedPedal!;
  });
});

describe('live edits', () => {
  test('select, module, effect, parameter, sync, chain, volume, tempo', async () => {
    await editor.select(12);
    expect(editor.current).toBe(12);
    expect(pedal.current).toBe(12);

    const on = editor.moduleOn(1);
    await editor.setModule(1, !on);
    expect(editor.moduleOn(1)).toBe(!on);

    const delay = DEMO_CATALOG.modules[7].effects[0];
    await editor.setEffect(7, delay.id);
    expect(pedal.live.effects[7]).toBe(delay.id);

    await editor.setParameter(7, param(7, 'Mix'), 64, true);
    expect(pedal.live.values[7][0]).toBe(64);
    expect(editor.live!.values[7][0]).toBe(64);

    const time = param(7, 'Time');
    await editor.setSync(7, time, true);
    expect(editor.live!.values[7][time.sync!]).toBe(1);
    expect(editor.live!.values[7][time.id]).toBe(4); // the pedal puts the note value 1/4 there
    await editor.setParameter(7, time, 7, true);
    expect(pedal.live.values[7][time.id]).toBe(7);
    await editor.setSync(7, time, false);
    expect(editor.live!.values[7][time.id]).toBe(time.default);

    await editor.moveModule(0, 1);
    expect(pedal.live.chain.slice(0, 2)).toEqual([1, 0]);
    await editor.moveModule(3, 1); // the amp block moves as one
    expect(pedal.live.chain).toEqual([1, 0, 6, 2, 3, 4, 5, 7, 8, 9]);

    await editor.setVolume(42, true);
    await editor.setTempo(133, true);
    expect([pedal.live.volume, pedal.live.bpm]).toEqual([42, 133]);
    expect(editor.dirty).toBe(true);
    expect(editor.notice).toBe('');
    expect(persistentSent()).toEqual([]);
  });

  test('a dragged slider skips values in between and ends with the last one', async () => {
    const gain = param(3, 'Gain');
    const before = messages().filter((op) => op === '11 48').length;
    const writes = [];
    for (let v = 10; v <= 60; v++) writes.push(editor.setParameter(3, gain, v, v === 60));
    expect(editor.paramValue(3, gain.id)).toBe(60); // the slider shows what was asked for at once
    await Promise.all(writes);
    expect(pedal.live.values[3][gain.id]).toBe(60);
    expect(messages().filter((op) => op === '11 48').length - before).toBeLessThan(10);
  });

  test('a value outside the range is refused by the library and nothing is sent', async () => {
    const gain = param(3, 'Gain');
    const before = pedal.received.length;
    await editor.run_for_test('Out of range', (client) => client.setParameter(3, gain.id, 500));
    expect(editor.notice).toMatch(/outside 0 to 100/);
    expect(pedal.received.length).toBe(before);
  });

  test('a parameter the current effect does not have is never sent: not by the editor, not by the library', async () => {
    await editor.setEffect(7, DEMO_CATALOG.modules[7].effects[1].id); // parameters 0 to 4
    const wobble = param(7, 'Wobble'); // number 4
    await editor.setEffect(7, DEMO_CATALOG.modules[7].effects[0].id); // parameters 0 to 3: no number 4
    const mix = pedal.live.values[7][0];
    const before = pedal.received.length;
    // a control that is out of date: the editor drops it without a message
    await editor.setParameter(7, wobble, 55, true);
    expect(pedal.received.length).toBe(before);
    expect(editor.notice).toBe('');
    // the library refuses it too, also with the opt-in it once had; only reads may have gone out
    await editor.run_for_test('No such parameter', (client) => client.setParameter(7, wobble.id, 55, { untestedOnHardware: true } as never));
    expect(editor.notice).toMatch(/has no parameter 4/);
    expect(pedal.received.slice(before).every((r) => r.bytes[0] === 0x12)).toBe(true);
    expect(pedal.live.values[7][0]).toBe(mix); // the pedal would have put the value into parameter 0
  });

  test('a note value outside 0 to 10 is brought into the range before it is sent', async () => {
    const time = param(7, 'Time');
    await editor.setSync(7, time, true);
    await editor.setParameter(7, time, 99, true);
    expect(pedal.live.values[7][time.id]).toBe(10);
    await editor.setParameter(7, time, -3, true);
    expect(pedal.live.values[7][time.id]).toBe(0);
    await editor.setParameter(7, time, Number.NaN, true);
    expect(pedal.live.values[7][time.id]).toBe(0);
    expect(editor.notice).toBe('');
  });

  test('switching Sync to the state it already has writes nothing and keeps the value', async () => {
    const time = param(7, 'Time');
    await editor.setSync(7, time, true);
    await editor.setParameter(7, time, 7, true);
    const before = messages().filter((op) => op === '11 48').length;
    await editor.setSync(7, time, true);
    expect(messages().filter((op) => op === '11 48').length).toBe(before);
    expect(editor.live!.values[7][time.id]).toBe(7);
    expect(editor.notice).toBe('');
  });

  test('a save is read back after 150 ms and once more if needed, a copy after 50 ms, without a settle second', async () => {
    // the pedal acknowledges a save before it stores it (SB-043): a read 53 ms after it held the old preset
    const { DEFAULT_TIMEOUTS } = await import('./protocol/client.js');
    expect([DEFAULT_TIMEOUTS.storeSettle, DEFAULT_TIMEOUTS.storeRetry, DEFAULT_TIMEOUTS.copySettle]).toEqual([150, 150, 50]);
    expect(DEFAULT_TIMEOUTS.ack).toBeGreaterThanOrEqual(1000); // the acknowledgement of a save takes about 110 ms
  });

  test('tuner, looper and drums are kept as sent', async () => {
    expect(editor.unreported.tunerOpen).toBeNull();
    await editor.setTuner(true);
    await editor.setLooperScreen(true);
    await editor.setDrumEditor(true);
    await editor.setDrumPlaying(true);
    await editor.setDrumRhythm(7);
    await editor.setDrumVolume(36);
    expect(editor.unreported).toEqual({
      tunerOpen: true, looperOpen: true, drums: { editorOpen: true, playing: true, rhythm: 7, volume: 36 },
      looper: { lastSent: null, recordVolume: null, playVolume: null, placement: null },
    });
    expect([pedal.tunerOpen, pedal.looperOpen, pedal.drums]).toEqual([true, true, { editorOpen: true, playing: true, rhythm: 7, volume: 36 }]);
  });

  test('drum rhythm and volume are sent without opening the drum editor, and do not start the drums', async () => {
    await editor.setDrumRhythm(7);
    await editor.setDrumVolume(40);
    expect(controlChanges()).toEqual(['94 7', '95 40']);
    expect(pedal.drums).toEqual({ editorOpen: false, playing: false, rhythm: 7, volume: 40 });
    expect(editor.unreported.drums).toEqual({ editorOpen: null, playing: null, rhythm: 7, volume: 40 });
  });

  test('the looper: record, play, stop, volumes and placement are sent as control changes and kept as last sent', async () => {
    expect(editor.unreported.looper).toEqual({ lastSent: null, recordVolume: null, playVolume: null, placement: null });
    expect([editor.looperRecordVolume, editor.looperPlayVolume]).toEqual([null, null]);
    await editor.setLooperRecordVolume(80);
    await editor.setLooperPlayVolume(90);
    const placing = editor.setLooperPlacement('pre');
    (await question('placement')).answer({ remember: false });
    expect(await placing).toBe(true);
    expect(editor.looperEmptied).toBe(true);
    await editor.looperRecord();
    expect(editor.looperEmptied).toBe(false);
    expect([editor.unreported.looper.lastSent, pedal.looper.state]).toEqual(['record', 'recording']);
    await editor.looperPlay();
    expect([editor.unreported.looper.lastSent, pedal.looper.state]).toEqual(['play', 'playing']);
    await editor.looperStop();
    expect([editor.unreported.looper.lastSent, pedal.looper.state]).toEqual(['stop', 'stopped']);
    expect(controlChanges()).toEqual(['65 80', '66 90', '67 127', '60 127', '62 127', '62 0']);
    expect(editor.unreported.looper).toEqual({ lastSent: 'stop', recordVolume: 80, playVolume: 90, placement: 'pre' });
    expect(pedal.looper).toEqual({ state: 'stopped', recordVolume: 80, playVolume: 90, placement: 'pre' });
    // what happens on the pedal stays unseen: the editor keeps what it sent and claims nothing else
    pedal.hand.setLooperState({ state: 'playing', playVolume: 5 });
    await tick(30);
    expect(editor.unreported.looper).toEqual({ lastSent: 'stop', recordVolume: 80, playVolume: 90, placement: 'pre' });
    expect(editor.dirty).toBeNull(); // the looper is not part of a preset
    expect(messages()).toEqual(['12 43', '12 41', '12 43', '12 10', '12 40']);
  });

  test('two taps make the pedal report a tempo', async () => {
    await editor.tap();
    await tick(500);
    await editor.tap();
    await until(() => editor.live && editor.live.bpm >= 100 && editor.live.bpm <= 125, 'the tapped tempo');
  });
});

describe('unsaved changes', () => {
  test('switching away asks first; cancel keeps the preset', async () => {
    await editor.setVolume(11, true);
    const selecting = editor.select(5);
    (await question('discard')).answer(null);
    await selecting;
    expect(editor.current).toBe(0);
    expect(messages()).not.toContain('11 43');
    const again = editor.select(5);
    (await question('discard')).answer(true);
    await again;
    expect(editor.current).toBe(5);
    expect(editor.dirty).toBe(false);
  });

  test('known only when known: not at connect, yes after a change made here, no after select and save (SB-020)', async () => {
    expect(editor.dirty).toBeNull();
    // a preset that already carries the pedal's edit mark: the pedal says nothing more when it is changed again
    pedal.dirty = true;
    pedal.live.volume = 33;
    await editor.setVolume(34, true);
    expect(messages()).toContain('11 42');
    expect(editor.dirty).toBe(true);
    const selecting = editor.select(0);
    (await question('discard')).answer(true);
    await selecting;
    expect(editor.dirty).toBe(false);
    // on a clean preset the pedal says so itself (12 45 01), and a save clears it (12 45 00)
    await editor.setModule(8, !editor.moduleOn(8));
    expect(editor.dirty).toBe(true);
    const saving = editor.save();
    (await question('save')).answer({ name: 'Kept' });
    expect(await saving).toBe(true);
    expect(editor.dirty).toBe(false);
  });

  test('not known at connect: comparing with the stored preset settles it, either way', async () => {
    expect(editor.dirty).toBeNull();
    expect(await editor.unsavedChanges()).toEqual([]);
    expect(editor.dirty).toBe(false);
    await editor.disconnect();
    expect(await editor.connect('simulated')).toBe(true);
    pedal = editor.simulatedPedal!;
    // changed by hand before the editor connected: the pedal does not say so at connect
    pedal.dirty = true;
    pedal.live.volume = 12;
    expect(editor.dirty).toBeNull();
    const rows = await editor.unsavedChanges();
    expect(rows?.map((r) => r.setting)).toEqual(['Volume']);
    expect(editor.dirty).toBe(true);
    // the pedal's own word ends what the editor worked out
    pedal.hand.selectPreset(4);
    await until(() => editor.current === 4, 'the preset change');
    expect(editor.dirty).toBe(false);
  });

  test('choosing the effect a module already has sends nothing and marks nothing', async () => {
    await editor.setEffect(3, editor.live!.effects[3]);
    expect(messages()).not.toContain('11 47');
    expect(editor.dirty).toBeNull();
  });

  test('the differences between the stored preset and the sound now', async () => {
    await editor.setVolume(11, true);
    await editor.setModule(8, !editor.moduleOn(8));
    const rows = await editor.unsavedChanges();
    expect(rows?.map((r) => `${r.section} ${r.setting}`)).toEqual(['Preset Volume', 'RVB Switch']);
  });
});

describe('writes that overwrite stored data wait for the dialog', () => {
  test('save: nothing is sent on cancel, the preset is stored on yes', async () => {
    await editor.setVolume(11, true);
    const cancelled = editor.save();
    const q = await question('save');
    expect(q.rows.map((r) => r.setting)).toEqual(['Volume']);
    expect(persistentSent()).toEqual([]); // the dialog is open: only reads so far
    q.answer(null);
    expect(await cancelled).toBe(false);
    expect(persistentSent()).toEqual([]);
    expect(pedal.presets[0].preset.volume).not.toBe(11);

    const saving = editor.save();
    (await question('save')).answer({ name: 'My sound' });
    expect(await saving).toBe(true);
    expect(persistentSent()).toEqual(['11 4A']);
    expect(pedal.presets[0].name).toBe('My sound');
    expect(pedal.presets[0].preset.volume).toBe(11);
    expect(editor.names[0]).toBe('My sound');
    expect(editor.dirty).toBe(false);
  });

  test('save: a name the pedal cannot hold is not sent', async () => {
    const saving = editor.save();
    (await question('save')).answer({ name: 'far too long a name' });
    expect(await saving).toBe(false);
    expect(persistentSent()).toEqual([]);
  });

  test('rename: nothing is sent on cancel, the name is stored on yes', async () => {
    const cancelled = editor.rename();
    (await question('rename')).answer(null);
    expect(await cancelled).toBe(false);
    expect(persistentSent()).toEqual([]);

    const renaming = editor.rename();
    (await question('rename')).answer({ name: 'Renamed' });
    expect(await renaming).toBe(true);
    expect(persistentSent()).toEqual(['11 4C']);
    expect(pedal.presets[0].name).toBe('Renamed');
    expect(editor.names[0]).toBe('Renamed');
  });

  test('copy: nothing is sent on cancel; on yes the stored preset is copied, the names are read again, and the live sound stays', async () => {
    await editor.select(83);
    const live = JSON.stringify(editor.live);
    const cancelled = editor.copy(50);
    const q = await question('copy');
    expect([q.source, q.label, q.name, q.unsaved, q.current]).toEqual([50, 'F01', demoName(50), false, 83]);
    q.answer(null);
    expect(await cancelled).toBe(false);
    expect(persistentSent()).toEqual([]);

    const before = messages().length;
    const copying = editor.copy(50);
    (await question('copy')).answer({ destination: 49 });
    expect(await copying).toBe(true);
    // the copy, then reads only: both stored presets, the names (the pedal sends no report for them), the current preset
    expect(messages().slice(before)).toEqual(['11 4B', '12 4F', '12 4F', '12 40', '12 43']);
    expect(pedal.presets[49]).toEqual(pedal.presets[50]);
    expect(editor.names[49]).toBe(demoName(50));
    expect([editor.current, pedal.current, JSON.stringify(editor.live), editor.dirty, editor.notice]).toEqual([83, 83, live, false, '']);
    expect(editor.log.at(-1)!.text).toBe('Copied F01 onto P50; the preset names were read again.');
  });

  test('copy: only onto a user preset, never onto itself, and only while connected', async () => {
    for (const destination of [50, 99, -1, 7, 1.5, Number.NaN]) {
      const copying = editor.copy(7);
      (await question('copy')).answer({ destination });
      expect(await copying, String(destination)).toBe(false);
    }
    expect(await editor.copy(100)).toBe(false);
    expect(await editor.copy(-1)).toBe(false);
    expect(editor.question).toBeNull();
    expect(persistentSent()).toEqual([]);
  });

  test('copy onto the current preset: the editor says the live sound is unchanged and selects nothing by itself', async () => {
    await editor.setVolume(11, true);
    const before = messages().length;
    const copying = editor.copy(60);
    const q = await question('copy');
    expect(q.current).toBe(0);
    q.answer({ destination: 0 });
    expect(await copying).toBe(true);
    expect(messages().slice(before)).toEqual(['11 4B', '12 4F', '12 4F', '12 40', '12 43', '12 43', '12 41', '12 43']);
    expect(messages().slice(before)).not.toContain('11 43');
    expect(editor.notice).toBe('F11 was copied onto P01. P01 is the current preset, and the pedal still plays the sound it had: a copy changes what is stored, not the live sound. Select P01 again to hear the copy; that discards the sound playing now.');
    expect([editor.current, editor.live!.volume, pedal.live.volume, editor.dirty]).toEqual([0, 11, 11, true]);
    expect(editor.names[0]).toBe(demoName(60));
    // selecting it again is the user's step, asked about like any switch away from unsaved changes
    const selecting = editor.select(0);
    (await question('discard')).answer(true);
    await selecting;
    expect(editor.live!.volume).toBe(pedal.presets[60].preset.volume);
    expect(editor.dirty).toBe(false);
  });

  test('copy with unsaved changes on the source: the dialog is told that they are not part of the copy', async () => {
    await editor.setVolume(11, true);
    const copying = editor.copy(0);
    const q = await question('copy');
    expect(q.unsaved).toBe(true);
    q.answer({ destination: 1 });
    expect(await copying).toBe(true);
    expect(pedal.presets[1].preset.volume).not.toBe(11);
    expect(editor.dirty).toBe(true);
  });

  test('deleting the loop: nothing is sent on cancel, the control change on yes', async () => {
    await editor.looperRecord();
    await editor.looperPlay();
    await editor.looperStop();
    const cancelled = editor.deleteLoop();
    (await question('deleteLoop')).answer(null);
    expect(await cancelled).toBe(false);
    expect(controlChanges()).toEqual(['60 127', '62 127', '62 0']);
    expect([pedal.looper.state, editor.unreported.looper.lastSent]).toEqual(['stopped', 'stop']);

    const deleting = editor.deleteLoop();
    (await question('deleteLoop')).answer(true);
    expect(await deleting).toBe(true);
    expect(controlChanges()).toEqual(['60 127', '62 127', '62 0', '64 127']);
    expect([pedal.looper.state, editor.unreported.looper.lastSent]).toEqual(['empty', 'delete']);
    expect(persistentSent()).toEqual([]);
  });

  // Seen on a pedal (11 December 2026): a stopped loop was gone after Post was changed to Pre (SB-038).
  test('changing Pre/Post empties the looper: nothing is sent on cancel, the control change on yes, and "do not ask again" holds', async () => {
    await editor.looperRecord();
    await editor.looperPlay();
    await editor.looperStop();
    const cancelled = editor.setLooperPlacement('pre');
    expect((await question('placement')).placement).toBe('pre');
    (await question('placement')).answer(null);
    expect(await cancelled).toBe(false);
    expect(controlChanges()).toEqual(['60 127', '62 127', '62 0']);
    expect([pedal.looper.state, pedal.looper.placement, editor.unreported.looper.placement, editor.looperEmptied]).toEqual(['stopped', 'post', null, false]);

    // the volumes ask nothing and leave the loop
    await editor.setLooperRecordVolume(80);
    await editor.setLooperPlayVolume(70);
    expect(editor.question).toBeNull();
    expect(pedal.looper.state).toBe('stopped');

    const placing = editor.setLooperPlacement('pre');
    (await question('placement')).answer({ remember: false });
    expect(await placing).toBe(true);
    expect(controlChanges().slice(-1)).toEqual(['67 127']);
    expect([pedal.looper.state, pedal.looper.placement, editor.unreported.looper.placement, editor.looperEmptied]).toEqual(['empty', 'pre', 'pre', true]);

    // asked again the next time; with "do not ask again" the yes holds for the changes after it
    await editor.looperRecord();
    const again = editor.setLooperPlacement('post');
    (await question('placement')).answer({ remember: true });
    expect(await again).toBe(true);
    expect(pedal.looper).toMatchObject({ state: 'empty', placement: 'post' });
    expect(await editor.setLooperPlacement('pre')).toBe(true);
    expect(editor.question).toBeNull();
    expect(controlChanges().slice(-2)).toEqual(['67 0', '67 127']);
    // it is this page's yes, not a stored one: an editor opened anew asks again
    const fresh = new Editor();
    expect((fresh as unknown as { placementYes: unknown }).placementYes).toBeNull();
    expect(persistentSent()).toEqual([]);
  });

  test('factory presets are neither saved nor renamed', async () => {
    await editor.select(60);
    expect(editor.storable).toBe(false);
    expect(await editor.save()).toBe(false);
    expect(await editor.rename()).toBe(false);
    expect(editor.question).toBeNull();
    expect(persistentSent()).toEqual([]);
  });

  test('settings: nothing is sent on cancel, each change is written and read back on yes', async () => {
    const changes = [
      { key: 'brightness', label: 'Display brightness', from: 5, to: 7, fromText: '5', toText: '7' },
      { key: 'monitorLevel', label: 'Monitor level', from: -10, to: -12, fromText: '-10 dB', toText: '-12 dB' },
      { key: 'expression', label: 'Expression pedal controls', from: 0, to: 3, fromText: 'VOL', toText: 'AMP' },
    ];
    const cancelled = editor.writeSettings(changes);
    expect((await question('settings')).changes).toHaveLength(3);
    editor.question!.answer(null as never);
    expect(await cancelled).toBe(false);
    expect(persistentSent()).toEqual([]);
    expect(pedal.setting(0x0203)).toBe(5);

    const writing = editor.writeSettings(changes);
    (await question('settings')).answer(true);
    expect(await writing).toBe(true);
    expect(persistentSent()).toEqual(['11 11', '11 11', '11 17']);
    expect([pedal.setting(0x0203), pedal.setting(0x0402), pedal.setting(0x0409)]).toEqual([7, -12, [0, 3]]);
    expect(editor.settings?.values.brightness).toBe(7);
  });

  test('settings: the jack type is written before the target that depends on it', async () => {
    const writing = editor.writeSettings([
      { key: 'footswitch:0', label: 'External footswitch', from: 2, to: 5, fromText: 'Tap Tempo', toText: 'DRV' },
      { key: 'jackType', label: 'EXP/FS jack', from: 0, to: 1, fromText: 'Expression pedal', toText: 'Single footswitch' },
    ]);
    (await question('settings')).answer(true);
    expect(await writing).toBe(true);
    expect(persistentSent()).toEqual(['11 11', '11 16']);
    expect(pedal.setting(0x0408)).toEqual([5, 12, 13]);
  });

  test('the confirm flag appears in the store only, after a question', () => {
    const METHODS = ['async save()', 'async rename()', 'async copy(', 'async deleteLoop()', 'async setLooperPlacement(', 'async writeSettings(', 'async restore('];
    const files: string[] = [];
    (function walk(dir: string) {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) {
          if (!path.endsWith(join('lib', 'protocol'))) walk(path);
        } else if (/\.(ts|svelte)$/.test(entry) && !entry.endsWith('.test.ts')) {
          files.push(path);
        }
      }
    })('src');
    expect(files.length).toBeGreaterThan(15);
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      // the opt-in for what was never tried on hardware is not used anywhere in the app
      expect(text, file).not.toMatch(/untestedOnHardware\s*:/);
      const confirms = text.match(/confirm\s*:\s*true/g) ?? [];
      if (!file.endsWith('store.svelte.ts')) {
        expect(confirms, file).toEqual([]);
        continue;
      }
      expect(confirms).toHaveLength(11);
      // each of the seven methods that carry the flag asks first and returns on "no" before it reaches the flag
      for (const method of METHODS) {
        const body = text.slice(text.indexOf(method), text.indexOf('\n  }\n', text.indexOf(method)));
        expect(body.indexOf('await this.ask<'), method).toBeGreaterThan(0);
        expect(body.indexOf('confirm: true'), method).toBeGreaterThan(body.indexOf('await this.ask<'));
        expect(body.slice(body.indexOf('await this.ask<'), body.indexOf('confirm: true')), method).toMatch(/if \(!(answer|ok)\b[^\n]*\) return false;/);
      }
      const outside = METHODS.reduce((rest, method) => {
        const start = rest.indexOf(method);
        return rest.slice(0, start) + rest.slice(rest.indexOf('\n  }\n', start));
      }, text);
      expect(outside).not.toMatch(/confirm\s*:\s*true/);
    }
  });
});

describe('backups and self-test', () => {
  test('a backup reads all presets with read requests only, and equals the pedal', async () => {
    const before = pedal.received.length;
    const result = await editor.backup();
    expect(result?.backup.presets).toHaveLength(100);
    expect(pedal.received.slice(before).map((r) => hexBytes(r.bytes.slice(0, 2)))).toEqual(Array(100).fill('12 4F'));
    const rows = await editor.compare(result!.backup);
    expect(rows?.every((r) => r.same)).toBe(true);

    await editor.setVolume(9, true);
    const saving = editor.save();
    (await question('save')).answer({ name: 'Changed' });
    await saving;
    const after = await editor.compare(result!.backup);
    expect(after?.filter((r) => !r.same).map((r) => r.label)).toEqual(['P01']);
    expect(after?.[0].rows.map((r) => r.setting)).toEqual(['Name', 'Volume']);
  });

  test('the read self-test sends reads only; the write test puts volume and tempo back', async () => {
    const before = pedal.received.length;
    await editor.runSelfTest(false);
    expect(editor.selfTest?.filter((r) => r.status === 'fail')).toEqual([]);
    expect(pedal.received.slice(before).every((r) => r.bytes[0] === 0x12)).toBe(true);

    const { volume, bpm } = pedal.live;
    await editor.runSelfTest(true);
    expect(editor.selfTest?.map((r) => r.status)).toEqual(['pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass']);
    expect([pedal.live.volume, pedal.live.bpm]).toEqual([volume, bpm]);
    expect(persistentSent()).toEqual([]);
  });
});

describe('when the connection misbehaves', () => {
  test('a held acknowledgement: the editor waits, checks with a read and goes on', async () => {
    pedal.faults.holdNextAck();
    await editor.setModule(0, !editor.moduleOn(0));
    expect(editor.status).toBe('ready');
    expect(editor.notice).toBe('');
    expect(editor.live!.enabledMask).toBe(pedal.live.enabledMask);
    expect(editor.log.some((e) => e.warn && /acknowledgement was late/.test(e.text))).toBe(true);
  });

  test('an answer that lost its first frames: asked once more', async () => {
    pedal.faults.dropStartOfNextLongAnswer();
    await editor.select(3);
    expect(editor.current).toBe(3);
    expect(editor.status).toBe('ready');
    expect(editor.log.some((e) => e.warn && /asked once more/.test(e.text))).toBe(true);
  });

  test('silence: the editor stops sending, says so, and reconnects on request', async () => {
    pedal.faults.goSilent();
    await editor.setModule(0, !editor.moduleOn(0));
    expect(editor.status).toBe('stopped');
    expect(editor.stopReason).toMatch(/no acknowledgement/);
    // the log says it once, with the three things to try, in order
    const said = editor.log.filter((e) => /The pedal does not answer/.test(e.text));
    expect(said).toHaveLength(1);
    expect(said[0].text).toMatch(/The editor has stopped sending\. Try in this order: Reconnect; switch the pedal off and on; restart the browser\.$/);
    const sent = pedal.received.length;
    await editor.setVolume(1, true);
    await editor.select(9);
    expect(pedal.received.length).toBe(sent); // nothing more is sent into the silence
    const silent = pedal;
    expect(await editor.reconnect()).toBe(true);
    expect(editor.status).toBe('ready');
    expect(silent.dangerous).toEqual([]);
    pedal = editor.simulatedPedal!;
  });

  test('silence while connecting ends in the stopped state, not in a loop', async () => {
    await editor.disconnect();
    const fresh = new Editor();
    fresh.timeouts = FAST;
    fresh.shipped = async () => null;
    fresh.onConnection = (connection) => connection.pedal!.faults.goSilent();
    expect(await fresh.connect('simulated')).toBe(false);
    expect(fresh.status).toBe('stopped');
    expect(fresh.simulatedPedal!.received.filter((r) => r.kind === 'message').length).toBeLessThanOrEqual(2);
    await fresh.disconnect();
  });

  test('an answer nobody asked for is ignored and mentioned', async () => {
    const { encodeMessage } = await import('./protocol/index.js');
    for (const wire of encodeMessage(Uint8Array.of(0x12, 0x43, 0x07, 0x00))) editor.client!.receive(wire);
    await until(() => editor.foreign, 'the note about the other program');
    expect(editor.current).toBe(0); // not taken as news about this pedal's state
    expect(editor.log.at(-1)?.text).toMatch(/to a read this editor never sent/);
    expect(editor.lateAnswers).toBe(0);
  });

  test('a late answer to a read the editor asked again is noted as late, not as another program', async () => {
    // seen on a pedal: the first answer to 12 43 came 1.5 s late, the editor had asked again, both answers arrived
    pedal.faults.when(0x1243, 'delay', 1, FAST.read + FAST.retryDelay + 30);
    await editor.select(4);
    await until(() => editor.lateAnswers > 0, 'the late answer');
    await tick(50);
    expect(editor.current).toBe(4);
    expect(editor.foreign).toBe(false);
    expect(editor.notice).toBe('');
    expect(editor.log.filter((e) => /^Late answer: the pedal answered a read that the editor had already asked again/.test(e.text))).toHaveLength(1);
    expect(editor.log.some((e) => /Another program|never sent/.test(e.text))).toBe(false);
    expect(pedal.faultLog).toEqual(['late answer']);
    // an acknowledgement nobody wrote for is still somebody else's
    const { encodeMessage } = await import('./protocol/index.js');
    for (const wire of encodeMessage(Uint8Array.of(0x14, 0x08, 0x00))) editor.client!.receive(wire);
    expect(editor.foreign).toBe(true);
    expect(editor.log.at(-1)?.text).toMatch(/although this editor had written nothing/);
  });

  test('a damaged frame is ignored and logged', async () => {
    editor.client!.receive(Uint8Array.of(0xf0, 0x01, 0x02, 0xf7));
    editor['traffic']('in', Uint8Array.of(0xf0, 0x01, 0x02, 0xf7));
    expect(editor.log.at(-1)).toMatchObject({ dir: 'in', warn: true });
    expect(editor.status).toBe('ready');
  });
});
