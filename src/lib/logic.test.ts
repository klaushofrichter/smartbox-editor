// Chain order, differences, backup files, the activity log's text, and the small tables the pages show.
import { describe, expect, test } from 'vitest';
import { BACKUP_FORMAT, backupFilename, compareBackup, makeBackup, parseBackup, type StoredPreset } from './backups';
import { DEMO_CATALOG, indexOf } from './catalog';
import { canMove, chainBlocks, moveModule } from './chain';
import { createDemoState, demoName } from './demo';
import { midiPermission, midiSupport, watchPedal } from './device';
import { presetDiff, sameSound } from './diff';
import { HARDWARE_STATUS, HARDWARE_SUMMARY } from './hardware';
import { SILENCE_ADVICE, SILENCE_REMEDIES } from './silence';
import { PORT_REST_MS, restLeft } from './store.svelte';
import { TrafficDecoder, describeHostMessage } from './log';
import { build, cc, encodeHostMessage, encodeMessage, fromHex, isValidChain, isValidName } from './protocol/index.js';
import { encodeLive, report } from './protocol/sim/encode.js';
import type { Preset } from './protocol/messages.js';
import { SETTING_CONTROLS, settingText, settingValue, targetControls } from './store.svelte';
import { TERMS_VERSION, termsHtml } from './terms';

const index = indexOf(DEMO_CATALOG);
const state = createDemoState(DEMO_CATALOG);
const preset = (n = 0): Preset => JSON.parse(JSON.stringify(state.presets[n].preset));
const stored = (): StoredPreset[] => state.presets.map((p, i) => ({ index: i, name: p.name, preset: JSON.parse(JSON.stringify(p.preset)) }));

