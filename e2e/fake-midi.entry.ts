// A simulated Smart Box behind the browser's WebMIDI, for the browser tests: built into one script
// (e2e/global-setup.ts) and injected before the editor loads, it replaces navigator.requestMIDIAccess. The editor then
// runs its real connection code (src/lib/device.ts, the library's WebMIDI adapter and client) against the library's
// simulated pedal, which answers frame by frame, one frame a millisecond, as the hardware does. Nothing here ships
// with the editor.
//
//   window.__pedalOptions   set by the test before this script: see FakeOptions
//   window.__pedal.sim      the SimulatedPedal: hand.*, faults.*, received, rejected, dangerous, ruleBreaks, presets…
//   window.__pedal.unplug() the USB cable is pulled
//   window.__pedal.inject(hex)  a message arrives that the editor did not ask for (another program on the port)
//   window.__pedal.requests how often the page asked for MIDI access
import { SimulatedPedal } from '../src/lib/protocol/sim/pedal.js';
import { encodeMessage, fromHex } from '../src/lib/protocol/index.js';
import { createDemoState } from '../src/lib/demo';
import demoCatalog from '../src/lib/catalog/demo-catalog.json';

export interface FakeOptions {
  /** No pedal plugged in. */
  absent?: boolean;
  /** The browser refuses MIDI with System Exclusive. */
  denied?: boolean;
  /** Two pedals are connected. */
  two?: boolean;
  /** The pedal's current preset at connect, 0-99. */
  current?: number;
  /** The pedal knows no effect catalogue: effect numbers are taken as they come. */
  noCatalog?: boolean;
}

type Listener = (event: { data?: Uint8Array; port?: unknown }) => void;

class FakePort {
  state = 'connected';
  connection = 'closed';
  manufacturer = 'Simulated';
  private listeners = new Map<string, Set<Listener>>();
  constructor(readonly type: 'input' | 'output', readonly name: string, readonly id: string) {}
  addEventListener(type: string, listener: Listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: Listener) {
    this.listeners.get(type)?.delete(listener);
  }
  emit(type: string, event: { data?: Uint8Array } = {}) {
    for (const listener of Array.from(this.listeners.get(type) ?? [])) listener({ ...event, port: this });
  }
  async open() {
    this.connection = 'open';
    return this;
  }
  async close() {
    this.connection = 'closed';
    return this;
  }
}

const options: FakeOptions = (window as unknown as { __pedalOptions?: FakeOptions }).__pedalOptions ?? {};
const catalog = options.noCatalog ? undefined : demoCatalog;
const state = createDemoState(demoCatalog as never);
state.current = options.current ?? 0;
const sim = new SimulatedPedal({ catalog, state });

const input = new FakePort('input', 'Smart Box', 'in-1');
const output = Object.assign(new FakePort('output', 'Smart Box', 'out-1'), {
  send(bytes: Uint8Array) {
    if (output.state !== 'connected') throw new DOMException('the port is not connected', 'InvalidStateError');
    sim.send(Uint8Array.from(bytes));
  },
});
sim.connect((bytes: Uint8Array) => {
  if (input.state === 'connected' && input.connection === 'open') input.emit('midimessage', { data: bytes });
});

const handle = {
  sim,
  requests: 0,
  unplug() {
    input.state = output.state = 'disconnected';
    input.emit('statechange');
    output.emit('statechange');
  },
  inject(hex: string) {
    for (const wire of encodeMessage(fromHex(hex))) input.emit('midimessage', { data: wire });
  },
};
(window as unknown as { __pedal: typeof handle }).__pedal = handle;

Object.defineProperty(navigator, 'requestMIDIAccess', {
  configurable: true,
  value: async (asked?: { sysex?: boolean }) => {
    handle.requests++;
    if (options.denied) throw new DOMException('Permission denied', 'NotAllowedError');
    if (!asked?.sysex) throw new DOMException('the editor must ask for System Exclusive', 'SecurityError');
    const present = options.absent ? [] : [[input, output]];
    if (options.two) present.push([new FakePort('input', 'Smart Box', 'in-2'), new FakePort('output', 'Smart Box', 'out-2')]);
    // other MIDI devices on the computer must be left alone
    const other = [new FakePort('input', 'Some Keyboard', 'in-9'), new FakePort('output', 'Some Keyboard', 'out-9')];
    sim.open(); // a freshly started MIDI server answers 14 08 01 a moment after the port is opened
    return {
      sysexEnabled: true,
      inputs: new Map([...present.map(([i]) => i), other[0]].map((p) => [p.id, p])),
      outputs: new Map([...present.map(([, o]) => o), other[1]].map((p) => [p.id, p])),
    };
  },
});
