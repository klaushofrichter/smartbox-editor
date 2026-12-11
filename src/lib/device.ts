// Connections to a pedal: the real one over WebMIDI, or the simulated one of the demo. Both give the editor the
// protocol library's client; everything the client sends has passed the library's send guard before it gets here.
//
// The connection itself sends nothing. What is read after connecting is the store's decision (store.svelte.ts).
import { SmartBoxClient } from './protocol/index.js';
import { connectWebMidi, DEFAULT_PORT_NAME } from './protocol/webmidi.js';
import { SimulatedPedal } from './protocol/sim/pedal.js';
import { forLibrary, type CatalogFile } from './catalog';
import { createDemoState } from './demo';

/** Sees every byte in both directions, for the activity log. */
export type Tap = (direction: 'out' | 'in', bytes: Uint8Array) => void;

export interface Connection {
  kind: 'usb' | 'simulated';
  /** The port's name, or "Simulated pedal". */
  name: string;
  client: SmartBoxClient;
  /** The simulated pedal behind a demo connection; null for a real one. */
  pedal: SimulatedPedal | null;
  /** Watches the same MIDI access for the pedal being unplugged and plugged in again; real connections only. */
  watch?: (onChange: (present: boolean) => void) => PedalWatch;
  close(): Promise<void>;
}

/** Watches the computer's MIDI ports for the pedal being plugged in or unplugged. Sends nothing, opens no port. */
export interface PedalWatch {
  /** The pedal's input and output are both there now. */
  present(): boolean;
  stop(): void;
}

export interface ConnectOptions {
  catalog: CatalogFile | null;
  tap: Tap;
  /** The pedal was unplugged, or its port closed by the system. */
  onLost?: () => void;
  /** Time limits of the client, for tests. */
  timeouts?: Record<string, number>;
}

/** A message for the user, ready to show. */
export class ConnectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConnectError';
  }
}

interface NavigatorLike {
  requestMIDIAccess?: (options: { sysex: boolean }) => Promise<MidiAccessLike>;
  permissions?: { query?: (descriptor: { name: string; sysex?: boolean }) => Promise<{ state?: string }> };
  userAgent?: string;
  userAgentData?: { brands?: { brand: string }[] };
}
interface MidiPortLike {
  name?: string | null;
  state?: string;
  open?: () => Promise<unknown>;
  close?: () => Promise<unknown>;
  addEventListener: (type: string, listener: (event: { data?: Uint8Array | null }) => void) => void;
  removeEventListener: (type: string, listener: (event: { data?: Uint8Array | null }) => void) => void;
}
interface MidiOutputLike extends MidiPortLike {
  send: (bytes: Uint8Array) => void;
}
interface MidiAccessLike {
  inputs: { values(): Iterable<MidiPortLike> };
  outputs: { values(): Iterable<MidiOutputLike> };
  addEventListener?: (type: 'statechange', listener: () => void) => void;
  removeEventListener?: (type: 'statechange', listener: () => void) => void;
}

/**
 * Whether this browser can talk to the pedal. WebMIDI with System Exclusive is tested in Chromium browsers
 * (Chrome, Edge) only; Firefox has WebMIDI behind an extra permission step that nobody tried with the pedal, and
 * Safari has none.
 */
export function midiSupport(nav: NavigatorLike | undefined = globalThis.navigator as NavigatorLike | undefined): 'ok' | 'no-webmidi' | 'other-browser' {
  if (!nav || typeof nav.requestMIDIAccess !== 'function') return 'no-webmidi';
  const chromium = nav.userAgentData?.brands?.some((b) => b.brand === 'Chromium') ?? /\b(Chrome|Chromium|Edg)\//.test(nav.userAgent ?? '');
  return chromium ? 'ok' : 'other-browser';
}

/** A port of the pedal that is plugged in: a browser may keep the port of an unplugged device in its list. */
const matches = (port: MidiPortLike) => DEFAULT_PORT_NAME.test(String(port.name ?? '')) && port.state !== 'disconnected';

/**
 * Whether the browser already lets this page use MIDI with System Exclusive. Only then may the page ask for MIDI
 * access without a click: the browser shows no prompt. 'unknown': the browser does not say (no Permissions API, or
 * it does not know "midi"); the page then waits for a click on Connect, as on a first visit.
 */
export async function midiPermission(nav: NavigatorLike | undefined = globalThis.navigator as NavigatorLike | undefined): Promise<'granted' | 'prompt' | 'denied' | 'unknown'> {
  try {
    const status = await nav?.permissions?.query?.({ name: 'midi', sysex: true });
    const state = status?.state;
    return state === 'granted' || state === 'prompt' || state === 'denied' ? state : 'unknown';
  } catch {
    return 'unknown';
  }
}

function watchAccess(access: MidiAccessLike, onChange: (present: boolean) => void): PedalWatch {
  const present = () => Array.from(access.inputs.values()).some(matches) && Array.from(access.outputs.values()).some(matches);
  let last = present();
  const changed = () => {
    const now = present();
    if (now === last) return;
    last = now;
    onChange(now);
  };
  access.addEventListener?.('statechange', changed);
  return { present, stop: () => access.removeEventListener?.('statechange', changed) };
}

/**
 * Asks for MIDI access and reports when the pedal's ports appear or go away. Call it only when the permission is
 * already granted (midiPermission), so that no prompt appears.
 */