describe('chain order', () => {
  const start = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  test('six blocks; the amp block moves as one', () => {
    expect(chainBlocks(start)).toEqual([[0], [1], [2, 3, 4, 5], [6], [7], [8]]);
    expect(moveModule(start, 0, 1)).toEqual([1, 0, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(moveModule(start, 4, -1)).toEqual([0, 2, 3, 4, 5, 1, 6, 7, 8, 9]);
    expect(moveModule(start, 8, -1)).toEqual([0, 1, 2, 3, 4, 5, 6, 8, 7, 9]);
  });
  test('the ends do not move, and every move gives an order the library accepts', () => {
    expect(canMove(start, 0, -1)).toBe(false);
    expect(canMove(start, 8, 1)).toBe(false);
    let order = start;
    for (let i = 0; i < 200; i++) {
      const next = moveModule(order, (i * 7) % 9, i % 3 ? 1 : -1);
      if (next) {
        expect(isValidChain(next)).toBe(true);
        order = next;
      }
    }
    expect(order).not.toEqual(start);
  });
  test('an order the editor may not write is left alone', () => {
    const odd = [2, 0, 3, 4, 5, 1, 6, 7, 8, 9];
    expect(chainBlocks(odd)).toBeNull();
    expect(moveModule(odd, 0, 1)).toBeNull();
  });
});

describe('differences', () => {
  test('none between a preset and itself, with or without a catalogue', () => {
    expect(presetDiff(preset(), preset(), index)).toEqual([]);
    expect(sameSound(preset(), preset(), null)).toBe(true);
  });
  test('named with the catalogue', () => {
    const [a, b] = [preset(), preset()];
    b.volume = 12;
    b.bpm = 99;
    b.chain = [1, 0, 2, 3, 4, 5, 6, 7, 8, 9];
    b.enabledMask ^= (1 << 8) | (1 << 9);
    b.values[3][0] = 71;
    b.effects[7] = DEMO_CATALOG.modules[7].effects[1].id;
    b.footswitchMasks[0] |= 1;
    expect(presetDiff(a, b, index)).toEqual([
      { section: 'Preset', setting: 'Volume', before: '60', after: '12' },
      { section: 'Preset', setting: 'Tempo', before: '90 BPM', after: '99 BPM' },
      { section: 'Preset', setting: 'Chain', before: 'NR → FX1 → DRV → AMP → IR → EQ → FX2 → DLY → RVB', after: 'FX1 → NR → DRV → AMP → IR → EQ → FX2 → DLY → RVB' },
      { section: 'AMP', setting: 'Gain', before: '30', after: '71' },
      { section: 'DLY', setting: 'Effect', before: 'Clear Echo', after: 'Dusty Tape' },
      { section: 'RVB', setting: 'Switch', before: 'on', after: 'off' },
      { section: 'AMP', setting: 'Uses', before: 'amp models', after: 'Clone' },
      { section: 'Footswitch', setting: 'Left switches', before: 'DRV', after: 'NR, DRV' },
    ]);
  });
  test('a synced time is shown as a note value', () => {
    const [a, b] = [preset(), preset()];
    a.values[7][3] = b.values[7][3] = 1;
    a.values[7][1] = 4;
    b.values[7][1] = 7;
    expect(presetDiff(a, b, index)).toEqual([{ section: 'DLY', setting: 'Time', before: '1/4', after: '1/8' }]);
  });
  test('as numbers without a catalogue', () => {
    const [a, b] = [preset(), preset()];
    b.values[3][0] = 71.5;
    b.effects[0] = 999;
    expect(presetDiff(a, b, null)).toEqual([
      { section: 'NR', setting: 'Effect', before: 'effect 257', after: 'effect 999' },
      { section: 'AMP', setting: 'Value 0', before: '30', after: '71.5' },
    ]);
  });
});

describe('backup files', () => {
  const created = new Date(2026, 11, 11, 9, 30);
  const backup = () => makeBackup(stored(), { created, app: '2026.12.11.1', firmware: 'V1.0.5' });
  test('hold all 100 presets and survive the file', () => {
    const text = JSON.stringify(backup());
    const read = parseBackup(text);
    expect(read).toEqual(backup());
    expect(read.format).toBe(BACKUP_FORMAT);
    expect(read.presets[57].name).toBe(demoName(7));
    expect(backupFilename(created)).toBe('smartbox-backup-2026-12-11-0930.json');
    expect(() => makeBackup(stored().slice(1), { app: 'x', firmware: null })).toThrow(/all 100/);
  });
  test('a file that is not a backup is refused with a reason', () => {
    const broken = (change: (b: ReturnType<typeof backup>) => void, message: RegExp) => {
      const b = backup();
      change(b);
      expect(() => parseBackup(JSON.stringify(b))).toThrow(message);
    };
    expect(() => parseBackup('{')).toThrow(/not JSON/);
    expect(() => parseBackup('{"format":"other"}')).toThrow(/not a Smart Box Editor backup/);
    broken((b) => ((b as { version: number }).version = 2), /version 2/);
    broken((b) => (b.created = 'yesterday'), /no date/);
    broken((b) => b.presets.pop(), /does not hold 100/);
    broken((b) => (b.presets[3].index = 4), /entry 4 is not preset P04/);
    broken((b) => b.presets[3].preset.values[2].pop(), /P04: the parameter values/);
    broken((b) => (b.presets[60].preset.chain = [0]), /F11: the chain/);
    broken((b) => ((b.presets[0] as { name: unknown }).name = 5), /P01 has no name/);
  });
  test('compared with a pedal: equal, or the presets that differ with what differs', () => {
    const pedal = stored();
    expect(compareBackup(backup(), pedal, index).every((r) => r.same)).toBe(true);
    pedal[2].name = 'Other';
    pedal[2].preset.bpm = 100;
    pedal[70].preset.values[3][0] = 5;
    const differing = compareBackup(backup(), pedal, index).filter((r) => !r.same);
    expect(differing.map((r) => r.label)).toEqual(['P03', 'F21']);
    expect(differing[0].rows).toEqual([
      { section: 'Preset', setting: 'Name', before: demoName(2), after: 'Other' },
      { section: 'Preset', setting: 'Tempo', before: '92 BPM', after: '100 BPM' },
    ]);
  });
});

describe('the activity log', () => {
  const ok = { confirm: true as const };
  test('says what the editor sends', () => {
    const say = (message: Uint8Array) => describeHostMessage(message);
    expect(say(build.readCurrentPreset())).toBe('read: which preset is current');
    expect(say(build.readStored(57))).toBe('read: stored preset F08');
    expect(say(build.selectPreset(3))).toBe('select preset P04');
    expect(say(build.setModule(7, true))).toBe('DLY on');
    expect(say(build.setAmpMode(true))).toBe('AMP uses Clone');
    expect(say(build.setEffect(6, 1793))).toBe('FX2: effect 1793');
    expect(say(build.setParameter(3, 0, 42.5))).toBe('AMP: parameter 0 = 42.5');
    expect(say(build.setChain([1, 0, 2, 3, 4, 5, 6, 7, 8, 9]))).toBe('chain order FX1 → NR → DRV → AMP → IR → EQ → FX2 → DLY → RVB');
    expect(say(build.setPresetVolume(80))).toBe('preset volume 80');
    expect(say(build.setTempo(240))).toBe('tempo 240 BPM');
    expect(say(build.setSetting('monitorLevel', -12, ok))).toBe('WRITE SETTING (stored on the pedal): monitorLevel = -12');
    expect(say(build.savePreset(4, 'My sound', ok))).toBe('SAVE (stored on the pedal): live buffer to P05 as "My sound"');
    expect(say(build.renamePreset(4, 'Other', ok))).toBe('RENAME (stored on the pedal): P05 to "Other"');
    expect(say(build.copyPreset(49, 99, ok))).toBe('COPY (stored on the pedal): F50 onto P50, name included');
  });

  test('one line per message, long answers as one line, damage marked', () => {
    const decoder = new TrafficDecoder();
    expect(decoder.sent(encodeHostMessage(build.readLive()))).toEqual([{ dir: 'out', hex: '12 41', text: 'read: live buffer', warn: false }]);
    expect(decoder.sent(cc.drumRhythm(7))).toEqual([{ dir: 'out', hex: 'B0 5E 07', text: 'control change 94 (drum rhythm) = 7', warn: false }]);
    const frames = encodeMessage(encodeLive(preset()));
    expect(frames.length).toBeGreaterThan(20);
    const lines = frames.flatMap((wire) => decoder.received(wire));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ dir: 'in', text: `live buffer (${frames.length} frames)`, warn: false });
    expect(lines[0].hex).toMatch(/^12 41 .* … \(\d+ bytes\)$/);
    expect(decoder.received(encodeMessage(report.ack(0))[0])[0]).toMatchObject({ hex: '14 08 00', text: 'acknowledged', warn: false });
    expect(decoder.received(encodeMessage(report.ack(1))[0])[0].text).toMatch(/status 1 \(arrives after a MIDI port is opened; ignored\)/);
    expect(decoder.received(encodeMessage(report.presetSelected(84))[0])[0].text).toBe('report: preset changed to F35');
    expect(decoder.received(encodeMessage(report.moduleMask(0b101))[0])[0].text).toBe('report: modules on: NR DRV');
    expect(decoder.received(encodeMessage(fromHex('12 99 00'))[0])[0]).toMatchObject({ warn: true, text: expect.stringMatching(/^not understood/) });
    expect(decoder.received(Uint8Array.of(0xf0, 1, 2, 3, 0xf7))[0]).toMatchObject({ warn: true, text: expect.stringMatching(/^damaged frame/) });
    // an answer that lost its start: said once, and the next message is read normally
    const broken = frames.slice(2).flatMap((wire) => decoder.received(wire));
    expect(broken.some((l) => l.warn && /incomplete answer/.test(l.text))).toBe(true);
    expect(decoder.received(encodeMessage(report.currentPreset(0))[0])[0].text).toBe('current preset is P01');
  });
});

