// Connecting like ge150pro-editor (SB-015): by itself when the browser already allows MIDI and the pedal is there,
// again when the pedal is plugged in, never in a fast loop, and always with the four reads only. The browser's MIDI
// is replaced by a simulated pedal behind the editor's `midi` hooks; the browser tests (e2e/connect.spec.ts) run the
// real WebMIDI code path.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { hexBytes } from './protocol/index.js';
import type { SimulatedPedal } from './protocol/sim/pedal.js';
import { DEMO_CATALOG, loadShipped } from './catalog';
import { connectSimulated, type ConnectOptions, type Connection } from './device';
import { Editor } from './store.svelte';

const FAST = { read: 80, ack: 80, retryDelay: 10, lateAck: 10, storeSettle: 5, controlChange: 1, follow: 5 };
const READS = ['12 43', '12 41', '12 43', '12 10', '12 40'];
const REST = 60;
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(condition: () => unknown, what: string) {
  for (let i = 0; i < 400; i++) {
    if (condition()) return;
    await tick(5);
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** A computer with (or without) a pedal: what the editor's `midi` hooks see. */
function computer({ permission = 'granted', plugged = true }: { permission?: 'granted' | 'prompt' | 'denied' | 'unknown'; plugged?: boolean } = {}) {
  const world = {
    permission,
    plugged,
    /** Every pedal connection the editor opened, oldest first. */
    pedals: [] as SimulatedPedal[],
    connects: 0,
    watches: 0,
    fail: '' as string,
    silent: false,
    onPorts: null as ((present: boolean) => void) | null,
    lost: null as (() => void) | null,
    unplug() {
      world.plugged = false;
      world.lost?.();
      world.onPorts?.(false);
    },
    plug() {
      world.plugged = true;
      world.onPorts?.(true);
    },
    messages: (pedal = world.pedals.at(-1)!) => pedal.received.filter((r) => r.kind === 'message').map((r) => hexBytes(r.bytes.slice(0, 2))),
  };
  const watch = (onChange: (present: boolean) => void) => {
    world.watches++;
    world.onPorts = onChange;
    return { present: () => world.plugged, stop: () => {} };
  };
  const midi = {
    permission: async () => world.permission,
    watch: async (onChange: (present: boolean) => void) => watch(onChange),
    connect: async (options: ConnectOptions): Promise<Connection> => {
      world.connects++;
      if (world.fail) throw new Error(world.fail);
      if (!world.plugged) throw new Error('No Smart Box found.');
      world.permission = 'granted';
      const simulated = connectSimulated(options);
      world.pedals.push(simulated.pedal!);
      if (world.silent) simulated.pedal!.faults.goSilent();
      world.lost = () => options.onLost?.();
      // as a real connection: no simulated pedal to open, and the same MIDI access to watch
      return { ...simulated, kind: 'usb', name: 'Smart Box', pedal: null, watch };
    },
  };
  return { world, midi };
}

let editor: Editor;
let world: ReturnType<typeof computer>['world'];

function setUp(options: Parameters<typeof computer>[0] = {}) {
  const made = computer(options);
  world = made.world;
  editor = new Editor();
  editor.timeouts = FAST;
  editor.portRest = REST;
  editor.midi = made.midi;
}

beforeEach(() => setUp());
afterEach(async () => {
  for (const pedal of world.pedals) {
    expect(pedal.dangerous).toEqual([]);
    expect(pedal.rejected).toEqual([]);
    expect(pedal.ruleBreaks).toEqual([]);
  }
  await editor.disconnectByUser();
});

describe('when the page opens', () => {
  test('with MIDI already allowed and the pedal there, it connects by itself with the four reads and nothing else', async () => {
    expect(await editor.start()).toBe(true);
    expect(editor.status).toBe('ready');
    expect(editor.kind).toBe('usb');
    expect(world.messages()).toEqual(READS);
    expect(world.connects).toBe(1);
  });

  test('uses the catalogue shipped with the app, so effects can be changed', async () => {
    await editor.start();
    expect(editor.catalogOrigin).toBe('public');
    expect(editor.catalog).toBe((await loadShipped()).catalog);
    expect(editor.canEditEffects).toBe(true);
  });

  for (const permission of ['prompt', 'denied', 'unknown'] as const) {
    test(`with the permission "${permission}" it asks the browser for nothing and waits for the Connect button`, async () => {
      setUp({ permission });
      expect(await editor.start()).toBe(false);
      expect(editor.status).toBe('idle');
      expect(editor.notice).toBe('');
      expect(world.connects + world.watches).toBe(0);
      world.plug(); // nobody watches: nothing happens
      await tick(REST + 30);
      expect(world.connects).toBe(0);
    });
  }

  test('with MIDI allowed and no pedal it stays calm, and connects when the pedal is plugged in', async () => {
    setUp({ plugged: false });
    expect(await editor.start()).toBe(false);
    expect(editor.status).toBe('idle');
    expect(editor.notice).toBe('');
    expect(world.connects).toBe(0);
    world.plug();
    await until(() => editor.status === 'ready', 'the connection');
    expect(world.messages()).toEqual(READS);
  });

  test('after a first connection by click, the page follows the pedal too', async () => {
    setUp({ permission: 'prompt' });
    await editor.start();
    expect(await editor.connect('usb')).toBe(true);
    world.unplug();
    expect(editor.status).toBe('unplugged');
    world.plug();
    await until(() => editor.status === 'ready', 'the connection');
    expect(world.connects).toBe(2);
  });
});

describe('when the pedal is unplugged and plugged in again', () => {
  beforeEach(async () => {
    await editor.start();
  });

  test('what was read stays on the screen, marked as not connected, and nothing can be sent', async () => {
    const names = editor.names.slice();
    world.unplug();
    expect(editor.status).toBe('unplugged');
    expect(editor.ready).toBe(false);
    expect(editor.names).toEqual(names);
    expect(editor.live).not.toBeNull();
    const sent = world.pedals[0].received.length;
    await editor.setModule(0, !editor.moduleOn(0));
    await editor.setVolume(1, true);
    await editor.select(5);
    expect(await editor.save()).toBe(false);
    expect(world.pedals[0].received.length).toBe(sent);
  });

  test('it connects again by itself, not before the port has rested, and reads everything anew', async () => {
    const unplugged = Date.now();
    world.unplug();
    world.plug();
    expect(editor.returningSoon).toBe(true);
    expect(world.connects).toBe(1); // not at once
    await until(() => editor.status === 'ready', 'the connection');
    expect(Date.now() - unplugged).toBeGreaterThanOrEqual(REST - 1);
    expect(editor.returningSoon).toBe(false);
    expect(world.connects).toBe(2);
    expect(world.messages()).toEqual(READS);
  });

  // SB-025: the rest counts from the moment the editor lost (or closed) the port, not from the port's return
  test('the rest counts from the unplug: a pedal that was away for longer than the rest is connected to at once', async () => {
    world.unplug();
    await tick(REST + 20);
    world.plug();
    expect(editor.returningSoon).toBe(false); // nothing left to wait for
    await until(() => editor.status === 'ready', 'the connection');
    expect(world.connects).toBe(2);
    expect(world.messages()).toEqual(READS);
  });

  test('the rest counts from the unplug: a pedal that is back sooner waits for what is left of it, not for a whole rest', async () => {
    const rest = 400;
    editor.portRest = rest;
    const unplugged = Date.now();
    world.unplug();
    await tick(rest * 0.6);
    world.plug();
    const plugged = Date.now();
    expect(editor.returningSoon).toBe(true);
    await tick(rest * 0.2);
    expect(world.connects).toBe(1); // still resting
    await until(() => world.connects === 2, 'the attempt');
    expect(Date.now() - unplugged).toBeGreaterThanOrEqual(rest - 1);
    expect(Date.now() - plugged).toBeLessThan(rest * 0.8); // about 0.4 of the rest was left
    await until(() => editor.status === 'ready', 'the connection');
  });

  test('Reconnect closes the port itself, so it rests in full from that moment', async () => {
    const rest = 300;
    editor.portRest = rest;
    world.silent = true;
    world.unplug();
    await tick(rest + 20);
    world.plug();
    await until(() => editor.status === 'stopped', 'the calm banner');
    world.silent = false;
    const asked = Date.now();
    const reconnecting = editor.reconnect();
    await tick(rest * 0.5);
    expect(world.connects).toBe(2); // the port is left alone
    expect(editor.connectingNote).toMatch(/Leaving the MIDI port closed/);
    expect(await reconnecting).toBe(true);
    expect(Date.now() - asked).toBeGreaterThanOrEqual(rest - 1);
    expect(world.connects).toBe(3);
  });

  test('a write that was under way is not repeated after the reconnect', async () => {
    const volume = editor.live!.volume;
    // a slider being dragged: one write in flight, the next value waiting behind it
    void editor.setVolume(volume < 50 ? volume + 10 : volume - 10, false);
    void editor.setVolume(volume < 50 ? volume + 11 : volume - 11, true);
    world.unplug();
    world.plug();
    await until(() => editor.status === 'ready', 'the connection');
    await tick(FAST.ack * 3); // time for anything left over to show up
    expect(world.pedals).toHaveLength(2);
    expect(world.messages()).toEqual(READS); // the new connection: reads only
    expect(editor.edits).toEqual({});
  });

  test('one attempt per plugging-in: a pedal that does not answer is not tried again and again', async () => {
    world.unplug();
    world.silent = true;
    world.plug();
    await until(() => editor.status === 'stopped', 'the calm banner');
    const sent = world.messages().length;
    expect(sent).toBeLessThanOrEqual(2); // one read and its one retry
    await tick(REST * 4);
    expect(world.connects).toBe(2);
    expect(world.messages().length).toBe(sent);
    // unplugged and plugged in again: one more attempt, after the rest
    world.silent = false;
    world.unplug();
    expect(editor.status).toBe('unplugged');
    world.plug();
    await until(() => editor.status === 'ready', 'the connection');
    expect(world.connects).toBe(3);
  });

  test('a failed attempt is reported once and not repeated; ports that flicker cause no burst of attempts', async () => {
    world.unplug();
    world.fail = 'Could not open the Smart Box';
    world.plug();
    await until(() => editor.notice, 'the notice');
    expect(editor.notice).toMatch(/Could not open the Smart Box/);
    expect(editor.status).toBe('idle');
    await tick(REST * 3);
    expect(world.connects).toBe(2);
    world.fail = '';
    for (let i = 0; i < 5; i++) {
      world.unplug();
      world.plug();
    }
    expect(world.connects).toBe(2); // nothing yet: the rest comes first
    await until(() => editor.status === 'ready', 'the connection');
    expect(world.connects).toBe(3);
  });

  test('a pedal that left before the rest was over is not connected to', async () => {
    world.unplug();
    world.plug();
    world.unplug();
    await tick(REST * 2);
    expect(world.connects).toBe(1);
    expect(editor.status).toBe('unplugged');
    expect(editor.returningSoon).toBe(false);
  });

  test('after Disconnect the editor stays disconnected until Connect is used', async () => {
    await editor.disconnectByUser();
    expect(editor.status).toBe('idle');
    world.unplug();
    world.plug();
    await tick(REST * 2);
    expect(world.connects).toBe(1);
    expect(await editor.connect('usb')).toBe(true);
  });

  test('unplugged while connecting: no stale screen, a notice, and the next plugging-in connects', async () => {
    world.unplug();
    // the cable is pulled again while the editor reads
    editor.onConnection = () => {
      editor.onConnection = undefined;
      world.pedals[1].faults.goSilent();
      world.unplug();
    };
    world.plug();
    await until(() => world.connects === 2 && editor.status === 'idle', 'connecting to end');
    expect(editor.notice).toMatch(/unplugged or switched off while/);
    expect(editor.live).toBeNull();
    world.plug();
    await until(() => editor.status === 'ready', 'the connection');
    expect(world.messages()).toEqual(READS);
  });

  test('the demo is left alone: a pedal plugged in meanwhile does not take over', async () => {
    world.unplug();
    expect(await editor.connect('simulated')).toBe(true);
    world.plug();
    await tick(REST * 2);
    expect(editor.kind).toBe('simulated');
    expect(world.connects).toBe(1);
    await editor.disconnect();
    expect(await editor.start()).toBe(true); // leaving the demo is like opening the page
    expect(editor.kind).toBe('usb');
  });
});

describe('a catalogue file loaded or removed while a pedal is connected (SB-021)', () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  /** The invented catalogue as a visitor's own file: not marked as invented. */
  const ownFile = () => JSON.stringify({ ...DEMO_CATALOG, invented: undefined, title: 'My catalogue' });
  const invented = DEMO_CATALOG.modules[3].effects[0];

  test('it applies at once to the connection there is: no reconnect, and nothing is sent', async () => {
    expect(await editor.start()).toBe(true);
    expect(editor.catalogOrigin).toBe('public');
    const client = editor.client!;
    const index = editor.index;
    expect(client.catalog!.effect(3, invented.id)).toBeFalsy();
    const received = world.pedals[0].received.length;

    await editor.loadCatalogFile(ownFile());
    expect([editor.catalogOrigin, editor.catalog?.title, editor.status]).toEqual(['user', 'My catalogue', 'ready']);
    // the screen draws from the new catalogue, and the library checks effects and ranges against it
    expect(editor.index).not.toBe(index);
    expect(editor.index!.effect(3, invented.id)?.name).toBe(invented.name);
    expect(editor.client).toBe(client);
    expect(client.catalog!.effect(3, invented.id)).toBeTruthy();
    expect(editor.log.at(-1)!.text).toBe('Effect catalogue: My catalogue, in use from now on.');

    await editor.removeCatalogFile();
    expect([editor.catalogOrigin, editor.status]).toEqual(['public', 'ready']);
    expect(editor.catalog).toBe((await loadShipped()).catalog);
    expect(client.catalog!.effect(3, invented.id)).toBeFalsy();
    expect([world.connects, world.pedals[0].received.length]).toEqual([1, received]);
  });

  test('a file marked as invented is kept but still never used with a real pedal (SB-004)', async () => {
    expect(await editor.start()).toBe(true);
    await editor.loadCatalogFile(JSON.stringify(DEMO_CATALOG));
    expect(editor.catalogOrigin).toBe('public');
    expect(editor.client!.catalog!.effect(3, invented.id)).toBeFalsy();
  });

  test('a file that is not a catalogue changes nothing', async () => {
    expect(await editor.start()).toBe(true);
    const catalog = editor.catalog;
    await expect(editor.loadCatalogFile('{"format":1}')).rejects.toThrow();
    expect([editor.catalog, editor.catalogOrigin]).toEqual([catalog, 'public']);
  });

  test('the demo starts anew with the file, since its pedal is made from the catalogue', async () => {
    editor.shipped = async () => null;
    expect(await editor.connect('simulated')).toBe(true);
    expect(editor.catalogOrigin).toBe('demo');
    const pedal = editor.simulatedPedal;
    await editor.loadCatalogFile(ownFile());
    expect([editor.status, editor.kind, editor.catalogOrigin]).toEqual(['ready', 'simulated', 'user']);
    expect(editor.simulatedPedal).not.toBe(pedal);
  });

  test('with no pedal shown, the file is kept for the next connection', async () => {
    await editor.loadCatalogFile(ownFile());
    expect([editor.status, editor.catalog, world.connects]).toEqual(['idle', null, 0]);
    expect(await editor.start()).toBe(true);
    expect(editor.catalogOrigin).toBe('user');
  });
});