export async function watchPedal(onChange: (present: boolean) => void, nav: NavigatorLike = globalThis.navigator as NavigatorLike): Promise<PedalWatch> {
  if (typeof nav?.requestMIDIAccess !== 'function') throw new ConnectError('This browser has no WebMIDI. Use Chrome or Edge on a computer.');
  return watchAccess(await nav.requestMIDIAccess({ sysex: true }), onChange);
}

/**
 * Asks the browser for MIDI with System Exclusive (the permission prompt appears here unless the permission is
 * already granted, so call it from a click or after midiPermission said 'granted'), finds the pedal's two ports
 * and returns a client on them. Sends nothing.
 */
export async function connectUsb({ catalog, tap, onLost, timeouts }: ConnectOptions, nav: NavigatorLike = globalThis.navigator as NavigatorLike): Promise<Connection> {
  if (typeof nav?.requestMIDIAccess !== 'function') throw new ConnectError('This browser has no WebMIDI. Use Chrome or Edge on a computer.');
  const listeners: [MidiPortLike, string, (event: { data?: Uint8Array | null }) => void][] = [];
  const listen = (port: MidiPortLike, type: string, listener: (event: { data?: Uint8Array | null }) => void) => {
    port.addEventListener(type, listener);
    listeners.push([port, type, listener]);
  };
  // The library's adapter gets the browser's ports through this wrapper, which only watches: it logs what passes
  // and hands every byte on unchanged. The adapter's client still guards everything before it reaches `send`.
  let granted: MidiAccessLike | undefined;
  let open = true;
  const watching = {
    requestMIDIAccess: async (options: { sysex: boolean }): Promise<MidiAccessLike> => {
      let access: MidiAccessLike;
      try {
        access = granted = await nav.requestMIDIAccess!(options);
      } catch (e) {
        const name = e instanceof Error ? e.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          throw new ConnectError('The browser did not allow MIDI with System Exclusive for this page. Allow "MIDI devices" for this site in the address bar, then connect again.');
        }
        throw new ConnectError(`The browser could not open MIDI: ${e instanceof Error ? e.message : String(e)}`);
      }
      const inputs = Array.from(access.inputs.values()).filter(matches);
      const outputs = Array.from(access.outputs.values()).filter(matches);
      if (inputs.length === 0 || outputs.length === 0) {
        throw new ConnectError('No Smart Box found. Connect the pedal by USB, switch it on, close other programs that use it, then connect again.');
      }
      if (inputs.length > 1 || outputs.length > 1) {
        throw new ConnectError('More than one Smart Box found. Connect only one pedal, and no Bluetooth MIDI connection to it at the same time.');
      }
      listen(inputs[0], 'midimessage', (event) => event.data && tap('in', event.data));
      const [output] = outputs;
      return {
        inputs: { values: () => inputs },
        outputs: {
          values: () => [{
            name: output.name,
            open: () => output.open?.() ?? Promise.resolve(),
            close: () => output.close?.() ?? Promise.resolve(),
            addEventListener: () => {},
            removeEventListener: () => {},
            send: (bytes: Uint8Array) => {
              // a connection that was closed or lost sends nothing more, also when the port is back by then: what
              // its client still had to say belongs to the past (SB-015)
              if (!open) throw new Error('the connection to the pedal is closed');
              tap('out', bytes);
              output.send(bytes);
            },
          }],
        },
      };
    },
  };
  const unlisten = () => {
    for (const [port, type, listener] of listeners.splice(0)) port.removeEventListener(type, listener);
  };
  let connection;
  try {
    connection = await connectWebMidi({ navigator: watching, client: { catalog: forLibrary(catalog), timeouts } });
  } catch (e) {
    unlisten();
    // as ge150pro-editor says it for a pedal another program holds
    throw e instanceof ConnectError ? e : new ConnectError(`Could not open the Smart Box (${e instanceof Error ? e.message : String(e)}). It is probably in use by another program or another browser tab; close that and connect again.`);
  }
  const input = connection.input as MidiPortLike;
  listen(input, 'statechange', () => {
    if (open && input.state === 'disconnected') onLost?.();
  });
  return {
    kind: 'usb',
    name: String(input.name ?? 'Smart Box'),
    client: connection.client,
    pedal: null,
    watch: (onChange) => watchAccess(granted!, onChange),
    close: async () => {
      open = false;
      unlisten();
      await connection.close().catch(() => {});
    },
  };
}

// The simulated pedal answers at once: its frames are delivered as microtasks instead of one per millisecond, so
// the demo also works in a background tab, where the browser slows timers down. Real waits stay real timers.
const promptTimers = {
  setTimeout: (fn: () => void, ms: number) => {
    if (ms > 0) return setTimeout(fn, ms);
    queueMicrotask(fn);
    return 0;
  },
  clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  now: () => Date.now(),
};

/** A client on a simulated pedal with made-up presets. Nothing leaves the page. */
export function connectSimulated({ catalog, tap, timeouts }: ConnectOptions): Connection {
  const pedal = new SimulatedPedal({ catalog: forLibrary(catalog), state: createDemoState(catalog), frameInterval: 0, timers: promptTimers });
  const client = new SmartBoxClient({
    catalog: forLibrary(catalog),
    timeouts,
    send: (bytes: Uint8Array) => {
      tap('out', bytes);
      pedal.send(bytes);
    },
  });
  pedal.connect((bytes: Uint8Array) => {
    tap('in', bytes);
    client.receive(bytes);
  });
  return { kind: 'simulated', name: 'Simulated pedal', client, pedal, close: async () => {} };
}