describe('small things the pages show', () => {
  test('preset names of the demo can be stored on a pedal', () => {
    const names = new Set(Array.from({ length: 50 }, (_, n) => demoName(n)));
    expect(names.size).toBe(50);
    for (const name of names) expect(isValidName(name), name).toBe(true);
  });
  test('browser support: Chromium only', () => {
    const midi = async () => ({}) as never;
    expect(midiSupport(undefined)).toBe('no-webmidi');
    expect(midiSupport({ userAgent: 'Safari' })).toBe('no-webmidi');
    expect(midiSupport({ requestMIDIAccess: midi, userAgent: 'Mozilla/5.0 Gecko/20100101 Firefox/150.0' })).toBe('other-browser');
    expect(midiSupport({ requestMIDIAccess: midi, userAgent: 'Mozilla/5.0 AppleWebKit/537.36 Chrome/158.0.0.0 Safari/537.36' })).toBe('ok');
    expect(midiSupport({ requestMIDIAccess: midi, userAgentData: { brands: [{ brand: 'Chromium' }] }, userAgent: '' })).toBe('ok');
  });
  test('settings controls cover the twelve writable settings and the targets of each jack type', () => {
    expect(SETTING_CONTROLS).toHaveLength(12);
    expect(targetControls(0).map((c) => c.key)).toEqual(['expression']);
    expect(targetControls(1).map((c) => c.key)).toEqual(['footswitch:0']);
    expect(targetControls(2).map((c) => c.key)).toEqual(['footswitch:2', 'footswitch:4']);
    const settings = { values: { monitorLevel: -10, footswitchTargets: [2, 12, 13], expression: [0, 5] } } as never;
    expect(settingValue(settings, 'monitorLevel')).toBe(-10);
    expect(settingValue(settings, 'footswitch:4')).toBe(13);
    expect(settingValue(settings, 'expression')).toBe(5);
    expect(settingText(SETTING_CONTROLS[2], 3)).toBe('+3 dB');
    expect(settingText(SETTING_CONTROLS[2], -3)).toBe('-3 dB');
    expect(settingText(targetControls(0)[0], 5)).toBe('FX2');
  });
  test('whether MIDI is already allowed: only a clear yes counts', async () => {
    const asked: unknown[] = [];
    const nav = (state: unknown) => ({ permissions: { query: async (d: unknown) => (asked.push(d), { state: state as string }) } });
    expect(await midiPermission(nav('granted'))).toBe('granted');
    expect(asked).toEqual([{ name: 'midi', sysex: true }]);
    expect(await midiPermission(nav('prompt'))).toBe('prompt');
    expect(await midiPermission(nav('denied'))).toBe('denied');
    expect(await midiPermission(nav(undefined))).toBe('unknown');
    expect(await midiPermission({})).toBe('unknown'); // no Permissions API
    expect(await midiPermission(undefined)).toBe('unknown');
    // a browser that does not know the name "midi" throws
    expect(await midiPermission({ permissions: { query: async () => { throw new TypeError("'midi' is not a valid value"); } } })).toBe('unknown');
  });

  test('watching the ports: the pedal counts as there when its input and its output are, and only changes are reported', async () => {
    const port = (name: string, state = 'connected') => ({ name, state, addEventListener: () => {}, removeEventListener: () => {} });
    const input = port('Smart Box', 'disconnected');
    const output = { ...port('Smart Box', 'disconnected'), send: () => {} };
    const listeners = new Set<() => void>();
    const access = {
      inputs: new Map([['a', input], ['k', port('Some Keyboard')]]),
      outputs: new Map([['b', output]]),
      addEventListener: (_: string, l: () => void) => void listeners.add(l),
      removeEventListener: (_: string, l: () => void) => void listeners.delete(l),
    };
    const seen: boolean[] = [];
    const watch = await watchPedal((present) => seen.push(present), { requestMIDIAccess: async () => access });
    expect(watch.present()).toBe(false);
    const fire = () => listeners.forEach((l) => l());
    input.state = 'connected';
    fire(); // the output is not there yet
    output.state = 'connected';
    fire();
    fire(); // some other device changed
    expect(seen).toEqual([true]);
    input.state = 'disconnected';
    fire();
    expect(seen).toEqual([true, false]);
    watch.stop();
    expect(listeners.size).toBe(0);
  });

  test('hardware status says what is verified on a pedal and what is simulator only', () => {
    // the runs of the editor on a pedal (SB-017, SB-024, SB-036, SB-042): when, with what, and what is still simulator only
    expect(HARDWARE_SUMMARY).toMatch(/Verified on a pedal from Chrome on 11 December 2026 \(firmware V1\.0\.5, editor versions 2026\.12\.10\.2 to 2026\.12\.11\.4\)/);
    expect(HARDWARE_SUMMARY).toMatch(/save and rename/);
    expect(HARDWARE_SUMMARY).toMatch(/the pedal can stop answering after a replug until it is switched off and on \(seen once in two\)/);
    expect(HARDWARE_SUMMARY).toMatch(/copying a preset, restoring a single preset \(by a copy, by a rebuild, and as a reset to factory\)/);
    expect(HARDWARE_SUMMARY).toMatch(/the looper \(screen, record, play, stop, delete, volumes, Pre\/Post\)/);
    expect(HARDWARE_SUMMARY).toMatch(/Not tried on a pedal yet, only against a simulated one: restoring many presets in one run, rebuilding a preset with left-over values in slots its effects do not use, copying onto the current preset or from a user preset, reading the settings again when the window gets the focus back, a late acknowledgement of a save or copy, and the three states of the unsaved-changes button/);
    const status = (what: string) => HARDWARE_STATUS.find((r) => r.what === what)?.status;
    const note = (what: string) => HARDWARE_STATUS.find((r) => r.what === what)!.note;
    for (const what of [
      'Reading from the browser', 'Following the pedal', 'Writing from the browser: live changes', 'Writing from the browser: save and rename',
      'Tuner, looper screen, drum editor, drum Play and Stop',
      // moved by the second run
      'Chain order', 'Global settings from the editor', 'Backups from the editor', 'Connecting by itself', 'Unplugging and plugging in again',
      'Asking before unsaved changes are left', 'What the pedal never reports',
      // moved by the third run
      'Drum rhythm and volume', 'Footswitch assignment',
      // moved by the looper, copy, settings and restore runs (SB-042)
      'Looper: record, play, stop, delete, volumes, Pre/Post', 'Copying a preset', 'Restoring presets (to a backup file, or to factory)',
      'Reading the settings again after a change by hand', 'The pedal’s own unsaved mark',
    ]) {
      expect(status(what), what).toBe('pedal');
    }
    for (const what of ['The unsaved-changes button’s three states']) {
      expect(status(what), what).toBe('simulator');
    }
    // what a row that moved still has not seen on a pedal stays said in its note
    expect(note('Restoring presets (to a backup file, or to factory)')).toMatch(/Not tried on a pedal, only against the simulated one: a run over many presets, a preset with left-over values/);
    expect(note('Copying a preset')).toMatch(/onto the current preset, and with a user preset as the source, have not been tried on a pedal at all/);
    expect(note('Reading the settings again after a change by hand')).toMatch(/focus back: that is tested only against the simulated pedal/);
    expect(note('Looper: record, play, stop, delete, volumes, Pre/Post')).toMatch(/Changing Pre\/Post empties the looper/);
    expect(note('Drum rhythm and volume')).toMatch(/These ten are all the pedal has on firmware V1\.0\.5/);
    expect(HARDWARE_SUMMARY).toMatch(/Firmware V1\.0\.6 was not run on a pedal; its firmware file holds the same factory presets, effects and names as V1\.0\.5\.$/);
    expect(HARDWARE_STATUS.map((r) => r.note).join(' ')).not.toMatch(/more rhythms/);
    expect(note('Following the pedal')).toMatch(/parameter knob turned by hand/);
    expect(note('Following the pedal')).not.toMatch(/has not been tried/);
    expect(note('Unplugging and plugging in again')).toMatch(/It works, but the pedal can stop answering after a replug until it is switched off and on \(seen once in two\)/);
    expect(note('What the pedal never reports')).toMatch(/Bluetooth/);
    expect(new Set(HARDWARE_STATUS.map((r) => r.what)).size).toBe(HARDWARE_STATUS.length);
  });
  test('when the pedal stops answering: three remedies, in the order to try them', () => {
    expect(SILENCE_REMEDIES.map((r) => r.step)).toEqual(['Reconnect', 'Switch the pedal off and on', 'Restart the browser']);
    expect(SILENCE_ADVICE).toBe('Try in this order: Reconnect; switch the pedal off and on; restart the browser.');
    for (const remedy of SILENCE_REMEDIES) expect(remedy.note.length).toBeLessThan(140); // calm and short
  });
  test('the ports\' rest counts from when the editor let go of them, and is over when that long has passed', () => {
    expect(restLeft(1000, 6000, 1000)).toBe(6000);
    expect(restLeft(1000, 6000, 5500)).toBe(1500);
    expect(restLeft(1000, 6000, 7000)).toBe(0);
    expect(restLeft(1000, 6000, 18_400)).toBe(0); // an unplug of 17 seconds: no wait when the pedal is back
    expect(restLeft(-Infinity, 6000, 0)).toBe(0); // nothing was open yet
    expect(PORT_REST_MS).toBe(6000);
  });
  test('the terms have a version and name who this is not', () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(termsHtml()).toMatch(/not a SONICAKE product/);
    // a link keeps its full address and shows it without https:// (Lighthouse's link-text audit)
    expect(termsHtml()).toContain('<a href="https://klaushofrichter.github.io/smartbox-editor/" target="_blank" rel="noopener">klaushofrichter.github.io/smartbox-editor</a>');
    expect(termsHtml()).toMatch(/<h2>You use it at your own risk<\/h2>/);
  });
});
